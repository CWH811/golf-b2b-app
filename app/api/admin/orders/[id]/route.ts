import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../../auth';
import { logAdminAction } from '../../auditLog';
import {
  isGoHighLevelConfigured,
  syncOrderToGoHighLevel,
} from '@/lib/gohighlevel';
import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';
import { logger } from '@/lib/logger';
import {
  buildStatusNotification,
  sendOrderNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';
import type { CreatedOrderLine } from '@/lib/orders';
import {
  EMPTY_FULFILLMENT,
  FULFILLMENT_COLUMNS,
  isMissingFulfillmentSchemaError,
  isOrderStatus,
  parseFulfillment,
  shouldEmailStatusUpdate,
  validateFulfillmentUpdate,
  validateLegacyFulfillmentUpdate,
  type OrderStatus,
} from '@/lib/fulfillment';
import { fetchOrderContact, type OrderContactClient } from '@/lib/order-contact';

type OrderRow = {
  id: string;
  order_number: string | null;
  status: string;
  user_id: string;
  user_email: string | null;
  total: number | null;
  po_number: string | null;
  delivery_address: string | null;
  notes: string | null;
  org_id?: string | null;
  order_items?: {
    sku: string;
    quantity: number;
    price_at_purchase: number;
    products?: { name: string | null } | { name: string | null }[] | null;
  }[] | null;
  [key: string]: unknown;
};

const BASE_SELECT =
  'id, order_number, status, user_id, user_email, total, po_number, delivery_address, notes, org_id, order_items(sku, quantity, price_at_purchase, products(name))';
const FULL_SELECT = `${BASE_SELECT.split(', order_items')[0]}, ${FULFILLMENT_COLUMNS}, order_items(sku, quantity, price_at_purchase, products(name))`;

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
    const body = (await request.json().catch(() => null)) as unknown;

    // Read first (fulfillment columns when present, legacy fallback
    // otherwise) so validation sees stored fields, a missing order
    // is a clean 404, and a same-status save does not re-email.
    let existingResult = await supabase
      .from('orders')
      .select(FULL_SELECT)
      .eq('id', id)
      .maybeSingle();
    let schemaReady = true;
    if (
      existingResult.error &&
      isMissingFulfillmentSchemaError(existingResult.error)
    ) {
      schemaReady = false;
      existingResult = await supabase
        .from('orders')
        .select(BASE_SELECT)
        .eq('id', id)
        .maybeSingle();
    }
    if (existingResult.error) {
      throw existingResult.error;
    }
    if (!existingResult.data) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    const previous = existingResult.data as unknown as OrderRow;
    const previousStatus: OrderStatus = isOrderStatus(previous.status)
      ? previous.status
      : 'pending';
    const existingFulfillment =
      'final_total' in previous ? parseFulfillment(previous) : EMPTY_FULFILLMENT;

    // Pre-migration there are no fulfillment columns to require or
    // store fields in, so validate as a legacy status-only update:
    // pending -> fulfilled/shipped/cancelled stays reachable with
    // blank fields, while post-migration statuses or non-empty
    // fields answer 503 instead of silently dropping values.
    const validation = schemaReady
      ? validateFulfillmentUpdate(body, previousStatus, existingFulfillment)
      : validateLegacyFulfillmentUpdate(body, previousStatus);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: validation.migrationRequired ? 503 : 400 }
      );
    }
    const { status, fields, resendEmail } = validation;

    let previousStatusFromDb: string = previousStatus;
    let updatedOrder: unknown = null;

    if (schemaReady) {
      // Admin-only RPC: re-validates the transition under a row lock
      // (so concurrent saves cannot double-email), stamps the stage
      // timestamps, and returns the true previous status.
      const { data, error } = await supabase.rpc(
        'admin_update_order_fulfillment',
        {
          p_order_id: id,
          p_status: status,
          p_final_total: fields.finalTotal,
          p_carrier: fields.carrier,
          p_tracking_number: fields.trackingNumber,
          p_invoice_number: fields.invoiceNumber,
          p_invoice_amount: fields.invoiceAmount,
          p_invoice_terms: fields.invoiceTerms,
        }
      );
      if (error) {
        if (isMissingFulfillmentSchemaError(error)) {
          return NextResponse.json(
            {
              error:
                'Fulfillment is not set up in the database yet. Apply the fulfillment migration, then try again.',
            },
            { status: 503 }
          );
        }
        // RPC validation messages are plain-language and safe to show.
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      const result = data as {
        previous_status?: string;
        order?: unknown;
      } | null;
      previousStatusFromDb = result?.previous_status ?? previousStatus;
      updatedOrder = result?.order ?? null;
    } else {
      // Migration not applied: legacy validation above already
      // guaranteed a legacy status with no fulfillment fields.
      const { data, error } = await supabase
        .from('orders')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      if (error) {
        throw error;
      }
      updatedOrder = data;
    }

    await logAdminAction(supabase, user, 'update_order_status', 'order', id, {
      status,
      previous_status: previousStatusFromDb,
      final_total: fields.finalTotal,
      carrier: fields.carrier,
      tracking_number: fields.trackingNumber,
      invoice_number: fields.invoiceNumber,
      invoice_amount: fields.invoiceAmount,
      invoice_terms: fields.invoiceTerms,
      resend_email: resendEmail,
    });

    // Email the customer on a real status change, or on a
    // same-status save where the admin explicitly asked to
    // (re)send (resend_email: true — failed email, corrected
    // tracking/final total). Default same-status saves never
    // email. Logged to order_notifications; failures never block
    // the update.
    let emailStatus: 'sent' | 'failed' | 'none' = 'none';
    if (
      shouldEmailStatusUpdate(
        isOrderStatus(previousStatusFromDb) ? previousStatusFromDb : previousStatus,
        status,
        resendEmail
      )
    ) {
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
      const contact = await fetchOrderContact(
        supabase as unknown as OrderContactClient,
        previous.user_id,
        previous.org_id ?? null
      );
      const notification = buildStatusNotification({
        orderId: id,
        orderNumber: previous.order_number ?? id.slice(0, 8),
        total:
          previous.total && previous.total > 0
            ? previous.total
            : items.reduce((sum, item) => sum + item.line_total, 0),
        items,
        customerEmail: previous.user_email,
        contactName: contact.contactName,
        orgName: contact.orgName,
        poNumber: previous.po_number,
        deliveryAddress: previous.delivery_address,
        notes: previous.notes,
        status,
        fulfillment: fields,
      });
      if (notification) {
        const results = await sendOrderNotifications(
          supabase as unknown as NotificationRpcClient,
          id,
          [notification]
        );
        emailStatus = results[0]?.status === 'sent' ? 'sent' : 'failed';
      } else {
        logger.warn('Order status changed but customer has no email', {
          orderId: id,
          status,
        });
      }
    }

    if (previous.user_email) {
      // CRM: move the order's pipeline opportunity to the new
      // stage and refresh final total / tracking / invoice custom
      // fields (admin_transition: opportunity + status tag only —
      // never re-stamps last-order fields or clears dormant;
      // cleared fields sync as explicit clears). Runs after the
      // response; no-op when GoHighLevel is unconfigured, and
      // failures never block fulfillment.
      // Contact/org lookup only happens when CRM is configured,
      // so the unconfigured path is byte-for-byte the old flow.
      const customerEmail = previous.user_email;
      const crmContact = isGoHighLevelConfigured()
        ? await fetchOrderContact(
            supabase as unknown as OrderContactClient,
            previous.user_id,
            previous.org_id ?? null
          )
        : { contactName: null, orgName: null };
      scheduleGoHighLevelSync(() =>
        syncOrderToGoHighLevel({
          email: customerEmail,
          name: crmContact.contactName,
          companyName: crmContact.orgName,
          orderNumber: previous.order_number ?? id.slice(0, 8),
          status,
          estimateTotal: previous.total,
          finalTotal: fields.finalTotal,
          poNumber: previous.po_number,
          carrier: fields.carrier,
          trackingNumber: fields.trackingNumber,
          invoiceNumber: fields.invoiceNumber,
          invoiceAmount: fields.invoiceAmount,
          invoiceTerms: fields.invoiceTerms,
          kind: 'admin_transition',
          source: 'GCore Order Status Update',
        })
      );
    }

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      status,
      previousStatus: previousStatusFromDb,
      emailStatus,
      resendEmail,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update order';
    logger.error('Failed to update order status', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
