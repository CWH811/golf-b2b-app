/**
 * @vitest-environment jsdom
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ESTIMATE_PRICING_NOTE,
  ESTIMATED_PRICE_LABEL,
  ESTIMATED_TOTAL_LABEL,
  FINAL_PRICE_NOTE,
  formatEstimatedPrice,
  formatEstimatedTotal,
} from '@/lib/pricing';
import {
  buildNewOrderNotifications,
  buildStatusNotification,
  type OrderNotificationContext,
} from '@/lib/notifications';
import CatalogPage from '@/app/catalog/page';
import CartPage from '@/app/cart/page';
import TermsPage from '@/app/terms/page';
import { LandingPage } from '@/app/LandingPage';
import { OrderHistoryClient } from '@/app/history/OrderHistoryClient';
import ScannerPage from '@/app/ScannerHome';
import { useCartStore } from '@/lib/store';

// Estimate pricing contract (Colin, final): no markups, no reseller
// cost prices; customer prices are distributor list prices labeled
// as estimates, final price confirmed before fulfillment. These
// tests pin the wording on every customer surface that shows a
// price, plus the catalog's server-side pagination query shape.

const mocks = vi.hoisted(() => ({
  rangeCalls: [] as [number, number][],
  selectCalls: [] as unknown[][],
  eqCalls: [] as [string, unknown][],
  orCalls: [] as string[],
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/catalog',
  useParams: () => ({ sku: 'GB-12' }),
}));

vi.mock('@/lib/supabase', () => {
  const product = {
    sku: 'GB-12',
    name: 'Golf Balls',
    description: null,
    category: 'Flags',
    supplier: 'Standard Golf',
    sell_price: 29.99,
    image_url: null,
    status: 'active',
    quantity_on_hand: 5,
    is_visible: true,
  };
  const builder: Record<string, unknown> = {};
  builder.select = (...args: unknown[]) => {
    mocks.selectCalls.push(args);
    return builder;
  };
  builder.eq = (column: string, value: unknown) => {
    mocks.eqCalls.push([column, value]);
    return builder;
  };
  builder.gt = () => builder;
  builder.neq = () => builder;
  builder.or = (filter: string) => {
    mocks.orCalls.push(filter);
    return builder;
  };
  builder.order = () => builder;
  builder.range = (from: number, to: number) => {
    mocks.rangeCalls.push([from, to]);
    return Promise.resolve({ data: [product], count: 3090, error: null });
  };
  builder.maybeSingle = () =>
    Promise.resolve({
      data: {
        user_id: 'user-1',
        email: 'customer@example.com',
        full_name: 'Test Customer',
        phone: '5555555555',
        company_name: 'Pine Valley',
        organization_id: null,
        approval_status: 'approved',
        created_at: '2026-12-13T00:00:00Z',
        updated_at: '2026-12-13T00:00:00Z',
      },
      error: null,
    });
  return {
    supabase: {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: { id: 'user-1', email: 'customer@example.com' } },
          error: null,
        })),
      },
      rpc: vi.fn(async (name: string) =>
        name === 'catalog_filter_options'
          ? {
              data: { categories: ['Flags'], suppliers: ['Standard Golf'] },
              error: null,
            }
          : { data: false, error: null }
      ),
      from: vi.fn(() => builder),
    },
  };
});

const CONTEXT: OrderNotificationContext = {
  orderId: 'order-abc',
  orderNumber: 'GC-1001',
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
  customerEmail: 'customer@example.com',
};

describe('estimate pricing wording', () => {
  it('uses the exact final-price note everywhere', () => {
    expect(FINAL_PRICE_NOTE).toBe(
      'Final price confirmed before fulfillment.'
    );
    expect(ESTIMATE_PRICING_NOTE).toContain('distributor list prices');
    expect(ESTIMATE_PRICING_NOTE).toContain('estimates');
    expect(ESTIMATE_PRICING_NOTE).toContain(FINAL_PRICE_NOTE);
    expect(ESTIMATED_PRICE_LABEL).toBe('Estimated price');
    expect(ESTIMATED_TOTAL_LABEL).toBe('Estimated total');
    expect(formatEstimatedPrice(29.99)).toBe('Est. $29.99');
    expect(formatEstimatedTotal(59.98)).toBe('Estimated total: $59.98');
  });

  it('labels admin alert and customer confirmation emails as estimates', () => {
    const [admin, customer] = buildNewOrderNotifications(CONTEXT, {});
    for (const email of [admin, customer]) {
      expect(email.text).toContain('Estimated total: $59.98');
      expect(email.text).toContain(ESTIMATE_PRICING_NOTE);
      expect(email.text).toContain('@ Est. $29.99 = Est. $59.98');
      expect(email.text).not.toContain('\nTotal: $');
    }
    expect(admin.subject).toContain('est. $59.98');
    expect(customer.subject).toContain('est. $59.98');
  });

  it('demotes the estimate once confirmed/shipped (no contradicting note)', () => {
    // Post-confirmation the final/invoice amounts are the truth;
    // the estimate is relabeled "Original estimate" and the
    // final-price-confirmed-before-fulfillment note is dropped.
    const status = buildStatusNotification({ ...CONTEXT, status: 'shipped' });
    expect(status!.text).toContain('Original estimate: $59.98');
    expect(status!.text).not.toContain('Estimated total: $59.98');
    expect(status!.text).not.toContain(ESTIMATE_PRICING_NOTE);
    expect(status!.text).toContain('@ Est. $29.99 = Est. $59.98');
    expect(status!.text).not.toContain('\nTotal: $');
  });

  it('terms carry the estimate/final-price clause, not firm pricing', () => {
    render(<TermsPage />);
    expect(screen.getByText(/distributor list prices/)).toBeTruthy();
    expect(screen.getByText(/shown as estimates, not final prices/)).toBeTruthy();
    expect(screen.getByText(new RegExp('Final price confirmed before fulfillment'))).toBeTruthy();
    expect(screen.queryByText(/prices we intend to charge/)).toBeNull();
  });

  it('landing page states estimate pricing', () => {
    render(<LandingPage />);
    expect(
      screen.getAllByText(/distributor list prices shown as estimates/)
        .length
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/Final price confirmed before fulfillment/)
        .length
    ).toBeGreaterThan(0);
  });
});

describe('estimate labels on customer screens', () => {
  beforeEach(() => {
    mocks.rangeCalls.length = 0;
    mocks.selectCalls.length = 0;
    mocks.eqCalls.length = 0;
    mocks.orCalls.length = 0;
    useCartStore.setState({ items: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useCartStore.setState({ items: [] });
  });

  it('catalog labels prices, shows the note, and pages server-side', async () => {
    render(<CatalogPage />);
    expect(await screen.findByText('Golf Balls')).toBeTruthy();
    expect(screen.getByText(ESTIMATED_PRICE_LABEL)).toBeTruthy();
    expect(screen.getByText('$29.99')).toBeTruthy();
    expect(screen.getByText(ESTIMATE_PRICING_NOTE)).toBeTruthy();
    // Exact-count select + first 48-row page, not a 0-9999 fetch.
    expect(
      mocks.selectCalls.some(
        (args) =>
          typeof args[1] === 'object' &&
          (args[1] as { count?: string }).count === 'exact'
      )
    ).toBe(true);
    expect(mocks.rangeCalls).toContainEqual([0, 47]);
    expect(screen.getByText('Showing 1–48 of 3090 products')).toBeTruthy();
    expect(screen.getByText('Page 1 of 65')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(mocks.rangeCalls).toContainEqual([48, 95]));
    expect(await screen.findByText('Page 2 of 65')).toBeTruthy();
  });

  it('catalog category chip filters server-side and resets to page 1', async () => {
    render(<CatalogPage />);
    const chip = await screen.findByRole('button', { name: 'Flags' });
    fireEvent.click(chip);
    await waitFor(() =>
      expect(mocks.eqCalls).toContainEqual(['category', 'Flags'])
    );
    // The filtered fetch still asks for page 1's range with a count.
    expect(mocks.rangeCalls[mocks.rangeCalls.length - 1]).toEqual([0, 47]);
  });

  it('cart labels line prices and the estimated subtotal', () => {
    useCartStore.setState({
      items: [{ sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 2 }],
    });
    render(<CartPage />);
    expect(screen.getByText('Est. $29.99 each')).toBeTruthy();
    expect(screen.getByText('Estimated subtotal')).toBeTruthy();
    expect(screen.getByText('$59.98')).toBeTruthy();
    expect(screen.getByText(ESTIMATE_PRICING_NOTE)).toBeTruthy();
    expect(screen.queryByText(/Final pricing is confirmed from the catalog/)).toBeNull();
  });

  it('order history labels totals as estimated', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          orders: [
            {
              id: 'order-1',
              order_number: 'GC-1001',
              status: 'pending',
              created_at: '2026-12-13T00:00:00Z',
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
            },
          ],
        }),
      }))
    );
    render(<OrderHistoryClient />);
    expect(await screen.findByText('GC-1001')).toBeTruthy();
    expect(screen.getByText(ESTIMATED_TOTAL_LABEL)).toBeTruthy();
    expect(screen.getByText('$59.98')).toBeTruthy();
    expect(screen.getByText(ESTIMATE_PRICING_NOTE)).toBeTruthy();
  });

  it('scanner result labels the matched price as an estimate', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          match_found: true,
          matched_sku: 'GB-12',
          confidence: 97,
          reasoning: 'Matches the catalog photo.',
          product_details: { sku: 'GB-12', name: 'Golf Balls', base_price: 29.99 },
        }),
      }))
    );
    const { container } = render(<ScannerPage />);
    const input = container.querySelector('input[type="file"]');
    expect(input).toBeTruthy();
    fireEvent.change(input!, {
      target: {
        files: [new File(['x'], 'part.jpg', { type: 'image/jpeg' })],
      },
    });
    expect(await screen.findByText(ESTIMATED_PRICE_LABEL)).toBeTruthy();
    expect(screen.getByText('$29.99')).toBeTruthy();
    expect(screen.getByText(FINAL_PRICE_NOTE)).toBeTruthy();
  });
});
