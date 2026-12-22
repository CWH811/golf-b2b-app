/**
 * @vitest-environment jsdom
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { AdminOrdersTable } from '@/app/admin/AdminOrdersTable';
import { OrderHistoryClient } from '@/app/history/OrderHistoryClient';
import { EMPTY_FULFILLMENT } from '@/lib/fulfillment';
import type { AdminOrderSummary } from '@/src/lib/types/admin';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/history',
  useParams: () => ({}),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

function adminOrder(
  patch: Partial<AdminOrderSummary> = {}
): AdminOrderSummary {
  return {
    id: 'order-1',
    order_number: 'GC-1001',
    user_id: 'user-1',
    user_email: 'customer@example.com',
    status: 'pending',
    created_at: '2026-12-22T00:00:00Z',
    total: 59.98,
    order_items: [{ sku: 'GB-12', quantity: 2, price_at_purchase: 29.99 }],
    fulfillment: { ...EMPTY_FULFILLMENT },
    ...patch,
  };
}

describe('admin orders table fulfillment actions', () => {
  it('pre-migration: legacy statuses only, no field inputs, status-only save', async () => {
    const fetchMock = vi.fn<
      (url: string, init?: { body: string }) => Promise<{
        ok: boolean;
        json: () => Promise<{ emailStatus: string }>;
      }>
    >(async () => ({
      ok: true,
      json: async () => ({ emailStatus: 'sent' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <AdminOrdersTable
        orders={[adminOrder()]}
        loading={false}
        onRefresh={async () => {}}
        searchQuery=""
        fulfillmentSchemaReady={false}
      />
    );
    expect(
      screen.getByText(/not set up in the database yet/)
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    const select = screen.getByLabelText(/Status for order/) as HTMLSelectElement;
    const options = [...select.options].map((o) => o.value);
    expect(options).toEqual(['pending', 'fulfilled', 'shipped', 'cancelled']);
    expect(screen.queryByLabelText(/Final total/)).toBeNull();
    expect(screen.queryByLabelText(/Tracking number/)).toBeNull();

    fireEvent.change(select, { target: { value: 'shipped' } });
    fireEvent.click(
      screen.getByRole('button', { name: /Save & email: Shipped/ })
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(
      fetchMock.mock.calls[0][1]!.body
    );
    expect(body).toEqual({ status: 'shipped' });
  });

  it('same-status save offers explicit Save & email customer (resend_email)', async () => {
    const fetchMock = vi.fn<
      (url: string, init?: { body: string }) => Promise<{
        ok: boolean;
        json: () => Promise<{ emailStatus: string }>;
      }>
    >(async () => ({
      ok: true,
      json: async () => ({ emailStatus: 'sent' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <AdminOrdersTable
        orders={[
          adminOrder({
            status: 'shipped',
            fulfillment: {
              ...EMPTY_FULFILLMENT,
              finalTotal: 55.5,
              carrier: 'UPS',
              trackingNumber: '1Z999',
            },
          }),
        ]}
        loading={false}
        onRefresh={async () => {}}
        searchQuery=""
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    // Plain Save sends no resend flag (repeat saves never email).
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    let body = JSON.parse(
      fetchMock.mock.calls[0][1]!.body
    );
    expect(body.resend_email).toBeUndefined();

    // The explicit action does.
    fireEvent.click(
      screen.getByRole('button', { name: 'Save & email customer' })
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    body = JSON.parse(fetchMock.mock.calls[1][1]!.body);
    expect(body).toMatchObject({ status: 'shipped', resend_email: true });
  });

  it('no resend action while still Received', () => {
    render(
      <AdminOrdersTable
        orders={[adminOrder()]}
        loading={false}
        onRefresh={async () => {}}
        searchQuery=""
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(
      screen.queryByRole('button', { name: 'Save & email customer' })
    ).toBeNull();
  });
});

describe('order history fulfillment display', () => {
  function stubOrders(orders: unknown[]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ orders }),
      }))
    );
  }

  const baseOrder = {
    id: 'order-1',
    order_number: 'GC-1001',
    created_at: '2026-12-22T00:00:00Z',
    item_count: 2,
    total: 59.98,
    po_number: null,
    delivery_address: null,
    notes: null,
    items: [
      {
        id: 'item-1',
        sku: 'GB-12',
        name: 'Golf Balls',
        quantity: 2,
        price_at_purchase: 29.99,
      },
    ],
  };

  it('confirmed: final total once as headline, estimate demoted, future fields hidden', async () => {
    stubOrders([
      {
        ...baseOrder,
        status: 'confirmed',
        fulfillment: {
          ...EMPTY_FULFILLMENT,
          finalTotal: 55.5,
          // Entered early for future stages — must not show yet.
          carrier: 'UPS',
          trackingNumber: '1ZEARLY',
          invoiceNumber: 'INV-EARLY',
          invoiceAmount: 55.5,
        },
      },
    ]);
    render(<OrderHistoryClient />);
    expect(await screen.findByText('GC-1001')).toBeTruthy();
    expect(screen.getByText('Final total')).toBeTruthy();
    expect(screen.getAllByText('$55.50')).toHaveLength(1);
    expect(screen.getByText('Original estimate: $59.98')).toBeTruthy();
    expect(screen.queryByText('Estimated total')).toBeNull();

    fireEvent.click(screen.getByText('GC-1001'));
    // Still exactly one final total after expanding, and no
    // tracking/invoice before their stages.
    expect(screen.getAllByText('$55.50')).toHaveLength(1);
    expect(screen.queryByText(/1ZEARLY/)).toBeNull();
    expect(screen.queryByText(/INV-EARLY/)).toBeNull();
  });

  it('invoiced: tracking and invoice show at their stages', async () => {
    stubOrders([
      {
        ...baseOrder,
        status: 'invoiced',
        fulfillment: {
          ...EMPTY_FULFILLMENT,
          finalTotal: 55.5,
          carrier: 'UPS',
          trackingNumber: '1Z999',
          invoiceNumber: 'INV-1',
          invoiceAmount: 55.5,
          invoiceTerms: 'Net 30',
        },
      },
    ]);
    render(<OrderHistoryClient />);
    expect(await screen.findByText('GC-1001')).toBeTruthy();
    fireEvent.click(screen.getByText('GC-1001'));
    expect(await screen.findByText('1Z999')).toBeTruthy();
    expect(screen.getByText(/INV-1/)).toBeTruthy();
    expect(screen.getByText('Original estimate: $59.98')).toBeTruthy();
    expect(screen.queryByText('Estimated total')).toBeNull();
  });

  it('pending: estimated total headline, early final total hidden', async () => {
    stubOrders([
      {
        ...baseOrder,
        status: 'pending',
        fulfillment: { ...EMPTY_FULFILLMENT, finalTotal: 55.5 },
      },
    ]);
    render(<OrderHistoryClient />);
    expect(await screen.findByText('GC-1001')).toBeTruthy();
    expect(screen.getByText('Estimated total')).toBeTruthy();
    expect(screen.queryByText('Final total')).toBeNull();
    expect(screen.queryByText('$55.50')).toBeNull();
  });
});
