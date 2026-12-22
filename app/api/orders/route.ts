import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { OrderHistoryRecord, OrderStatus } from '@/src/lib/types/orders';
import { VALID_ORDER_STATUSES } from '@/src/lib/types/orders';
import { logger } from '@/lib/logger';
import {
  EMPTY_FULFILLMENT,
  FULFILLMENT_COLUMNS,
  isMissingFulfillmentSchemaError,
  parseFulfillment,
} from '@/lib/fulfillment';

type RawOrderItem = {
  id: string;
  sku: string;
  quantity: number;
  price_at_purchase: number;
  products?: { name: string | null } | { name: string | null }[] | null;
};

type RawOrder = {
  id: string;
  order_number: string | null;
  status: string;
  created_at: string;
  updated_at: string | null;
  total: number | null;
  po_number: string | null;
  delivery_address: string | null;
  notes: string | null;
  order_items?: RawOrderItem[] | null;
  [key: string]: unknown;
};

const BASE_SELECT =
  'id, order_number, status, created_at, updated_at, total, po_number, delivery_address, notes, order_items(id, sku, quantity, price_at_purchase, products(name))';
const FULL_SELECT = `${BASE_SELECT.split(', order_items')[0]}, ${FULFILLMENT_COLUMNS}, order_items(id, sku, quantity, price_at_purchase, products(name))`;

export async function GET() {
  try {
    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
            } catch {
              // Ignore write failures during prerender or server context issues.
            }
          },
        },
      }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    const loadOrders = (select: string) =>
      supabase
        .from('orders')
        .select(select)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

    // Fulfillment columns when present; legacy fallback so this
    // deploys before or after the fulfillment migration.
    let { data: rawOrders, error: ordersError } = await loadOrders(FULL_SELECT);
    if (ordersError && isMissingFulfillmentSchemaError(ordersError)) {
      ({ data: rawOrders, error: ordersError } = await loadOrders(BASE_SELECT));
    }
    if (ordersError) {
      throw ordersError;
    }
    const orders = (rawOrders ?? []) as unknown as RawOrder[];

    const normalizedOrders: OrderHistoryRecord[] = orders.map((order) => {
      const items = (order.order_items ?? []).map((item) => ({
        id: item.id,
        sku: item.sku,
        name: Array.isArray(item.products)
          ? item.products[0]?.name ?? item.sku
          : item.products?.name ?? item.sku,
        quantity: item.quantity,
        price_at_purchase: item.price_at_purchase,
      }));

      const item_count = items.reduce((sum, item) => sum + item.quantity, 0);
      const computedTotal = items.reduce((sum, item) => sum + item.quantity * item.price_at_purchase, 0);
      // Stored server total; line-sum fallback for legacy rows.
      const total = order.total && order.total > 0 ? order.total : computedTotal;
      const status: OrderStatus = VALID_ORDER_STATUSES.includes(order.status as OrderStatus)
        ? (order.status as OrderStatus)
        : 'pending';

      return {
        id: order.id,
        order_number: order.order_number ?? null,
        status,
        created_at: order.created_at,
        updated_at: order.updated_at ?? undefined,
        item_count,
        total,
        po_number: order.po_number ?? null,
        delivery_address: order.delivery_address ?? null,
        notes: order.notes ?? null,
        items,
        fulfillment:
          'final_total' in order ? parseFulfillment(order) : EMPTY_FULFILLMENT,
      } satisfies OrderHistoryRecord;
    });

    return NextResponse.json({ orders: normalizedOrders });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load order history';
    logger.error('Failed to load order history', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}