// Fulfillment workflow (2026-12-22): pure status/transition/tracking
// logic shared by the admin API, admin UI, customer history, and
// email builders. The database RPC (admin_update_order_fulfillment,
// migration 20261222010000) enforces the same rules server-side.
//
// Flow: pending (Received) -> confirmed -> shipped -> invoiced ->
// delivered, with cancelled from pending/confirmed. Forward skips
// are allowed (e.g. pending -> shipped when confirmation happened
// offline) as long as the target stage's required fields are set.
// 'fulfilled' is a legacy status kept readable; it ranks with
// confirmed and can move forward to shipped/invoiced/delivered or
// cancelled. Same-status saves edit fields and do not re-email
// unless the admin explicitly asks (resend_email: true — e.g. the
// status email failed, or tracking/final total was corrected).
//
// Deploy-before-migration: until the fulfillment columns/RPC exist,
// only the legacy statuses (pending/fulfilled/shipped/cancelled)
// can save, and only without fulfillment fields (there is nowhere
// to store them). validateLegacyFulfillmentUpdate covers that path
// so shipped/fulfilled stay reachable pre-migration.

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'fulfilled'
  | 'shipped'
  | 'invoiced'
  | 'delivered'
  | 'cancelled';

export const VALID_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'shipped',
  'invoiced',
  'delivered',
  'fulfilled',
  'cancelled',
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Received',
  confirmed: 'Confirmed',
  fulfilled: 'Fulfilled',
  shipped: 'Shipped',
  invoiced: 'Invoiced',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return (
    typeof value === 'string' &&
    (VALID_ORDER_STATUSES as string[]).includes(value)
  );
}

const STATUS_RANK: Record<OrderStatus, number> = {
  pending: 0,
  confirmed: 1,
  fulfilled: 1,
  shipped: 2,
  invoiced: 3,
  delivered: 4,
  cancelled: -1,
};

/** Statuses an admin may move to from `from` (including itself). */
export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  if (from === 'cancelled' || from === 'delivered') return [from];
  const forward = VALID_ORDER_STATUSES.filter(
    (s) =>
      s !== 'cancelled' &&
      s !== 'fulfilled' &&
      STATUS_RANK[s] >= STATUS_RANK[from]
  );
  const canCancel = from === 'pending' || from === 'confirmed' || from === 'fulfilled';
  // Keep the current legacy status selectable for field edits.
  const withCurrent = forward.includes(from) ? forward : [from, ...forward];
  return canCancel ? [...withCurrent, 'cancelled'] : withCurrent;
}

export function isAllowedTransition(from: OrderStatus, to: OrderStatus): boolean {
  return allowedNextStatuses(from).includes(to);
}

/** Forward rank for stage gating (cancelled ranks below pending). */
export function orderStatusRank(status: OrderStatus): number {
  return STATUS_RANK[status];
}

/** Statuses the pre-fulfillment schema accepts. */
export const LEGACY_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'fulfilled',
  'shipped',
  'cancelled',
];

/**
 * Statuses reachable before the fulfillment migration is applied.
 * Unlike the post-migration flow, pending -> fulfilled is a real
 * transition here (it was the old "done" state), and shipped is
 * terminal apart from same-status saves.
 */
export function legacyAllowedNextStatuses(from: OrderStatus): OrderStatus[] {
  switch (from) {
    case 'pending':
      return ['pending', 'fulfilled', 'shipped', 'cancelled'];
    case 'fulfilled':
      return ['fulfilled', 'shipped', 'cancelled'];
    case 'shipped':
      return ['shipped'];
    case 'cancelled':
      return ['cancelled'];
    default:
      // A post-migration status cannot exist pre-migration; keep it
      // selectable so a same-status save does not corrupt it.
      return [from];
  }
}

export function isLegacyAllowedTransition(
  from: OrderStatus,
  to: OrderStatus
): boolean {
  return legacyAllowedNextStatuses(from).includes(to);
}

/**
 * Whether a save emails the customer: on a real status change, or
 * on a same-status save where the admin explicitly chose to
 * (re)send. Default same-status saves never email.
 */
