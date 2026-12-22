// Step 3 order payload validation + created-order normalization.
//
// The browser payload is never trusted for pricing: it only carries
// SKUs, quantities, and checkout fields. Prices, visibility, stock,
// the order number, and the total are all decided server-side by the
// create_order RPC (see supabase/migrations/20261214000000_step3_ordering.sql).
// This module is the API-route gate in front of that RPC so malformed
// payloads fail fast with a clear 400 instead of a database error.

export const MAX_ORDER_LINES = 100;
export const MAX_ORDER_QUANTITY = 999;
export const MAX_PO_NUMBER_LENGTH = 100;
export const MAX_DELIVERY_ADDRESS_LENGTH = 500;
export const MAX_ORDER_NOTES_LENGTH = 2000;

export interface OrderLineInput {
  sku: string;
  quantity: number;
}

export interface ValidatedOrderPayload {
  /** Duplicate SKUs aggregated into a single line, sorted by SKU. */
  items: OrderLineInput[];
  /** Client-generated UUID identifying one checkout attempt. */
  idempotencyKey: string;
  poNumber: string | null;
  deliveryAddress: string | null;
  notes: string | null;
}

export type OrderPayloadResult =
  | { ok: true; value: ValidatedOrderPayload }
  | { ok: false; error: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidIdempotencyKey(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

function optionalText(
  value: unknown,
  fieldLabel: string,
  maxLength: number
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: `${fieldLabel} must be text.` };
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      error: `${fieldLabel} is too long (max ${maxLength} characters).`,
    };
  }
  return { ok: true, value: trimmed.length > 0 ? trimmed : null };
}

/**
 * Validate a POST /api/order body. Accepts snake_case checkout fields
 * (po_number / delivery_address / notes, as the cart sends) and
 * camelCase equivalents. Any client-supplied price is ignored.
 */
export function validateOrderPayload(body: unknown): OrderPayloadResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Cart is empty' };
  }
  const record = body as Record<string, unknown>;
  const rawItems = record.items;

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { ok: false, error: 'Cart is empty' };
  }
  if (rawItems.length > MAX_ORDER_LINES) {
    return {
      ok: false,
      error: `Too many order lines (${rawItems.length}); limit is ${MAX_ORDER_LINES}.`,
    };
  }

  const quantityBySku = new Map<string, number>();
  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { ok: false, error: 'Invalid order item.' };
    }
    const item = rawItem as Record<string, unknown>;
    const sku = typeof item.sku === 'string' ? item.sku.trim() : '';
    if (!sku || sku.length > 64) {
      return { ok: false, error: 'Invalid order item: missing SKU.' };
    }
    const quantity = item.quantity;
    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ORDER_QUANTITY
    ) {
      return {
        ok: false,
        error: `Invalid quantity for SKU ${sku}: must be a whole number between 1 and ${MAX_ORDER_QUANTITY}.`,
      };
    }
    const aggregated = (quantityBySku.get(sku) ?? 0) + quantity;
    if (aggregated > MAX_ORDER_QUANTITY) {
      return {
        ok: false,
        error: `Invalid quantity for SKU ${sku}: total exceeds ${MAX_ORDER_QUANTITY}.`,
      };
    }
    quantityBySku.set(sku, aggregated);
  }

  const poNumber = optionalText(
    record.po_number ?? record.poNumber,
    'PO number',
    MAX_PO_NUMBER_LENGTH
  );
  if (!poNumber.ok) return poNumber;
  const deliveryAddress = optionalText(
    record.delivery_address ?? record.deliveryAddress,
    'Delivery address',
    MAX_DELIVERY_ADDRESS_LENGTH
  );
  if (!deliveryAddress.ok) return deliveryAddress;
  const notes = optionalText(record.notes, 'Notes', MAX_ORDER_NOTES_LENGTH);
  if (!notes.ok) return notes;

  const rawKey = record.idempotencyKey ?? record.idempotency_key;
  if (!isValidIdempotencyKey(rawKey)) {
    return {
      ok: false,
      error: 'Invalid order request. Please refresh the page and try again.',
    };
  }

  return {
    ok: true,
    value: {
      items: [...quantityBySku.entries()]
        .map(([sku, quantity]) => ({ sku, quantity }))
        .sort((a, b) => a.sku.localeCompare(b.sku)),
      idempotencyKey: (rawKey as string).trim().toLowerCase(),
      poNumber: poNumber.value,
      deliveryAddress: deliveryAddress.value,
      notes: notes.value,
    },
  };
}

export interface CreatedOrderLine {
  sku: string;
  name: string;
  quantity: number;
  price_at_purchase: number;
  line_total: number;
}

export interface CreatedOrder {
  orderId: string;
  orderNumber: string;
  total: number;
  items: CreatedOrderLine[];
  /** True when create_order returned an earlier order for the same key. */
  replayed: boolean;
}

function asNumber(value: unknown): number {
  const num = typeof value === 'string' ? Number(value) : value;
  return typeof num === 'number' && Number.isFinite(num) ? num : 0;
}

/** Normalize the jsonb returned by the create_order RPC. */
export function parseCreatedOrder(data: unknown): CreatedOrder | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }
  const record = data as Record<string, unknown>;
  const orderId = typeof record.order_id === 'string' ? record.order_id : '';
  const orderNumber =
    typeof record.order_number === 'string' ? record.order_number : '';
  if (!orderId || !orderNumber) {
    return null;
  }
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items: CreatedOrderLine[] = rawItems
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    )
    .map((item) => {
      const quantity = asNumber(item.quantity);
      const price = asNumber(item.price_at_purchase);
      return {
        sku: typeof item.sku === 'string' ? item.sku : '',
        name: typeof item.name === 'string' ? item.name : '',
        quantity,
        price_at_purchase: price,
        line_total:
          item.line_total === undefined
            ? Math.round(quantity * price * 100) / 100
            : asNumber(item.line_total),
      };
    });
  return {
    orderId,
    orderNumber,
    total: asNumber(record.total),
    items,
    replayed: record.replayed === true,
  };
}

/**
 * create_order raises plain-language exceptions for caller mistakes
 * (unavailable SKUs, bad quantities, empty cart, rate limit).
 * Those are safe and useful to show the customer; anything else is a server
 * fault and must not leak database detail.
 */
const ORDER_USER_ERROR_PREFIXES = [
  'Some items are not available to order:',
  'Cart is empty',
  'Invalid order item',
  'Invalid quantity for SKU',
  'Too many order lines',
  'PO number is too long',
  'Delivery address is too long',
  'Notes is too long',
  'Unauthorized.',
  // Step 4 approval gate (assert_can_order in the database).
  'Account pending approval:',
  'Account disabled:',
  // Database order rate limit (assert_can_order).
  'Too many order requests.',
];

export function isOrderUserError(message: string): boolean {
  return ORDER_USER_ERROR_PREFIXES.some((prefix) => message.startsWith(prefix));
}

/**
 * HTTP status for a create_order user error: approval-gate
 * rejections are 403 (authenticated but not allowed to order
 * yet); other caller mistakes are 400.
 */
export function orderErrorStatus(message: string): 400 | 403 | 429 {
  if (message.startsWith('Too many order requests.')) return 429;
  return message.startsWith('Account pending approval:') ||
    message.startsWith('Account disabled:')
    ? 403
    : 400;
}
