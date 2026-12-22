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
import {
  ORDER_STATUS_LABELS,
  isOrderStatus,
  trackingUrl,
  type FulfillmentFields,
} from '@/lib/fulfillment';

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
  /** Contact first/full name for the greeting, when known. */
  contactName?: string | null;
  /** Course/organization name, when known. */
  orgName?: string | null;
  /** Fulfillment fields for confirmed/shipped/invoiced emails. */
  fulfillment?: FulfillmentFields | null;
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

/** "Hi Sam," / "Hi Sam and the Granite Falls team," style greeting. */
export function greetingLine(context: OrderNotificationContext): string {
  const name = cleanAccountField(context.contactName);
  const org = cleanAccountField(context.orgName);
  const firstName = name ? name.split(' ')[0] : null;
  if (firstName && org) return `Hi ${firstName} and the ${org} team,`;
  if (firstName) return `Hi ${firstName},`;
  if (org) return `Hi ${org} team,`;
  return 'Hi,';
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
      greetingLine(context),
      '',
      `Thanks — your GCore order ${context.orderNumber} has been received.`,
      '',
      lineItemsText(context.items),
      '',
      formatEstimatedTotal(context.total),
      ESTIMATE_PRICING_NOTE,
      ...checkoutFieldsText(context),
      '',
      'We will confirm the final price with you before fulfillment, then email you again when your order ships and when it is invoiced.',
      '',
      'Questions? Reply to this email.',
      '— GCore',
    ];
    notifications.push({
      kind: 'order_confirmation',
      recipient: context.customerEmail,
      subject: `GCore order ${context.orderNumber} received — est. ${formatMoney(context.total)}`,
      text: customerLines.join('\n'),
    });
  }

  return notifications;
}

/**
 * Customer email for an admin fulfillment status change: final-price
 * confirmation (confirmed), shipment + tracking link (shipped),
 * invoice details (invoiced), delivered/cancelled notices, and a
 * generic fallback for legacy statuses. Null without an email.
 * Callers invoke this on a real status change, or on a same-status
 * save where the admin explicitly asked to (re)send
 * (resend_email: true); default same-status saves never resend.
 *
 * Estimate labeling: once an order is confirmed (or beyond), the
 * final/invoice amounts are the truth, so the estimate is demoted
 * to a small "Original estimate" line and the "final price
 * confirmed before fulfillment" note is dropped — appending either
 * would contradict the amounts above it. Pre-confirmation and
 * legacy-without-final-total emails keep the full estimate label.
 */
