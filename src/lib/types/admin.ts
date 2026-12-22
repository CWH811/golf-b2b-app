import type { FulfillmentRecord } from '@/lib/fulfillment';
import type { OrderStatus } from './orders';

export type AdminOrderItem = {
  sku: string;
  quantity: number;
  price_at_purchase: number;
};

export type AdminOrderSummary = {
  id: string;
  order_number?: string | null;
  user_id: string;
  user_email?: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at?: string;
  total?: number;
  po_number?: string | null;
  delivery_address?: string | null;
  notes?: string | null;
  order_items: AdminOrderItem[];
  fulfillment?: FulfillmentRecord;
  customer_name?: string | null;
  org_name?: string | null;
};

export type AdminOrderNotification = {
  id: string;
  /** Null for account notifications (signup/approval emails). */
  order_id: string | null;
  order_number?: string | null;
  user_id?: string | null;
  kind: string;
  recipient: string;
  subject: string;
  status: string;
  error?: string | null;
  created_at: string;
};

export type CatalogStatus = 'active' | 'archived';

export type AdminCatalogRecord = {
  sku: string;
  name: string;
  description?: string | null;
  category?: string | null;
  supplier?: string | null;
  base_price: number;
  list_price?: number | null;
  sell_price?: number | null;
  image_url?: string | null;
  quantity_on_hand?: number;
  status?: CatalogStatus;
  is_visible?: boolean;
};

export type AdminCatalogPatchPayload = {
  name?: string;
  base_price?: number;
  list_price?: number | null;
  sell_price?: number | null;
  supplier?: string | null;
  category?: string | null;
  is_visible?: boolean;
  quantity_on_hand?: number;
  status?: CatalogStatus;
};

export type AdminCatalogPayloadItem = {
  sku?: string;
  name?: string;
  supplier?: string;
  category?: string;
  description?: string;
  list_price?: number;
  sell_price?: number;
  base_price?: number;
  price?: number;
  image_url?: string;
  is_visible?: boolean;
  quantity_on_hand?: number;
};
