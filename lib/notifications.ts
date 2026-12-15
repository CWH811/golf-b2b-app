// Step 3 order notifications: provider-agnostic email layer.
//
// Every notification is first logged to public.order_notifications
// (via the queue_order_notification RPC — direct table inserts are
// revoked, see the Step 3 migration), then delivery is attempted:
//
//   * Resend, when RESEND_API_KEY and NOTIFY_FROM_EMAIL are set
//     (plain HTTPS call, no SDK dependency).
//   * Otherwise the row is marked failed with error
//     'provider_not_configured' so it shows up as undelivered in the
//     admin panel instead of silently vanishing. No keys are
//     invented; Colin sets the env vars when a provider is ready.
//
// Notification failures NEVER fail the order: sendOrderNotifications
// catches everything and returns per-notification results for logging.

import { logger } from '@/lib/logger';
import type { CreatedOrderLine } from '@/lib/orders';
import {
  ESTIMATE_PRICING_NOTE,
  ESTIMATED_PRICE_SHORT_LABEL,
  formatEstimatedTotal,
  formatMoney,
} from '@/lib/pricing';

export type OrderNotificationKind =
  | 'new_order_admin'
  | 'order_confirmation'
  | 'order_status';

export interface OrderNotification {
  kind: OrderNotificationKind;
  recipient: string;
  subject: string;
  text: string;
}

export interface OrderNotificationContext {
  orderId: string;
  orderNumber: string;
  total: number;
  items: CreatedOrderLine[];
  customerEmail: string | null;
  poNumber?: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  /** Set when this order came from the reorder button. */
  sourceOrderNumber?: string | null;
  /** New status, for order_status notifications. */
  status?: string | null;
}

/** Outcome of the customer confirmation email, for honest UI copy. */
export type ConfirmationEmailStatus = 'sent' | 'failed' | 'none';

export function confirmationEmailStatus(
  results: OrderNotificationSendResultLike[]
): ConfirmationEmailStatus {
  const confirmation = results.find(
    (result) => result.kind === 'order_confirmation'
  );
  if (!confirmation) return 'none';
  return confirmation.status === 'sent' ? 'sent' : 'failed';
}

export interface OrderNotificationSendResultLike {
  kind: OrderNotificationKind;
  status: 'sent' | 'failed';
}

/** Where new-order alerts go unless ORDER_NOTIFY_EMAIL overrides it. */
export const DEFAULT_ORDER_NOTIFY_EMAIL = 'arrowheadcolin@gmail.com';

/**
 * Where replies to notification emails go unless
 * NOTIFY_REPLY_TO_EMAIL overrides it. The From address
 * (NOTIFY_FROM_EMAIL, e.g. "GCore <info@gcoregolf.com>") has no
 * mailbox, so replies are addressed to Colin's inbox.
 */
export const DEFAULT_NOTIFY_REPLY_TO_EMAIL = 'arrowheadcolin@gmail.com';

export const PROVIDER_NOT_CONFIGURED = 'provider_not_configured';

type Env = Record<string, string | undefined>;

export function orderNotifyEmail(env: Env = process.env): string {
  return env.ORDER_NOTIFY_EMAIL?.trim() || DEFAULT_ORDER_NOTIFY_EMAIL;
}

export function notifyReplyToEmail(env: Env = process.env): string {
  return env.NOTIFY_REPLY_TO_EMAIL?.trim() || DEFAULT_NOTIFY_REPLY_TO_EMAIL;
}

export function isEmailProviderConfigured(env: Env = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && env.NOTIFY_FROM_EMAIL?.trim());
}

function lineItemsText(items: CreatedOrderLine[]): string {
  if (items.length === 0) {
    return '(no line items recorded)';
  }
  return items
    .map(
      (item) =>
        `- ${item.name || item.sku} (${item.sku}) x ${item.quantity} @ ${ESTIMATED_PRICE_SHORT_LABEL} ${formatMoney(item.price_at_purchase)} = ${ESTIMATED_PRICE_SHORT_LABEL} ${formatMoney(item.line_total)}`
    )
    .join('\n');
}

function checkoutFieldsText(context: OrderNotificationContext): string[] {
  const lines: string[] = [];
  if (context.poNumber) lines.push(`PO number: ${context.poNumber}`);
  if (context.deliveryAddress) {
    lines.push(`Delivery address: ${context.deliveryAddress}`);
  }
  if (context.notes) lines.push(`Notes: ${context.notes}`);
  if (context.sourceOrderNumber) {
    lines.push(`Reorder of: ${context.sourceOrderNumber}`);
  }
  return lines;
}

/**
 * The two emails for a freshly placed order: Colin's new-order alert
 * (with customer + checkout fields) and the customer's confirmation.
 * The confirmation is skipped when the customer has no email.
 */
