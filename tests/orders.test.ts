import { describe, it, expect } from 'vitest';
import {
  isOrderUserError,
  orderErrorStatus,
  parseCreatedOrder,
  validateOrderPayload,
} from '@/lib/orders';
import { createRateLimiter } from '@/lib/rate-limit';

const KEY = '123e4567-e89b-12d3-a456-426614174000';

describe('validateOrderPayload', () => {
  it('accepts items plus snake_case checkout fields, ignoring client prices', () => {
    const result = validateOrderPayload({
      items: [{ sku: 'GB-12', quantity: 2, price: 0.01 }],
      po_number: ' PO-42 ',
      delivery_address: '1 Fairway Dr',
      notes: 'Gate code 1234',
      idempotencyKey: KEY,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        items: [{ sku: 'GB-12', quantity: 2 }],
        poNumber: 'PO-42',
        deliveryAddress: '1 Fairway Dr',
        notes: 'Gate code 1234',
        idempotencyKey: KEY,
      },
    });
  });

  it('accepts camelCase checkout fields and defaults them to null', () => {
    const result = validateOrderPayload({
      items: [{ sku: 'GB-12', quantity: 1 }],
      poNumber: 'PO-7',
      idempotencyKey: KEY,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.poNumber).toBe('PO-7');
      expect(result.value.deliveryAddress).toBeNull();
      expect(result.value.notes).toBeNull();
    }
  });

  it('aggregates duplicate SKUs and sorts lines', () => {
    const result = validateOrderPayload({
      items: [
        { sku: 'ZZ-1', quantity: 1 },
        { sku: 'AA-1', quantity: 2 },
        { sku: 'ZZ-1', quantity: 3 },
      ],
      idempotencyKey: KEY,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.items).toEqual([
        { sku: 'AA-1', quantity: 2 },
        { sku: 'ZZ-1', quantity: 4 },
      ]);
    }
  });

  it('rejects empty and malformed carts', () => {
    for (const body of [null, {}, { items: [] }, { items: 'nope' }, []]) {
      const result = validateOrderPayload(body);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects bad quantities', () => {
    for (const quantity of [0, -1, 1.5, 1000, '2', null]) {
      const result = validateOrderPayload({
        items: [{ sku: 'GB-12', quantity }],
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('GB-12');
    }
  });

  it('rejects duplicate SKUs aggregating past the quantity cap', () => {
    const result = validateOrderPayload({
      items: [
        { sku: 'GB-12', quantity: 600 },
        { sku: 'GB-12', quantity: 600 },
      ],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects missing SKUs and too many lines', () => {
    expect(
      validateOrderPayload({ items: [{ quantity: 1 }] }).ok
    ).toBe(false);
    const many = Array.from({ length: 101 }, (_, i) => ({
      sku: `SKU-${i}`,
      quantity: 1,
    }));
    expect(validateOrderPayload({ items: many }).ok).toBe(false);
  });

  it('rejects oversized checkout fields', () => {
    const result = validateOrderPayload({
      items: [{ sku: 'GB-12', quantity: 1 }],
      po_number: 'x'.repeat(101),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('PO number');
  });
});

describe('parseCreatedOrder', () => {
  it('normalizes the create_order RPC result', () => {
    expect(
      parseCreatedOrder({
        order_id: 'order-abc',
        order_number: 'GC-1001',
        total: '59.98',
        items: [
          {
            sku: 'GB-12',
            name: 'Golf Balls',
            quantity: 2,
            price_at_purchase: 29.99,
            line_total: 59.98,
          },
        ],
      })
    ).toEqual({
      orderId: 'order-abc',
      orderNumber: 'GC-1001',
      total: 59.98,
      replayed: false,
      items: [
        {
          sku: 'GB-12',
          name: 'Golf Balls',
          quantity: 2,
          price_at_purchase: 29.99,
          line_total: 59.98,
        },
      ],
    });
  });

  it('flags replayed orders', () => {
    const parsed = parseCreatedOrder({
      order_id: 'order-abc',
      order_number: 'GC-1001',
      total: 59.98,
      items: [],
      replayed: true,
    });
    expect(parsed?.replayed).toBe(true);
  });

  it('rejects missing or invalid idempotency keys', () => {
    for (const idempotencyKey of [undefined, null, '', 'not-a-uuid', 42]) {
      const result = validateOrderPayload({
        items: [{ sku: 'GB-12', quantity: 1 }],
        idempotencyKey,
      });
      expect(result.ok).toBe(false);
    }
  });

  it('returns null for unexpected shapes', () => {
    expect(parseCreatedOrder(null)).toBeNull();
    expect(parseCreatedOrder({})).toBeNull();
    expect(parseCreatedOrder([{ order_id: 'x' }])).toBeNull();
  });
});

describe('isOrderUserError', () => {
  it('recognizes create_order caller errors', () => {
    expect(
      isOrderUserError('Some items are not available to order: GB-12')
    ).toBe(true);
    expect(isOrderUserError('Cart is empty')).toBe(true);
    expect(isOrderUserError('relation "orders" does not exist')).toBe(false);
  });

  it('recognizes Step 4 approval-gate errors and maps them to 403', () => {
    const pending =
      'Account pending approval: ordering unlocks once your account is approved.';
    const disabled = 'Account disabled: ordering is unavailable.';
    expect(isOrderUserError(pending)).toBe(true);
    expect(isOrderUserError(disabled)).toBe(true);
    expect(orderErrorStatus(pending)).toBe(403);
    expect(orderErrorStatus(disabled)).toBe(403);
    expect(orderErrorStatus('Cart is empty')).toBe(400);
    const rateLimited =
      'Too many order requests. Please wait a few minutes and try again.';
    expect(isOrderUserError(rateLimited)).toBe(true);
    expect(orderErrorStatus(rateLimited)).toBe(429);
    expect(
      orderErrorStatus('Some items are not available to order: GB-12')
    ).toBe(400);
  });
});

describe('createRateLimiter', () => {
  it('limits after maxRequests within the window, per key', () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({
      maxRequests: 2,
      windowMs: 60_000,
      now: () => now,
    });
    expect(limiter.isRateLimited('user-1')).toBe(false);
    expect(limiter.isRateLimited('user-1')).toBe(false);
    expect(limiter.isRateLimited('user-1')).toBe(true);
    expect(limiter.isRateLimited('user-2')).toBe(false);

    now += 61_000;
    expect(limiter.isRateLimited('user-1')).toBe(false);
  });
});
