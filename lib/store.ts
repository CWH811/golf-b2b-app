import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface CartItem {
  sku: string;
  name: string;
  price: number;
  quantity: number;
}

interface CartStore {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (sku: string) => void;
  /** Set a line's quantity (clamped to 1–999; 0 or less removes it). */
  setQuantity: (sku: string, quantity: number) => void;
  clearCart: () => void;
  getTotal: () => number;
}

export const CART_STORAGE_KEY = 'gcore-cart';
export const MAX_CART_QUANTITY = 999;

function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) return 1;
  return Math.min(MAX_CART_QUANTITY, Math.max(1, Math.floor(quantity)));
}

/**
 * Validate whatever came back out of localStorage before trusting it
 * as a cart: storage can be stale, hand-edited, or from an older app
 * version. Invalid lines are dropped, duplicate SKUs are merged, and
 * quantities are clamped. Exported for tests.
 */
export function sanitizeCartItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];
  const bySku = new Map<string, CartItem>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const sku = typeof item.sku === 'string' ? item.sku.trim() : '';
    const name = typeof item.name === 'string' ? item.name : sku;
    const price = typeof item.price === 'number' ? item.price : Number(item.price);
    const quantity =
      typeof item.quantity === 'number' ? item.quantity : Number(item.quantity);
    if (!sku || !Number.isFinite(price) || price < 0 || !Number.isFinite(quantity) || quantity < 1) {
      continue;
    }
    const existing = bySku.get(sku);
    if (existing) {
      existing.quantity = clampQuantity(existing.quantity + Math.floor(quantity));
    } else {
      bySku.set(sku, { sku, name, price, quantity: clampQuantity(quantity) });
    }
  }
  return [...bySku.values()];
}

// Cart persists across refreshes (Step 3). skipHydration keeps the
// server-rendered HTML and first client render identical (empty
// cart); components/CartHydration rehydrates from localStorage right
// after mount.
export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: (newItem) =>
        set((state) => {
          const existingItem = state.items.find((item) => item.sku === newItem.sku);
          if (existingItem) {
            return {
              items: state.items.map((item) =>
                item.sku === newItem.sku
                  ? { ...item, quantity: clampQuantity(item.quantity + newItem.quantity) }
                  : item
              ),
            };
          }
          return {
            items: [
              ...state.items,
              { ...newItem, quantity: clampQuantity(newItem.quantity) },
            ],
          };
        }),

      removeItem: (sku) =>
        set((state) => ({
          items: state.items.filter((item) => item.sku !== sku),
        })),

      setQuantity: (sku, quantity) =>
        set((state) => {
          if (!Number.isFinite(quantity) || quantity < 1) {
            return { items: state.items.filter((item) => item.sku !== sku) };
          }
          return {
            items: state.items.map((item) =>
              item.sku === sku ? { ...item, quantity: clampQuantity(quantity) } : item
            ),
          };
        }),

      clearCart: () => set({ items: [] }),

      getTotal: () => {
        return get().items.reduce(
          (total, item) => total + item.price * item.quantity,
          0
        );
      },
    }),
    {
      name: CART_STORAGE_KEY,
      version: 1,
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window !== 'undefined'
          ? window.localStorage
          : {
              getItem: () => null,
              setItem: () => {},
              removeItem: () => {},
            }
      ),
      partialize: (state) => ({ items: state.items }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        items: sanitizeCartItems(
          (persistedState as { items?: unknown } | null | undefined)?.items
        ),
      }),
    }
  )
);
