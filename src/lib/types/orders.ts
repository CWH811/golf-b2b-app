export type OrderStatus = 'pending' | 'fulfilled' | 'shipped' | 'cancelled';

export const VALID_ORDER_STATUSES: OrderStatus[] = ['pending', 'fulfilled', 'shipped', 'cancelled'];

export type OrderHistoryItem = {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  price_at_purchase: number;
};

export type OrderHistoryRecord = {
  id: string;
  order_number?: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at?: string;
  item_count: number;
  total: number;
  po_number?: string | null;
  delivery_address?: string | null;
  notes?: string | null;
  items: OrderHistoryItem[];
};

export type ReorderPayload = {
  items: { sku: string; quantity: number }[];
};