export function buildNewOrderNotifications(
  context: OrderNotificationContext,
  env: Env = process.env
): OrderNotification[] {
  const customer = context.customerEmail ?? 'unknown customer';
  const adminLines = [
    `New GCore order ${context.orderNumber} from ${customer}.`,
    '',
    lineItemsText(context.items),
    '',
    formatEstimatedTotal(context.total),
    ESTIMATE_PRICING_NOTE,
    ...checkoutFieldsText(context),
  ];

  const notifications: OrderNotification[] = [
    {
      kind: 'new_order_admin',
      recipient: orderNotifyEmail(env),
      subject: `[GCore] New order ${context.orderNumber} — est. ${formatMoney(context.total)} from ${customer}`,
      text: adminLines.join('\n'),
    },
  ];

  if (context.customerEmail) {
    const customerLines = [
      `Thanks — your GCore order ${context.orderNumber} has been received.`,
      '',
      lineItemsText(context.items),
      '',
      formatEstimatedTotal(context.total),
      ESTIMATE_PRICING_NOTE,
      ...checkoutFieldsText(context),
      '',
      'We will follow up when your order status changes.',
    ];
    notifications.push({
      kind: 'order_confirmation',
      recipient: context.customerEmail,
      subject: `GCore order ${context.orderNumber} confirmed — est. ${formatMoney(context.total)}`,
      text: customerLines.join('\n'),
    });
  }

  return notifications;
}

/** Customer email for an admin status change. Null without an email. */
export function buildStatusNotification(
  context: OrderNotificationContext
): OrderNotification | null {
  if (!context.customerEmail || !context.status) {
    return null;
  }
  const lines = [
    `Your GCore order ${context.orderNumber} is now ${context.status}.`,
    '',
    lineItemsText(context.items),
    '',
    formatEstimatedTotal(context.total),
    ESTIMATE_PRICING_NOTE,
    ...checkoutFieldsText(context),
  ];
  return {
    kind: 'order_status',
    recipient: context.customerEmail,
    subject: `GCore order ${context.orderNumber} is now ${context.status}`,
    text: lines.join('\n'),
  };
}

// Minimal shape of the Supabase client this module needs, so tests can
// pass a fake and routes can cast their session client.
export interface NotificationRpcClient {
  rpc: (
    name: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface NotificationSendResult {
  kind: OrderNotificationKind;
  recipient: string;
  status: 'sent' | 'failed';
  error: string | null;
  notificationId: string | null;
}

export interface SendNotificationsOptions {
  env?: Env;
  fetchFn?: typeof fetch;
}

const RESEND_API_URL = 'https://api.resend.com/emails';
const PROVIDER_TIMEOUT_MS = 10 * 1000;

async function deliverViaResend(
  notification: OrderNotification,
  env: Env,
  fetchFn: typeof fetch
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const response = await fetchFn(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY?.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.NOTIFY_FROM_EMAIL?.trim(),
        to: [notification.recipient],
        reply_to: notifyReplyToEmail(env),
        subject: notification.subject,
        text: notification.text,
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return {
        ok: false,
        error: `provider_error_${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      };
    }
    return { ok: true, error: null };
  } catch (error) {
    return {
      ok: false,
      error: `provider_request_failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }
}

async function sendOne(
  client: NotificationRpcClient,
  orderId: string,
  notification: OrderNotification,
  env: Env,
  fetchFn: typeof fetch
): Promise<NotificationSendResult> {
  // 1. Log first, so an undelivered notification is visible in admin
  //    even if delivery (or this process) dies right after.
  let notificationId: string | null = null;
  try {
    const { data, error } = await client.rpc('queue_order_notification', {
      p_order_id: orderId,
      p_kind: notification.kind,
      p_recipient: notification.recipient,
      p_subject: notification.subject.slice(0, 300),
    });
    if (error) {
      logger.error('Failed to log order notification', {
        orderId,
        kind: notification.kind,
        error: error.message,
      });
    } else if (typeof data === 'string') {
      notificationId = data;
    }
  } catch (error) {
    logger.error('Failed to log order notification', {
      orderId,
      kind: notification.kind,
      error: error instanceof Error ? error.message : 'unknown error',
    });
  }

  // 2. Attempt delivery (or record why it cannot be attempted).
  let status: 'sent' | 'failed';
  let error: string | null;
  if (!isEmailProviderConfigured(env)) {
    status = 'failed';
    error = PROVIDER_NOT_CONFIGURED;
  } else {
    const delivery = await deliverViaResend(notification, env, fetchFn);
    status = delivery.ok ? 'sent' : 'failed';
    error = delivery.error;
  }

  // 3. Record the outcome on the logged row.
  if (notificationId) {
    try {
      const { error: markError } = await client.rpc('mark_order_notification', {
        p_notification_id: notificationId,
        p_status: status,
        p_error: error,
      });
      if (markError) {
        logger.error('Failed to update order notification status', {
          orderId,
          kind: notification.kind,
          error: markError.message,
        });
      }
    } catch (markError) {
      logger.error('Failed to update order notification status', {
        orderId,
        kind: notification.kind,
        error: markError instanceof Error ? markError.message : 'unknown error',
      });
    }
  }

  if (status === 'failed') {
    logger.error('Order notification not delivered', {
      orderId,
      kind: notification.kind,
      recipient: notification.recipient,
      error,
    });
  }

  return {
    kind: notification.kind,
    recipient: notification.recipient,
    status,
    error,
    notificationId,
  };
}

/**
 * Log + attempt delivery for each notification. Never throws: the
 * order has already succeeded by the time this runs, and a broken
 * email provider must not turn it into a failed checkout.
 */
export async function sendOrderNotifications(
  client: NotificationRpcClient,
  orderId: string,
  notifications: OrderNotification[],
  options: SendNotificationsOptions = {}
): Promise<NotificationSendResult[]> {
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  return Promise.all(
    notifications.map((notification) =>
      sendOne(client, orderId, notification, env, fetchFn)
    )
  );
}
