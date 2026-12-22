import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { VALID_ORDER_STATUSES, type OrderStatus } from '@/src/lib/types/orders';
import { logger } from '@/lib/logger';
import { fetchAllPages } from '@/lib/pagination';
import {
  EMPTY_FULFILLMENT,
  FULFILLMENT_COLUMNS,
  isMissingFulfillmentSchemaError,
  parseFulfillment,
  type FulfillmentRecord,
} from '@/lib/fulfillment';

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
  fulfillment: FulfillmentRecord;
  customer_name: string | null;
  org_name: string | null;
};

type RawAdminOrder = {
  id: string;
  order_number: string | null;
  user_id: string;
  user_email: string | null;
  status: string;
  created_at: string;
  total: number | null;
  po_number: string | null;
  delivery_address: string | null;
  notes: string | null;
  org_id: string | null;
  order_items: OrderItemSummary[] | null;
  [key: string]: unknown;
};

const BASE_SELECT =
  'id, order_number, user_id, user_email, status, created_at, total, po_number, delivery_address, notes, org_id, order_items(id, sku, quantity, price_at_purchase)';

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
    // Fulfillment columns are selected when present; if the
    // fulfillment migration has not been applied yet, fall back to
    // the legacy column set so this code deploys in either order.
    const loadOrders = (select: string) =>
      fetchAllPages((from, to) => {
        let query = supabase.from('orders').select(select);
        if (statusParam) {
          query = query.eq('status', statusParam);
        }
        return query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to);
      });

    let fulfillmentSchemaReady = true;
    let { data: rawOrders, error: ordersError } = await loadOrders(
      `${BASE_SELECT.split(', order_items')[0]}, ${FULFILLMENT_COLUMNS}, order_items(id, sku, quantity, price_at_purchase)`
    );
    if (ordersError && isMissingFulfillmentSchemaError(ordersError)) {
      fulfillmentSchemaReady = false;
      ({ data: rawOrders, error: ordersError } = await loadOrders(BASE_SELECT));
    }

    if (ordersError) {
      throw new Error(ordersError.message);
    }
    const orders = (rawOrders ?? []) as unknown as RawAdminOrder[];

    // Contact/org names for display + email personalization.
    // Best-effort: failures leave names null.
    const profileByUser = new Map<string, { full_name: string | null; company_name: string | null; organization_id: string | null }>();
    const orgNameById = new Map<string, string>();
    try {
      const userIds = [...new Set(orders.map((o) => o.user_id).filter(Boolean))];
      if (userIds.length) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('user_id, full_name, company_name, organization_id')
          .in('user_id', userIds);
        for (const profile of profiles ?? []) {
          profileByUser.set(profile.user_id, profile);
        }
      }
      const orgIds = [
        ...new Set(
          [
            ...orders.map((o) => o.org_id),
            ...[...profileByUser.values()].map((pr) => pr.organization_id),
          ].filter((v): v is string => Boolean(v))
        ),
      ];
      if (orgIds.length) {
        const { data: orgs } = await supabase
          .from('organizations')
          .select('id, name')
          .in('id', orgIds);
        for (const org of orgs ?? []) {
          if (org.name) orgNameById.set(org.id, org.name);
        }
      }
    } catch {
      // Names are display-only.
    }

    const normalizedOrders = orders.map((order) => {
      const status: OrderStatus = VALID_ORDER_STATUSES.includes(order.status as OrderStatus)
        ? (order.status as OrderStatus)
        : 'pending';
      const items = (order.order_items ?? []).map((item) => ({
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
        fulfillment:
          'final_total' in order
            ? parseFulfillment(order as unknown as Record<string, unknown>)
            : EMPTY_FULFILLMENT,
        customer_name: profileByUser.get(order.user_id)?.full_name ?? null,
        org_name:
          (order.org_id ? orgNameById.get(order.org_id) : undefined) ??
          profileByUser.get(order.user_id)?.company_name ??
          null,
      };
    }) satisfies OrderSummary[];

    // fulfillmentSchemaReady lets the admin UI offer only legacy
    // statuses (no field inputs) until the migration is applied.
    return NextResponse.json({ orders: normalizedOrders, fulfillmentSchemaReady });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load orders';
    logger.error('Failed to load admin orders', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
