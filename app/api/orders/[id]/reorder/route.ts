import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createSessionSupabaseClient } from '@/lib/supabase-server';
import {
  isOrderUserError,
  isValidIdempotencyKey,
  orderErrorStatus,
  parseCreatedOrder,
} from '@/lib/orders';
import {
  buildNewOrderNotifications,
  confirmationEmailStatus,
  sendOrderNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';
import { createRateLimiter } from '@/lib/rate-limit';
import { fetchOrderContact, type OrderContactClient } from '@/lib/order-contact';
import { syncOrderToGoHighLevel } from '@/lib/gohighlevel';
import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';

// Step 3 reorder: the source order's SKUs/quantities go through the
// same create_order RPC as checkout, so lines are re-priced at
// current sell prices, hidden/unpriced/archived lines reject the
// whole reorder with the SKUs listed, and no $0 order can result
// (the old path copied price_at_purchase and could insert $0 lines).

const reorderRateLimiter = createRateLimiter({
  maxRequests: 10,
  windowMs: 10 * 60 * 1000,
});

type RawSourceOrder = {
  id: string;
  order_number?: string | null;
  order_items?: { sku: string; quantity: number }[] | null;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let id: string | undefined;
  try {
    ({ id } = await params);

    const supabase = await createSessionSupabaseClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    if (reorderRateLimiter.isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many reorder requests. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    // Fetch the source order, hard-scoped to the authenticated buyer
    // (RLS enforces this too; the eq is defense in depth).
    const { data: sourceOrder, error: sourceError } = await supabase
      .from('orders')
      .select('id, order_number, order_items(sku, quantity)')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (sourceError) {
      throw sourceError;
    }

    if (!sourceOrder) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const rawKey =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>).idempotencyKey
        : null;
    if (!isValidIdempotencyKey(rawKey)) {
      return NextResponse.json(
        { error: 'Invalid order request. Please refresh the page and try again.' },
        { status: 400 }
      );
    }

    const source = sourceOrder as RawSourceOrder;
    const sourceItems = (source.order_items ?? []).filter(
      (item) => item.sku && item.quantity > 0
    );

    if (sourceItems.length === 0) {
      return NextResponse.json(
        { error: 'Source order has no items to reorder' },
        { status: 400 }
      );
    }

    const { data, error: rpcError } = await supabase.rpc('create_order', {
      p_items: sourceItems.map((item) => ({
        sku: item.sku,
        quantity: item.quantity,
      })),
      p_po_number: null,
      p_delivery_address: null,
      p_notes: null,
      p_client_request_id: rawKey.trim().toLowerCase(),
    });

    if (rpcError) {
      if (isOrderUserError(rpcError.message)) {
        // e.g. "Some items are not available to order: SKU-1, SKU-2"
        return NextResponse.json(
          { error: rpcError.message },
          { status: orderErrorStatus(rpcError.message) }
        );
      }
      logger.error('create_order RPC failed during reorder', {
        orderId: id,
        error: rpcError.message,
      });
      return NextResponse.json(
        { error: 'Failed to reorder. Please try again.' },
        { status: 500 }
      );
    }

    const order = parseCreatedOrder(data);
    if (!order) {
      logger.error('create_order returned an unexpected shape during reorder', { data });
      return NextResponse.json(
        { error: 'Failed to reorder. Please try again.' },
        { status: 500 }
      );
    }

    if (order.replayed) {
      return NextResponse.json({
        success: true,
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        total: order.total,
        items: order.items,
        confirmationEmail: 'none',
        replayed: true,
      });
    }

    const contact = await fetchOrderContact(
      supabase as unknown as OrderContactClient,
      user.id
    );
    const notificationResults = await sendOrderNotifications(
      supabase as unknown as NotificationRpcClient,
      order.orderId,
      buildNewOrderNotifications({
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        total: order.total,
        items: order.items,
        customerEmail: user.email ?? null,
        contactName: contact.contactName,
        orgName: contact.orgName,
        sourceOrderNumber: source.order_number ?? null,
      })
    );

    if (user.email) {
      // Same CRM sync as checkout (new order at Received), tagged
      // as a reorder; non-blocking and no-op when unconfigured.
      const customerEmail = user.email;
      scheduleGoHighLevelSync(() =>
        syncOrderToGoHighLevel({
          email: customerEmail,
          name: contact.contactName,
          companyName: contact.orgName,
          orderNumber: order.orderNumber,
          status: 'pending',
          estimateTotal: order.total,
          source: 'GCore Reorder',
          extraTags: ['GCore Reorder'],
        })
      );
    }

    return NextResponse.json({
      success: true,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      total: order.total,
      items: order.items,
      confirmationEmail: confirmationEmailStatus(notificationResults),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to reorder';
    logger.error('Reorder failed', { orderId: id, error: message });
    return NextResponse.json(
      { error: 'Failed to reorder. Please try again.' },
      { status: 500 }
    );
  }
}