export function buildStatusNotification(
  context: OrderNotificationContext
): OrderNotification | null {
  if (!context.customerEmail || !context.status) {
    return null;
  }
  const status = context.status;
  const f = context.fulfillment ?? null;
  const label = isOrderStatus(status) ? ORDER_STATUS_LABELS[status] : status;
  const org = cleanAccountField(context.orgName);
  const forOrg = org ? ` for ${org}` : '';

  let subject: string;
  let headline: string;
  const detailLines: string[] = [];

  switch (status) {
    case 'confirmed':
      subject = `GCore order ${context.orderNumber} confirmed — final total ${f?.finalTotal != null ? formatMoney(f.finalTotal) : 'to follow'}`;
      headline = `Good news — your GCore order ${context.orderNumber}${forOrg} is confirmed.`;
      if (f?.finalTotal != null) {
        detailLines.push(`Final total: ${formatMoney(f.finalTotal)}`);
        detailLines.push(
          'This is the final price for this order, confirmed before fulfillment as promised.'
        );
      }
      detailLines.push('We will email you with tracking as soon as it ships.');
      break;
    case 'shipped': {
      const url = trackingUrl(f?.carrier, f?.trackingNumber);
      subject = `GCore order ${context.orderNumber} shipped${f?.carrier ? ` via ${cleanAccountField(f.carrier)}` : ''}`;
      headline = `Your GCore order ${context.orderNumber}${forOrg} has shipped.`;
      if (f?.finalTotal != null) {
        detailLines.push(`Final total: ${formatMoney(f.finalTotal)}`);
      }
      if (f?.carrier) detailLines.push(`Carrier: ${cleanAccountField(f.carrier)}`);
      if (f?.trackingNumber) {
        detailLines.push(`Tracking number: ${cleanAccountField(f.trackingNumber)}`);
      }
      if (url) detailLines.push(`Track your shipment: ${url}`);
      break;
    }
    case 'invoiced':
      subject = `GCore invoice ${f?.invoiceNumber ? cleanAccountField(f.invoiceNumber) : ''} for order ${context.orderNumber}`.replace('  ', ' ');
      headline = `Your GCore order ${context.orderNumber}${forOrg} has been invoiced.`;
      if (f?.invoiceNumber) {
        detailLines.push(`Invoice number: ${cleanAccountField(f.invoiceNumber)}`);
      }
      if (f?.invoiceAmount != null) {
        detailLines.push(`Invoice amount: ${formatMoney(f.invoiceAmount)}`);
      }
      if (f?.invoiceTerms) {
        detailLines.push(`Terms: ${cleanAccountField(f.invoiceTerms)}`);
      }
      if (context.poNumber) {
        detailLines.push(`PO number: ${context.poNumber}`);
      }
      detailLines.push('Questions about this invoice? Reply to this email.');
      break;
    case 'delivered':
      subject = `GCore order ${context.orderNumber} delivered`;
      headline = `Your GCore order ${context.orderNumber}${forOrg} has been delivered.`;
      if (f?.finalTotal != null) {
        detailLines.push(`Final total: ${formatMoney(f.finalTotal)}`);
      }
      detailLines.push('Thanks for ordering with GCore. Reply to this email if anything is not right.');
      break;
    case 'cancelled':
      subject = `GCore order ${context.orderNumber} cancelled`;
      headline = `Your GCore order ${context.orderNumber}${forOrg} has been cancelled.`;
      detailLines.push('Questions? Reply to this email.');
      break;
    default:
      subject = `GCore order ${context.orderNumber} is now ${status}`;
      headline = `Your GCore order ${context.orderNumber} is now ${label.toLowerCase()}.`;
      break;
  }

  // Confirmed-and-beyond (plus legacy fulfilled once a final total
  // exists): relabel the estimate as the original estimate and drop
  // the final-price note. Cancelled: no amounts are owed, so no
  // estimate block at all. Everything else keeps the full label.
  const confirmedOrBeyond =
    status === 'confirmed' ||
    status === 'shipped' ||
    status === 'invoiced' ||
    status === 'delivered' ||
    (status === 'fulfilled' && f?.finalTotal != null);
  const estimateLines =
    status === 'cancelled'
      ? []
      : confirmedOrBeyond
        ? [`Original estimate: ${formatMoney(context.total)}`]
        : [formatEstimatedTotal(context.total), ESTIMATE_PRICING_NOTE];

  const lines = [
    greetingLine(context),
    '',
    headline,
    '',
    ...(detailLines.length ? [...detailLines, ''] : []),
    lineItemsText(context.items),
    '',
    ...estimateLines,
    ...checkoutFieldsText(context),
    '',
    '— GCore',
  ];
  return {
    kind: 'order_status',
    recipient: context.customerEmail,
    subject,
    text: lines.join('\n'),
  };
}

// Minimal shape of the Supabase client this module needs, so tests can
// pass a fake and routes can cast their session client.
export interface NotificationRpcError {
  message: string;
  /** Postgres SQLSTATE / PostgREST code, when the client provides one. */
  code?: string;
}

export interface NotificationRpcClient {
  rpc: (
    name: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: NotificationRpcError | null }>;
}

/**
 * True only when the queue RPC does not exist yet (migration not
 * applied): Postgres 42883 (undefined_function) or PostgREST
 * PGRST202 (function not found in schema cache). That is the one
 * queue failure where falling through to delivery is safe — no
 * log row was written and no dedupe state exists to double-send
 * against. Any other queue error (flood cap, auth, constraint,
 * lost response, ...) means the log/dedupe state is unknown, so
 * delivery is skipped and the result is failed instead.
 */
