import { describe, it, expect, vi, beforeEach } from 'vitest';

// Set required env vars before importing the route
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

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
const mockRpc = vi.fn().mockResolvedValue({ error: null });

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

function createOrderRequest(items: unknown) {
  return new Request('http://localhost/api/order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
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

    const request = createOrderRequest([
      { sku: 'GB-12', quantity: 1, price: 29.99 },
    ]);
    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe('Unauthorized. Please log in.');
  });

  it('returns 401 when getUser returns an error', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Session expired' },
    });

    const response = await POST(createOrderRequest([]));

    expect(response.status).toBe(401);
  });

  it('returns 400 when the cart is empty', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });

    const response = await POST(createOrderRequest([]));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('Cart is empty');
  });

  it('returns 400 when items is undefined', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });

    const request = new Request('http://localhost/api/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('Cart is empty');
  });

  it('creates an order with items for an authenticated user', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123', email: 'customer@example.com' } },
      error: null,
    });

    // Mock the orders table chain: from('orders').insert().select().single()
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'order-abc' },
      error: null,
    });
    const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
    const mockOrdersInsert = vi.fn().mockReturnValue({ select: mockSelect });

    // Mock the order_items table chain: from('order_items').insert()
    const mockOrderItemsInsert = vi.fn().mockResolvedValue({ error: null });

    // Mock products lookup for server-side repricing
    const mockProductsIn = vi.fn().mockResolvedValue({
      data: [
        { sku: 'GB-12', name: 'Golf Balls', sell_price: 29.99, is_visible: true, status: 'active' },
        { sku: 'GB-13', name: 'Tees', sell_price: 9.5, is_visible: true, status: 'active' },
      ],
      error: null,
    });
    const mockProductsSelect = vi.fn().mockReturnValue({ in: mockProductsIn });

    // from() returns different objects based on the table name
    mockFrom.mockImplementation((table: string) => {
      if (table === 'orders') {
        return { insert: mockOrdersInsert };
      }
      if (table === 'order_items') {
        return { insert: mockOrderItemsInsert };
      }
      if (table === 'products') {
        return { select: mockProductsSelect };
      }
      return {};
    });

    // Client claims a $0.01 price; server must reprice to $29.99.
    const request = createOrderRequest([
      { sku: 'GB-12', quantity: 2, price: 0.01 },
    ]);
    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('order-abc');

    // Verify the order was created with the correct user_id, email, and status
    // The route inserts an array of records
    expect(mockOrdersInsert).toHaveBeenCalledWith([
      {
        user_id: 'user-123',
        user_email: 'customer@example.com',
        status: 'pending',
      },
    ]);

    // Verify order items were inserted with the correct payload
    expect(mockOrderItemsInsert).toHaveBeenCalledWith([
      {
        order_id: 'order-abc',
        sku: 'GB-12',
        quantity: 2,
        price_at_purchase: 29.99,
      },
    ]);
  });

  it('decrements stock via RPC for each purchased item and still succeeds if the RPC errors', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });

    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'order-abc' },
      error: null,
    });
    const mockSelect = vi.fn().mockReturnValue({ single: mockSingle });
    const mockOrdersInsert = vi.fn().mockReturnValue({ select: mockSelect });
    const mockOrderItemsInsert = vi.fn().mockResolvedValue({ error: null });

    // Mock products lookup for server-side repricing
    const mockProductsIn = vi.fn().mockResolvedValue({
      data: [
        { sku: 'GB-12', name: 'Golf Balls', sell_price: 29.99, is_visible: true, status: 'active' },
        { sku: 'GB-13', name: 'Tees', sell_price: 9.5, is_visible: true, status: 'active' },
      ],
      error: null,
    });
    const mockProductsSelect = vi.fn().mockReturnValue({ in: mockProductsIn });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'orders') {
        return { insert: mockOrdersInsert };
      }
      if (table === 'order_items') {
        return { insert: mockOrderItemsInsert };
      }
      if (table === 'products') {
        return { select: mockProductsSelect };
      }
      return {};
    });

    // Simulate the RPC failing — order submission must still succeed.
    mockRpc.mockResolvedValue({ error: { message: 'stock RPC failed' } });

    const request = createOrderRequest([
      { sku: 'GB-12', quantity: 3, price: 29.99 },
      { sku: 'GB-13', quantity: 1, price: 9.5 },
    ]);
    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith('decrement_product_stock', { p_sku: 'GB-12', p_qty: 3 });
    expect(mockRpc).toHaveBeenCalledWith('decrement_product_stock', { p_sku: 'GB-13', p_qty: 1 });
  });
});
describe('POST /api/order availability', () => {
  it('rejects hidden or unknown SKUs', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123', email: 'customer@example.com' } },
      error: null,
    });
    const mockProductsIn = vi.fn().mockResolvedValue({
      data: [
        { sku: 'HIDDEN-1', name: 'Hidden', sell_price: null, is_visible: false, status: 'active' },
      ],
      error: null,
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'products') {
        return { select: vi.fn().mockReturnValue({ in: mockProductsIn }) };
      }
      return {};
    });
    const response = await POST(createOrderRequest([
      { sku: 'HIDDEN-1', quantity: 1, price: 0.01 },
    ]));
    const body = await response.json();
    expect(response.status).toBe(400);
    expect(body.error).toContain('HIDDEN-1');
  });
});
