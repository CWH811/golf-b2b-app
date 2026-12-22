import { describe, it, expect, vi, beforeEach } from 'vitest';

// Set required env vars before importing the route. No email
// provider env: notifications must degrade to logged failures.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
delete process.env.RESEND_API_KEY;
delete process.env.NOTIFY_FROM_EMAIL;
delete process.env.ORDER_NOTIFY_EMAIL;

// Mock next/headers cookies
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

// Mock Supabase SSR
const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

// Import the route after mocks are set up
import { POST } from '@/app/api/order/route';

let userCounter = 0;
function signIn(email: string | null = 'customer@example.com') {
  userCounter += 1;
  mockGetUser.mockResolvedValue({
    data: { user: { id: `user-${userCounter}`, email } },
    error: null,
  });
}

const KEY = '123e4567-e89b-12d3-a456-426614174000';

function createOrderRequest(body: unknown) {
  const withKey =
    body && typeof body === 'object' && !('idempotencyKey' in body)
      ? { ...(body as Record<string, unknown>), idempotencyKey: KEY }
      : body;
  return new Request('http://localhost/api/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(withKey),
  });
}

const CREATED_ORDER = {
  order_id: 'order-abc',
  order_number: 'GC-1001',
  total: 59.98,
  items: [
    {
      sku: 'GB-12',
      name: 'Golf Balls',
      quantity: 2,
      price_at_purchase: 29.99,
      line_total: 59.98,
    },
  ],
};

function mockRpcSuccess() {
  mockRpc.mockImplementation(async (name: string) => {
    if (name === 'create_order') return { data: CREATED_ORDER, error: null };
    if (name === 'queue_order_notification') {
      return { data: 'notification-1', error: null };
    }
    return { data: null, error: null };
  });
}

describe('POST /api/order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when the user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Auth error' },
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 1 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe('Unauthorized. Please log in.');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns 400 when the cart is empty', async () => {
    signIn();

    const response = await POST(createOrderRequest({ items: [] }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('Cart is empty');
  });

  it('returns 400 when items is undefined', async () => {
    signIn();

    const response = await POST(createOrderRequest({}));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('Cart is empty');
  });

  it('rejects invalid quantities before calling the RPC', async () => {
    signIn();

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 0 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('GB-12');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('creates the order via create_order RPC, ignoring client prices', async () => {
    signIn();
    mockRpcSuccess();

    // Client claims a $0.01 price; it must not reach the RPC.
    const response = await POST(
      createOrderRequest({
        items: [{ sku: 'GB-12', quantity: 2, price: 0.01 }],
        po_number: 'PO-42',
        delivery_address: '1 Fairway Dr',
        notes: 'Gate code 1234',
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('order-abc');
    expect(body.orderNumber).toBe('GC-1001');
    expect(body.total).toBe(59.98);
    expect(body.items).toHaveLength(1);

    expect(mockRpc).toHaveBeenCalledWith('create_order', {
      p_items: [{ sku: 'GB-12', quantity: 2 }],
      p_client_request_id: KEY,
      p_po_number: 'PO-42',
      p_delivery_address: '1 Fairway Dr',
      p_notes: 'Gate code 1234',
    });
    // No direct order-table access: orders only exist via the RPC.
    // (A profiles read for email personalization is allowed.)
    const tables = mockFrom.mock.calls.map(([table]) => table);
    expect(tables).not.toContain('orders');
    expect(tables).not.toContain('order_items');
  });

  it('logs both notifications and marks them provider_not_configured without failing the order', async () => {
    signIn();
    mockRpcSuccess();

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 2 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);

    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_order_notification'
    );
    expect(queueCalls).toHaveLength(2);
    expect(queueCalls[0][1]).toMatchObject({
      p_order_id: 'order-abc',
      p_kind: 'new_order_admin',
      p_recipient: 'arrowheadcolin@gmail.com',
    });
    expect(queueCalls[1][1]).toMatchObject({
      p_kind: 'order_confirmation',
      p_recipient: 'customer@example.com',
    });

    const markCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'mark_order_notification'
    );
    expect(markCalls).toHaveLength(2);
    for (const [, args] of markCalls) {
      expect(args).toMatchObject({
        p_status: 'failed',
        p_error: 'provider_not_configured',
      });
    }
  });

  it('still succeeds when notification logging fails', async () => {
    signIn();
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') return { data: CREATED_ORDER, error: null };
      return { data: null, error: { message: 'notification log unavailable' } };
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 1 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.orderNumber).toBe('GC-1001');
  });

  it('returns 400 listing unavailable SKUs from the RPC', async () => {
    signIn();
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') {
        return {
          data: null,
          error: {
            message: 'Some items are not available to order: HIDDEN-1, GONE-2',
          },
        };
      }
      return { data: null, error: null };
    });

    const response = await POST(
      createOrderRequest({
        items: [
          { sku: 'HIDDEN-1', quantity: 1 },
          { sku: 'GONE-2', quantity: 1 },
        ],
      })
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('HIDDEN-1');
    expect(body.error).toContain('GONE-2');
  });

  it('returns 403 when the account is pending approval (Step 4)', async () => {
    signIn();
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') {
        return {
          data: null,
          error: {
            message:
              'Account pending approval: ordering unlocks once your account is approved. You can browse the catalog meanwhile.',
          },
        };
      }
      return { data: null, error: null };
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 1 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('pending approval');
  });

  it('returns 403 when the account is disabled (Step 4)', async () => {
    signIn();
    mockRpc.mockResolvedValue({
      data: null,
      error: {
        message:
          'Account disabled: ordering is unavailable. Please contact GCore support.',
      },
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 1 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('disabled');
  });

  it('returns a generic 500 for unexpected RPC failures', async () => {
    signIn();
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'relation "orders" does not exist' },
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 1 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).not.toContain('relation');
  });

  it('returns the original order on replay without duplicate notifications', async () => {
    signIn();
    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'create_order') {
        return { data: { ...CREATED_ORDER, replayed: true }, error: null };
      }
      return { data: 'notification-1', error: null };
    });

    const response = await POST(
      createOrderRequest({ items: [{ sku: 'GB-12', quantity: 2 }] })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.orderNumber).toBe('GC-1001');
    expect(body.replayed).toBe(true);
    // No notification queueing on replay.
    expect(mockRpc).not.toHaveBeenCalledWith(
      'queue_order_notification',
      expect.anything()
    );
  });

  it('rejects a missing idempotency key', async () => {
    signIn();
    mockRpcSuccess();
    const response = await POST(
      createOrderRequest({
        items: [{ sku: 'GB-12', quantity: 1 }],
        idempotencyKey: null,
      })
    );
    expect(response.status).toBe(400);
    expect(mockRpc).not.toHaveBeenCalledWith('create_order', expect.anything());
  });
});