export function isUndefinedFunctionError(
  error: NotificationRpcError | null | undefined
): boolean {
  return error?.code === '42883' || error?.code === 'PGRST202';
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

interface DeliverableNotification {
  recipient: string;
  subject: string;
  text: string;
}

async function deliverViaResend(
  notification: DeliverableNotification,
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
  let queueError: string | null = null;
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
        code: error.code ?? null,
      });
      if (!isUndefinedFunctionError(error)) {
        queueError = `queue_failed: ${error.message}`;
      }
    } else if (typeof data === 'string') {
      notificationId = data;
    }
  } catch (error) {
    logger.error('Failed to log order notification', {
      orderId,
      kind: notification.kind,
      error: error instanceof Error ? error.message : 'unknown error',
    });
    queueError = `queue_failed: ${
      error instanceof Error ? error.message : 'unknown error'
    }`;
  }

  if (queueError) {
    // Do not send: the notification was not logged and its
    // dedupe state is unknown, so sending could double-send.
    return {
      kind: notification.kind,
      recipient: notification.recipient,
      status: 'failed',
      error: queueError,
      notificationId: null,
    };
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

// ── Account notifications (signup request + approval) ──────────
// Same Resend pattern and never-blocks rule as order email, logged
// to public.account_notifications via queue/mark RPCs (migration
// 20261217000000_account_notifications.sql). order_notifications
// cannot hold these rows: order_id is NOT NULL and its kind check
// only allows the three order kinds.
//
// Graceful degradation, in order:
//   * Migration not applied yet: the queue RPC errors with an
//     undefined-function code (42883/PGRST202), we log it, and
//     delivery is still attempted (Resend may already be
//     configured). If Resend is also unconfigured the result is
//     failed/provider_not_configured and logged — visible in
//     server logs, and in the admin panel once the migration lands.
//   * Any other queue RPC error: delivery is skipped and the
//     result is failed/queue_failed — the log/dedupe state is
//     unknown, so sending could double-send.
//   * Queue RPC returns null: a duplicate was deduped server-side
//     (signup alert once per account; approval email once per
//     hour), so delivery is skipped and status is 'deduped'.

export type AccountNotificationKind =
  | 'signup_request_admin'
  | 'account_approved';

export interface AccountNotification {
  kind: AccountNotificationKind;
  recipient: string;
  subject: string;
  text: string;
}

export interface AccountNotificationContext {
  userId: string;
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  phone: string | null;
}

/**
 * Collapse CR/LF and every other whitespace run in a
 * user-supplied account field to a single space. These fields
 * land in email subjects, greetings, and body lines, where raw
 * newlines would allow header/body injection (a company name
 * containing "\r\nBcc: ..." must never survive into a subject).
 * Returns null for empty/whitespace-only input.
 */
export function cleanAccountField(
  value: string | null | undefined
): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

function accountLines(context: AccountNotificationContext): string[] {
  const lines: string[] = [];
  const fullName = cleanAccountField(context.fullName);
  const companyName = cleanAccountField(context.companyName);
  const email = cleanAccountField(context.email);
  const phone = cleanAccountField(context.phone);
  if (fullName) lines.push(`Name: ${fullName}`);
  if (companyName) lines.push(`Course/company: ${companyName}`);
  if (email) lines.push(`Email: ${email}`);
  if (phone) lines.push(`Phone: ${phone}`);
  return lines;
}

/** Admin alert for a new pending signup. Recipient: orderNotifyEmail. */
export function buildSignupRequestNotification(
  context: AccountNotificationContext,
  env: Env = process.env
): AccountNotification {
  const who =
    cleanAccountField(context.companyName) ||
    cleanAccountField(context.fullName) ||
    cleanAccountField(context.email) ||
    'a new account';
  return {
    kind: 'signup_request_admin',
    recipient: orderNotifyEmail(env),
    subject: `[GCore] New account awaiting approval — ${who}`,
    text: [
      'A new GCore account is awaiting approval.',
      '',
      ...accountLines(context),
      '',
      'Approve or disable it in the GCore admin panel (Customers).',
      'Until approved, the account can browse the catalog but cannot scan or order.',
    ].join('\n'),
  };
}

/** Customer email when an admin approves the account. Null without email. */
export function buildAccountApprovedNotification(
  context: AccountNotificationContext
): AccountNotification | null {
  const email = cleanAccountField(context.email)?.replace(/ /g, '');
  if (!email) return null;
  const fullName = cleanAccountField(context.fullName);
  const greeting = fullName ? `Hi ${fullName},` : 'Hi,';
  return {
    kind: 'account_approved',
    recipient: email,
    subject: 'Your GCore account is approved',
    text: [
      greeting,
      '',
      'Your GCore account has been approved. Scanning and ordering are now unlocked.',
      '',
      'Sign in at https://gcoregolf.com to browse the catalog, scan a part, or place an order.',
      'Catalog prices are estimates; the final price is confirmed before fulfillment.',
      '',
      'Questions? Reply to this email.',
    ].join('\n'),
  };
}

export interface AccountNotificationSendResult {
  kind: AccountNotificationKind;
  recipient: string;
  status: 'sent' | 'failed' | 'deduped';
  error: string | null;
  notificationId: string | null;
}

async function sendAccountOne(
  client: NotificationRpcClient,
  userId: string,
  notification: AccountNotification,
  env: Env,
  fetchFn: typeof fetch
): Promise<AccountNotificationSendResult> {
  let notificationId: string | null = null;
  let deduped = false;
  let queueError: string | null = null;
  try {
    const { data, error } = await client.rpc('queue_account_notification', {
      p_user_id: userId,
      p_kind: notification.kind,
      p_recipient: notification.recipient,
      p_subject: notification.subject.slice(0, 300),
    });
    if (error) {
      logger.error('Failed to log account notification', {
        userId,
        kind: notification.kind,
        error: error.message,
        code: error.code ?? null,
      });
      // Only an undefined-function error (migration not applied
      // yet) falls through to delivery. Any other queue error
      // leaves log/dedupe state unknown: fail without sending.
      if (!isUndefinedFunctionError(error)) {
        queueError = `queue_failed: ${error.message}`;
      }
    } else if (typeof data === 'string') {
      notificationId = data;
    } else if (data === null) {
      deduped = true;
    }
  } catch (error) {
    logger.error('Failed to log account notification', {
      userId,
      kind: notification.kind,
      error: error instanceof Error ? error.message : 'unknown error',
    });
    queueError = `queue_failed: ${
      error instanceof Error ? error.message : 'unknown error'
    }`;
  }

  if (queueError) {
    return {
      kind: notification.kind,
      recipient: notification.recipient,
      status: 'failed',
      error: queueError,
      notificationId: null,
    };
  }

  if (deduped) {
    return {
      kind: notification.kind,
      recipient: notification.recipient,
      status: 'deduped',
      error: null,
      notificationId: null,
    };
  }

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

  if (notificationId) {
    try {
      const { error: markError } = await client.rpc(
        'mark_account_notification',
        {
          p_notification_id: notificationId,
          p_status: status,
          p_error: error,
        }
      );
      if (markError) {
        logger.error('Failed to update account notification status', {
          userId,
          kind: notification.kind,
          error: markError.message,
        });
      }
    } catch (markError) {
      logger.error('Failed to update account notification status', {
        userId,
        kind: notification.kind,
        error:
          markError instanceof Error ? markError.message : 'unknown error',
      });
    }
  }

  if (status === 'failed') {
    logger.error('Account notification not delivered', {
      userId,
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
 * Log + attempt delivery for account notifications. Never throws:
 * signup and admin approval have already succeeded by the time
 * this runs, and email must not turn either into a failure.
 */
export async function sendAccountNotifications(
  client: NotificationRpcClient,
  userId: string,
  notifications: AccountNotification[],
  options: SendNotificationsOptions = {}
): Promise<AccountNotificationSendResult[]> {
  const env = options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  return Promise.all(
    notifications.map((notification) =>
      sendAccountOne(client, userId, notification, env, fetchFn)
    )
  );
}
