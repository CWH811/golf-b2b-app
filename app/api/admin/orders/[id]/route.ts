import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../../auth';
import { logAdminAction } from '../../auditLog';
import { syncContactToGoHighLevel } from '@/lib/gohighlevel';
import { logger } from '@/lib/logger';
import {
  buildStatusNotification,
  sendOrderNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';
import type { CreatedOrderLine } from '@/lib/orders';

type OrderRow = {
  id: string;
  order_number: string | null;
  status: string;
  user_email: string | null;
  total: number | null;
  po_number: string | null;
  delivery_address: string | null;
  notes: string | null;
  order_items?: {
    sku: string;
    quantity: number;
    price_at_purchase: number;
    products?: { name: string | null } | { name: string | null }[] | null;
  }[] | null;
};

const ORDER_SELECT =
  'id, order_number, status, user_email, total, po_number, delivery_address, notes, order_items(sku, quantity, price_at_purchase, products(name))';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = (await request.json()) as { status?: string };
    const { status } = body;

    if (!status || typeof status !== 'string') {
      return NextResponse.json({ error: 'Status is required' }, { status: 400 });
    }

    const validStatuses = ['pending', 'fulfilled', 'shipped', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` },
        { status: 400 }
      );
    }

    // Read first so a no-op status "change" does not email the
    // customer, and a missing order is a clean 404.
    const { data: existing, error: existingError } = await supabase
      .from('orders')
      .select(ORDER_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (existingError) {
      throw existingError;
    }
    if (!existing) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const { data, error } = await supabase
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw error;
    }

    await logAdminAction(supabase, user, 'update_order_status', 'order', id, { status });

    // Step 3: email the customer on a real status change. Logged to
    // order_notifications and attempted via the configured provider;
    // failures surface in the admin panel and never block the update.
    const previous = existing as OrderRow;
    if (previous.status !== status) {
      const items: CreatedOrderLine[] = (previous.order_items ?? []).map((item) => ({
        sku: item.sku,
        name:
          (Array.isArray(item.products)
            ? item.products[0]?.name
            : item.products?.name) ?? item.sku,
        quantity: item.quantity,
        price_at_purchase: item.price_at_purchase,
        line_total: Math.round(item.quantity * item.price_at_purchase * 100) / 100,
      }));
      const notification = buildStatusNotification({
        orderId: id,
        orderNumber: previous.order_number ?? id.slice(0, 8),
        total:
          previous.total && previous.total > 0
            ? previous.total
            : items.reduce((sum, item) => sum + item.line_total, 0),
        items,
        customerEmail: previous.user_email,
        poNumber: previous.po_number,
        deliveryAddress: previous.delivery_address,
        notes: previous.notes,
        status,
      });
      if (notification) {
        await sendOrderNotifications(
          supabase as unknown as NotificationRpcClient,
          id,
          [notification]
        );
      } else {
        logger.warn('Order status changed but customer has no email', {
          orderId: id,
          status,
        });
      }
    }

    // Non-blocking: push the new status to GoHighLevel as a contact
    // tag so sales/support can see order progress without a
    // dedicated GHL pipeline integration. Never blocks the response —
    // CRM availability must not affect order management.
    if (data?.user_email) {
      syncContactToGoHighLevel({
        email: data.user_email,
        tags: ['GCore Order', `GCore Order: ${status}`],
        source: 'GCore Order Status Update',
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, order: data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update order';
    logger.error('Failed to update order status', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