export function shouldEmailStatusUpdate(
  previousStatus: OrderStatus,
  status: OrderStatus,
  resendEmail: boolean
): boolean {
  return previousStatus !== status || resendEmail;
}

export interface FulfillmentFields {
  finalTotal: number | null;
  carrier: string | null;
  trackingNumber: string | null;
  invoiceNumber: string | null;
  invoiceAmount: number | null;
  invoiceTerms: string | null;
}

export const MAX_CARRIER_LENGTH = 60;
export const MAX_TRACKING_LENGTH = 100;
export const MAX_INVOICE_NUMBER_LENGTH = 60;
export const MAX_INVOICE_TERMS_LENGTH = 120;
export const MAX_FULFILLMENT_AMOUNT = 1_000_000;

function cleanText(
  value: unknown,
  label: string,
  maxLength: number
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false, error: `${label} must be text.` };
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (trimmed.length > maxLength) {
    return { ok: false, error: `${label} is too long (max ${maxLength} characters).` };
  }
  return { ok: true, value: trimmed || null };
}

function cleanAmount(
  value: unknown,
  label: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) {
    return { ok: false, error: `${label} must be a number.` };
  }
  if (num <= 0 || num > MAX_FULFILLMENT_AMOUNT) {
    return {
      ok: false,
      error: `${label} must be greater than $0 and at most $${MAX_FULFILLMENT_AMOUNT.toLocaleString()}.`,
    };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

export type FulfillmentUpdateResult =
  | {
      ok: true;
      status: OrderStatus;
      fields: FulfillmentFields;
      /** Explicit "email customer" ask on a same-status save. */
      resendEmail: boolean;
    }
  | {
      ok: false;
      error: string;
      /** True when only the fulfillment migration can unblock this. */
      migrationRequired?: boolean;
    };

const EMPTY_FIELDS: FulfillmentFields = {
  finalTotal: null,
  carrier: null,
  trackingNumber: null,
  invoiceNumber: null,
  invoiceAmount: null,
  invoiceTerms: null,
};

function parseResendEmail(
  record: Record<string, unknown>,
  status: OrderStatus
): { ok: true; value: boolean } | { ok: false; error: string } {
  const raw =
    'resend_email' in record
      ? record.resend_email
      : 'resendEmail' in record
        ? record.resendEmail
        : 'email_customer' in record
          ? record.email_customer
          : undefined;
  if (raw === undefined) return { ok: true, value: false };
  if (typeof raw !== 'boolean') {
    return { ok: false, error: 'resend_email must be true or false.' };
  }
  if (raw && status === 'pending') {
    return {
      ok: false,
      error:
        'There is no status email to resend while the order is still Received.',
    };
  }
  return { ok: true, value: raw };
}

/**
 * Validate an admin fulfillment PATCH body against the order's
 * current status and already-stored fields. Fields omitted from the
 * body keep their stored value (so a shipped save need not resend
 * the final total); an explicit null clears a field unless the
 * target status requires it.
 */
export function validateFulfillmentUpdate(
  body: unknown,
  currentStatus: OrderStatus,
  existing: FulfillmentFields
): FulfillmentUpdateResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.' };
  }
  const record = body as Record<string, unknown>;
  const status = record.status ?? currentStatus;
  if (!isOrderStatus(status)) {
    return {
      ok: false,
      error: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}`,
    };
  }
  if (!isAllowedTransition(currentStatus, status)) {
    return {
      ok: false,
      error: `Cannot move an order from ${ORDER_STATUS_LABELS[currentStatus]} to ${ORDER_STATUS_LABELS[status]}.`,
    };
  }

  const pick = (snake: string, camel: string) =>
    snake in record ? record[snake] : camel in record ? record[camel] : undefined;

  const finalTotalRaw = pick('final_total', 'finalTotal');
  const carrierRaw = pick('carrier', 'carrier');
  const trackingRaw = pick('tracking_number', 'trackingNumber');
  const invoiceNumberRaw = pick('invoice_number', 'invoiceNumber');
  const invoiceAmountRaw = pick('invoice_amount', 'invoiceAmount');
  const invoiceTermsRaw = pick('invoice_terms', 'invoiceTerms');

  const finalTotal =
    finalTotalRaw === undefined
      ? { ok: true as const, value: existing.finalTotal }
      : cleanAmount(finalTotalRaw, 'Final total');
  if (!finalTotal.ok) return finalTotal;
  const carrier =
    carrierRaw === undefined
      ? { ok: true as const, value: existing.carrier }
      : cleanText(carrierRaw, 'Carrier', MAX_CARRIER_LENGTH);
  if (!carrier.ok) return carrier;
  const trackingNumber =
    trackingRaw === undefined
      ? { ok: true as const, value: existing.trackingNumber }
      : cleanText(trackingRaw, 'Tracking number', MAX_TRACKING_LENGTH);
  if (!trackingNumber.ok) return trackingNumber;
  const invoiceNumber =
    invoiceNumberRaw === undefined
      ? { ok: true as const, value: existing.invoiceNumber }
      : cleanText(invoiceNumberRaw, 'Invoice number', MAX_INVOICE_NUMBER_LENGTH);
  if (!invoiceNumber.ok) return invoiceNumber;
  const invoiceAmount =
    invoiceAmountRaw === undefined
      ? { ok: true as const, value: existing.invoiceAmount }
      : cleanAmount(invoiceAmountRaw, 'Invoice amount');
  if (!invoiceAmount.ok) return invoiceAmount;
  const invoiceTerms =
    invoiceTermsRaw === undefined
      ? { ok: true as const, value: existing.invoiceTerms }
      : cleanText(invoiceTermsRaw, 'Invoice terms', MAX_INVOICE_TERMS_LENGTH);
  if (!invoiceTerms.ok) return invoiceTerms;

  const fields: FulfillmentFields = {
    finalTotal: finalTotal.value,
    carrier: carrier.value,
    trackingNumber: trackingNumber.value,
    invoiceNumber: invoiceNumber.value,
    invoiceAmount: invoiceAmount.value,
    invoiceTerms: invoiceTerms.value,
  };

  const rank = STATUS_RANK[status];
  if (rank >= 1 && status !== 'cancelled' && fields.finalTotal === null) {
    return {
      ok: false,
      error: 'Enter the final total before confirming this order.',
    };
  }
  if (rank >= 2 && (!fields.carrier || !fields.trackingNumber)) {
    return {
      ok: false,
      error: 'Enter the carrier and tracking number before marking this order shipped.',
    };
  }
  if (rank >= 3 && (!fields.invoiceNumber || fields.invoiceAmount === null)) {
    return {
      ok: false,
      error: 'Enter the invoice number and amount before marking this order invoiced.',
    };
  }

  const resendEmail = parseResendEmail(record, status);
  if (!resendEmail.ok) return resendEmail;

  return { ok: true, status, fields, resendEmail: resendEmail.value };
}

/**
 * Validate an admin PATCH while the fulfillment migration has not
 * been applied yet. Legacy status transitions (pending ->
 * fulfilled/shipped/cancelled, fulfilled -> shipped/cancelled)
 * save with no fulfillment fields — there are no columns to store
 * them in. Asking for a post-migration status, or sending any
 * non-empty fulfillment field, is migrationRequired (the route
 * answers 503) rather than silently dropping the values. Explicit
 * nulls/empty strings (what the admin form sends for blank inputs)
 * are fine.
 */
export function validateLegacyFulfillmentUpdate(
  body: unknown,
  currentStatus: OrderStatus
): FulfillmentUpdateResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.' };
  }
  const record = body as Record<string, unknown>;
  const status = record.status ?? currentStatus;
  if (!isOrderStatus(status)) {
    return {
      ok: false,
      error: `Invalid status. Must be one of: ${VALID_ORDER_STATUSES.join(', ')}`,
    };
  }
  const migrationRequired = {
    ok: false as const,
    migrationRequired: true,
    error:
      'Fulfillment is not set up in the database yet. Apply the fulfillment migration, then try again.',
  };
  if (!LEGACY_ORDER_STATUSES.includes(status)) {
    return migrationRequired;
  }
  if (!isLegacyAllowedTransition(currentStatus, status)) {
    return {
      ok: false,
      error: `Cannot move an order from ${ORDER_STATUS_LABELS[currentStatus]} to ${ORDER_STATUS_LABELS[status]}.`,
    };
  }
  const fieldKeys = [
    'final_total',
    'finalTotal',
    'carrier',
    'tracking_number',
    'trackingNumber',
    'invoice_number',
    'invoiceNumber',
    'invoice_amount',
    'invoiceAmount',
    'invoice_terms',
    'invoiceTerms',
  ];
  const wantsFields = fieldKeys.some((key) => {
    const value = record[key];
    return value !== undefined && value !== null && value !== '';
  });
  if (wantsFields) {
    return migrationRequired;
  }
  const resendEmail = parseResendEmail(record, status);
  if (!resendEmail.ok) return resendEmail;
  return {
    ok: true,
    status,
    fields: { ...EMPTY_FIELDS },
    resendEmail: resendEmail.value,
  };
}

/** Carrier tracking URL, or null for unknown carriers (show plain). */
export function trackingUrl(
  carrier: string | null | undefined,
  trackingNumber: string | null | undefined
): string | null {
  const number = trackingNumber?.trim();
  if (!number) return null;
  const name = (carrier ?? '').trim().toLowerCase();
  const encoded = encodeURIComponent(number);
  if (name.includes('ups')) {
    return `https://www.ups.com/track?tracknum=${encoded}`;
  }
  if (name.includes('fedex')) {
    return `https://www.fedex.com/fedextrack/?trknbr=${encoded}`;
  }
  if (name.includes('usps') || name.includes('postal')) {
    return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encoded}`;
  }
  if (name.includes('dhl')) {
    return `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${encoded}`;
  }
  return null;
}

/**
 * True when a Supabase/PostgREST error means the fulfillment
 * columns/RPC are not in the database yet (migration not applied):
 * 42703 undefined_column, 42883 undefined_function, PGRST202
 * function not found, PGRST204 column not found in schema cache.
 * Lets reads fall back to the legacy column set so the app can
 * deploy before or after the migration.
 *
 * Gated on the error CODE only, never the message: RPC validation
 * errors (P0001) mention field names like "carrier" ("Enter the
 * carrier and tracking number…") and must surface as 400s, not be
 * mistaken for a missing migration.
 */
export function isMissingFulfillmentSchemaError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return ['42703', '42883', 'PGRST202', 'PGRST204'].includes(error.code ?? '');
}

export const FULFILLMENT_COLUMNS =
  'final_total, confirmed_at, carrier, tracking_number, shipped_at, invoice_number, invoice_amount, invoice_terms, invoiced_at, delivered_at';

export interface FulfillmentRecord extends FulfillmentFields {
  confirmedAt: string | null;
  shippedAt: string | null;
  invoicedAt: string | null;
  deliveredAt: string | null;
}

export const EMPTY_FULFILLMENT: FulfillmentRecord = {
  finalTotal: null,
  carrier: null,
  trackingNumber: null,
  invoiceNumber: null,
  invoiceAmount: null,
  invoiceTerms: null,
  confirmedAt: null,
  shippedAt: null,
  invoicedAt: null,
  deliveredAt: null,
};

function asAmount(value: unknown): number | null {
  const num = typeof value === 'string' ? Number(value) : value;
  return typeof num === 'number' && Number.isFinite(num) ? num : null;
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Normalize a raw orders row (either schema vintage) to camelCase. */
export function parseFulfillment(row: Record<string, unknown>): FulfillmentRecord {
  return {
    finalTotal: asAmount(row.final_total),
    carrier: asText(row.carrier),
    trackingNumber: asText(row.tracking_number),
    invoiceNumber: asText(row.invoice_number),
    invoiceAmount: asAmount(row.invoice_amount),
    invoiceTerms: asText(row.invoice_terms),
    confirmedAt: asText(row.confirmed_at),
    shippedAt: asText(row.shipped_at),
    invoicedAt: asText(row.invoiced_at),
    deliveredAt: asText(row.delivered_at),
  };
}
