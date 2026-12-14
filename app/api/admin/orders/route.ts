import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { VALID_ORDER_STATUSES, type OrderStatus } from '@/src/lib/types/orders';
import { logger } from '@/lib/logger';
import { fetchAllPages } from '@/lib/pagination';

type OrderItemSummary = {
  sku: string;
  quantity: number;
  price_at_purchase: number;
};

type OrderSummary = {
  id: string;
  order_number: string | null;
  user_id: string;
  user_email: string | null;
  status: OrderStatus;
  created_at: string;
  total: number;
  po_number: string | null;
  delivery_address: string | null;
  notes: string | null;
  order_items: OrderItemSummary[];
};

export async function GET(request: Request) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');

    if (
      statusParam &&
      !VALID_ORDER_STATUSES.includes(statusParam as (typeof VALID_ORDER_STATUSES)[number])
    ) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}` },
        { status: 400 }
      );
    }

    // Page through every order: an unbounded select silently
    // truncates at PostgREST's 1000-row max-rows cap once order
    // volume passes it. Stable ORDER BY (created_at, then id).
    const { data: orders, error: ordersError } = await fetchAllPages(
      (from, to) => {
        let query = supabase
          .from('orders')
          .select(
            'id, order_number, user_id, user_email, status, created_at, total, po_number, delivery_address, notes, order_items(id, sku, quantity, price_at_purchase)'
          );
        if (statusParam) {
          query = query.eq('status', statusParam);
        }
        return query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to);
      }
    );

    if (ordersError) {
      throw new Error(ordersError.message);
    }

    const normalizedOrders = (orders ?? []).map((order) => {
      const status: OrderStatus = VALID_ORDER_STATUSES.includes(order.status as OrderStatus)
        ? (order.status as OrderStatus)
        : 'pending';
      const items = (order.order_items ?? []).map((item: OrderItemSummary) => ({
        sku: item.sku,
        quantity: item.quantity,
        price_at_purchase: item.price_at_purchase,
      }));
      const computedTotal = items.reduce(
        (sum, item) => sum + item.quantity * item.price_at_purchase,
        0
      );

      return {
        id: order.id,
        order_number: order.order_number ?? null,
        user_id: order.user_id,
        user_email: order.user_email ?? null,
        status,
        created_at: order.created_at,
        // Stored server total; fall back to the line sum for any
        // legacy row the migration backfill could not price.
        total: order.total && order.total > 0 ? order.total : computedTotal,
        po_number: order.po_number ?? null,
        delivery_address: order.delivery_address ?? null,
        notes: order.notes ?? null,
        order_items: items,
      };
    }) satisfies OrderSummary[];

    return NextResponse.json({ orders: normalizedOrders });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load orders';
    logger.error('Failed to load admin orders', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
