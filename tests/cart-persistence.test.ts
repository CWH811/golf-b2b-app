import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Cart persistence across refresh (Step 3): items written to
// localStorage by one store instance must rehydrate into a fresh
// instance (simulating a page reload), and corrupted storage must
// not produce a broken cart.

function fakeLocalStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
}

describe('cart persistence', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists items to localStorage and rehydrates them after a reload', async () => {
    const storage = fakeLocalStorage();
    vi.stubGlobal('window', { localStorage: storage });

    const first = await import('@/lib/store');
    first.useCartStore.getState().addItem({
      sku: 'GB-12',
      name: 'Golf Balls',
      price: 29.99,
      quantity: 2,
    });
    first.useCartStore.getState().setQuantity('GB-12', 3);

    const persisted = storage.dump()[first.CART_STORAGE_KEY];
    expect(persisted).toBeTruthy();
    expect(JSON.parse(persisted).state.items).toEqual([
      { sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 3 },
    ]);

    // Simulate a refresh: fresh module registry, same storage.
    vi.resetModules();
    const second = await import('@/lib/store');
    expect(second.useCartStore.getState().items).toEqual([]);
    await second.useCartStore.persist.rehydrate();
    expect(second.useCartStore.getState().items).toEqual([
      { sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 3 },
    ]);
    expect(second.useCartStore.getState().getTotal()).toBeCloseTo(89.97);
  });

  it('sanitizes corrupted persisted carts on rehydrate', async () => {
    const storage = fakeLocalStorage({
      'gcore-cart': JSON.stringify({
        state: {
          items: [
            { sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 2 },
            { sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 1 },
            { sku: '', name: 'No SKU', price: 5, quantity: 1 },
            { sku: 'BAD-1', name: 'Bad price', price: 'oops', quantity: 1 },
            { sku: 'BAD-2', name: 'Bad qty', price: 5, quantity: 0 },
            'garbage',
          ],
        },
        version: 1,
      }),
    });
    vi.stubGlobal('window', { localStorage: storage });

    const store = await import('@/lib/store');
    await store.useCartStore.persist.rehydrate();
    expect(store.useCartStore.getState().items).toEqual([
      { sku: 'GB-12', name: 'Golf Balls', price: 29.99, quantity: 3 },
    ]);
  });
});

describe('sanitizeCartItems', () => {
  it('drops non-arrays and clamps quantities', async () => {
    const { sanitizeCartItems } = await import('@/lib/store');
    expect(sanitizeCartItems(null)).toEqual([]);
    expect(sanitizeCartItems('nope')).toEqual([]);
    expect(
      sanitizeCartItems([
        { sku: 'A-1', name: 'A', price: 1, quantity: 5000 },
        { sku: 'B-1', price: 2, quantity: 1 },
      ])
    ).toEqual([
      { sku: 'A-1', name: 'A', price: 1, quantity: 999 },
      { sku: 'B-1', name: 'B-1', price: 2, quantity: 1 },
    ]);
  });
});
