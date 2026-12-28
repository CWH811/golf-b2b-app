import { NextResponse } from 'next/server';
import { syncOrderToGoHighLevel } from '@/lib/gohighlevel';
import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';
import { logger } from '@/lib/logger';
import { createSessionSupabaseClient } from '@/lib/supabase-server';
import {
  isOrderUserError,
  orderErrorStatus,
  parseCreatedOrder,
  validateOrderPayload,
} from '@/lib/orders';
import {
  buildNewOrderNotifications,
  confirmationEmailStatus,
  sendOrderNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';
import { createRateLimiter } from '@/lib/rate-limit';
import { fetchOrderContact, type OrderContactClient } from '@/lib/order-contact';

// Step 3: orders are created by the create_order RPC in one
// transaction — pricing, visibility, stock, order number, and total
// all come from the database, never the browser payload. Direct
// INSERT on orders/order_items is revoked (Step 3 migration), so
// this route is the only checkout path. Notifications are logged
// and attempted after the order succeeds; they never fail it.

const MAX_BODY_BYTES = 64 * 1024;

// Same best-effort per-user limit shape as the CRM sync route:
// 10 orders per 10 minutes is generous for legitimate use.
const orderRateLimiter = createRateLimiter({
  maxRequests: 10,
  windowMs: 10 * 60 * 1000,
});

export async function POST(request: Request) {
  try {
    const declaredLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large.' }, { status: 413 });
    }

    const supabase = await createSessionSupabaseClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    if (orderRateLimiter.isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many order requests. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    const rawBody = await request.text().catch(() => '');
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large.' }, { status: 413 });
    }

    let body: unknown = null;
    try {
      body = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const validation = validateOrderPayload(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { items, idempotencyKey, poNumber, deliveryAddress, notes } = validation.value;

    const { data, error: rpcError } = await supabase.rpc('create_order', {
      p_items: items,
      p_po_number: poNumber,
      p_delivery_address: deliveryAddress,
      p_notes: notes,
      p_client_request_id: idempotencyKey,
    });

    if (rpcError) {
      if (isOrderUserError(rpcError.message)) {
        return NextResponse.json(
          { error: rpcError.message },
          { status: orderErrorStatus(rpcError.message) }
        );
      }
      logger.error('create_order RPC failed', { error: rpcError.message });
      return NextResponse.json(
        { error: 'Failed to submit order. Please try again.' },
        { status: 500 }
      );
    }

    const order = parseCreatedOrder(data);
    if (!order) {
      logger.error('create_order returned an unexpected shape', { data });
      return NextResponse.json(
        { error: 'Failed to submit order. Please try again.' },
        { status: 500 }
      );
    }

    // Replay of an earlier submit with the same idempotency key:
    // the original request already sent notifications and CRM
    // sync, so return the original order without repeating them.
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

    // Log + attempt both emails. sendOrderNotifications never
    // throws; undelivered rows surface in the admin panel.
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
        poNumber,
        deliveryAddress,
        notes,
      })
    );

    if (user.email) {
      // Non-blocking (runs after the response): CRM contact +
      // pipeline opportunity at Received. order.total is the
      // catalog estimate; the final total replaces it in CRM
      // when an admin confirms the order. Failures never break
      // ordering, and this no-ops when GoHighLevel is unset.
      const customerEmail = user.email;
      scheduleGoHighLevelSync(() =>
        syncOrderToGoHighLevel({
          email: customerEmail,
          name: contact.contactName,
          companyName: contact.orgName,
          orderNumber: order.orderNumber,
          status: 'pending',
          estimateTotal: order.total,
          poNumber,
          source: 'GCore Order',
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
    const message = error instanceof Error ? error.message : 'Failed to submit order';
    logger.error('Order submission failed', { error: message });
    return NextResponse.json(
      { error: 'Failed to submit order. Please try again.' },
      { status: 500 }
    );
  }
}
