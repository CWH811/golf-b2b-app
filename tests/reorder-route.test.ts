import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
delete process.env.RESEND_API_KEY;
delete process.env.NOTIFY_FROM_EMAIL;

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import { POST } from '@/app/api/orders/[id]/reorder/route';

let userCounter = 0;
function signIn() {
  userCounter += 1;
  mockGetUser.mockResolvedValue({
    data: { user: { id: `reorder-user-${userCounter}`, email: 'customer@example.com' } },
    error: null,
  });
}

function mockSourceOrder(order: unknown) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: order, error: null });
  const eqUser = vi.fn().mockReturnValue({ maybeSingle });
  const eqId = vi.fn().mockReturnValue({ eq: eqUser });
  const select = vi.fn().mockReturnValue({ eq: eqId });
  mockFrom.mockReturnValue({ select });
  return { select, eqId, eqUser };
}

const KEY = '123e4567-e89b-12d3-a456-426614174000';

function reorderRequest(body: unknown = { idempotencyKey: KEY }) {
  return new Request('http://localhost/api/orders/order-old/reorder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const PARAMS = { params: Promise.resolve({ id: 'order-old' }) };

describe('POST /api/orders/[id]/reorder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'x' } });
    const response = await POST(reorderRequest(), PARAMS);
    expect(response.status).toBe(401);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 404 when the source order is not the caller\'s', async () => {
    signIn();
    mockSourceOrder(null);
    const response = await POST(reorderRequest(), PARAMS);
    const body = await response.json();
    expect(response.status).toBe(404);
    expect(body.error).toBe('Order not found');
  });

  it('returns 400 when the source order has no items', async () => {
    signIn();
    mockSourceOrder({ id: 'order-old', order_number: 'GC-1000', order_items: [] });
    const response = await POST(reorderRequest(), PARAMS);
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('rejects hidden/unpriced lines, listing them, and creates no order', async () => {
    signIn();
    mockSourceOrder({
      id: 'order-old',
      order_number: 'GC-1000',
      order_items: [
        { sku: 'GB-12', quantity: 1 },
        { sku: 'HIDDEN-1', quantity: 2 },
      ],
    });
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'Some items are not available to order: HIDDEN-1' },
    });

    const response = await POST(reorderRequest(), PARAMS);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('HIDDEN-1');
    expect(body.success).toBeUndefined();
    // No notification is queued for a rejected reorder.
    expect(
      mockRpc.mock.calls.some(([name]) => name === 'queue_order_notification')
    ).toBe(false);
  });

  it('re-prices through create_order and returns the new order number/total', async () => {
    signIn();
    mockSourceOrder({
      id: 'order-old',
      order_number: 'GC-1000',
      order_items: [{ sku: 'GB-12', quantity: 2 }],
    });
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') {
        return {
          data: {
            order_id: 'order-new',
            order_number: 'GC-1002',
            total: 69.98,
            items: [
              {
                sku: 'GB-12',
                name: 'Golf Balls',
                quantity: 2,
                price_at_purchase: 34.99,
                line_total: 69.98,
              },
            ],
          },
          error: null,
        };
      }
      if (name === 'queue_order_notification') {
        return { data: 'notification-1', error: null };
      }
      return { data: null, error: null };
    });

    const response = await POST(reorderRequest(), PARAMS);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.orderNumber).toBe('GC-1002');
    expect(body.total).toBe(69.98);
    // Source lines go to the RPC as SKU/quantity only — the old
    // price_at_purchase is never copied, so no $0 reorder.
    expect(mockRpc).toHaveBeenCalledWith('create_order', {
      p_items: [{ sku: 'GB-12', quantity: 2 }],
      p_po_number: null,
      p_delivery_address: null,
      p_notes: null,
      p_client_request_id: KEY,
    });
  });

  it('returns the original order on replay without duplicate notifications', async () => {
    signIn();
    mockSourceOrder({
      id: 'order-old',
      order_number: 'GC-1000',
      order_items: [{ sku: 'GB-12', quantity: 2 }],
    });
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') {
        return {
          data: {
            order_id: 'order-new',
            order_number: 'GC-1002',
            total: 69.98,
            items: [],
            replayed: true,
          },
          error: null,
        };
      }
      return { data: 'notification-1', error: null };
    });

    const response = await POST(reorderRequest(), PARAMS);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.orderNumber).toBe('GC-1002');
    expect(body.replayed).toBe(true);
    expect(
      mockRpc.mock.calls.some(([name]) => name === 'queue_order_notification')
    ).toBe(false);
  });

  it('rejects a missing idempotency key', async () => {
    signIn();
    mockSourceOrder({
      id: 'order-old',
      order_number: 'GC-1000',
      order_items: [{ sku: 'GB-12', quantity: 2 }],
    });
    const response = await POST(reorderRequest({}), PARAMS);
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalledWith('create_order', expect.anything());
  });
});
