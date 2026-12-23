// Client fetch of variant siblings: query by base-name prefix,
// then apply the conservative grouping in lib/variants. RLS limits
// rows to customer-visible products for customer sessions.

import { supabase } from "@/lib/supabase";
import { customerPrice, isCustomerVisible, type CatalogProduct } from "@/lib/catalog";
import { parseVariant, variantFamily, type VariantProduct } from "@/lib/variants";
import type { VariantRow } from "@/components/VariantPicker";

export async function fetchVariantFamily(
  current: VariantProduct
): Promise<VariantRow[]> {
  const parsed = parseVariant(current.name);
  if (!parsed) return [];
  // PostgREST reserves ,()" and ilike reserves %_\ plus *; turn
  // reserved chars into wildcards, then exact-filter client-side.
  const pattern = `${parsed.base.replace(/[%_,()\\*"]/g, "%")} - %`;
  const { data, error } = await supabase
    .from("products")
    .select(
      "sku, name, description, category, supplier, sell_price, image_url, status, quantity_on_hand, is_visible"
    )
    .ilike("name", pattern)
    .order("sku", { ascending: true })
    .limit(100)
    .then((r) => r, () => ({ data: null, error: new Error("fetch failed") }));
  if (error || !data || data.length >= 100) return []; // fail closed
  const rows = ((data ?? []) as CatalogProduct[])
    .filter(isCustomerVisible)
    .map((r) => ({
      sku: r.sku,
      name: r.name,
      supplier: r.supplier,
      category: r.category,
      price: customerPrice(r) ?? 0,
      image_url: r.image_url,
    }))
    .filter((r) => r.price > 0);
  if (!rows.some((r) => r.sku === current.sku))
    rows.push({
      ...current,
      supplier: current.supplier ?? null,
      category: current.category ?? null,
      image_url: current.image_url ?? null,
    });
  return variantFamily(rows, {
    ...current,
    supplier: current.supplier ?? null,
    category: current.category ?? null,
    image_url: current.image_url ?? null,
  });
}
