"use client";

// Step 2 product detail. RLS returns the row only when the product
// is customer-visible (or the viewer is an admin); the
// isCustomerVisible() re-check keeps hidden products unrenderable
// even for admins following a customer link.

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ShoppingCart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useCartStore } from "@/lib/store";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { customerPrice, isCustomerVisible, type CatalogProduct } from "@/lib/catalog";
import { VariantPicker, type VariantRow } from "@/components/VariantPicker";
import { fetchVariantFamily } from "@/lib/variants-client";
import {
  ESTIMATE_PRICING_NOTE,
  ESTIMATED_PRICE_LABEL,
  formatMoney,
} from "@/lib/pricing";

const concreteStyle = {
  backgroundColor: "#161719",
  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
};

export default function CatalogProductPage() {
  const router = useRouter();
  const params = useParams<{ sku: string }>();
  const sku = params?.sku ?? ""; // useParams already decodes
  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [variantsSku, setVariantsSku] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data } = await supabase
        .from("products")
        .select(
          "sku, name, description, category, supplier, sell_price, image_url, status, quantity_on_hand, is_visible"
        )
        .eq("sku", sku)
        .maybeSingle();
      if (cancelled) return;
      const row = (data ?? null) as CatalogProduct | null;
      const visible = row && isCustomerVisible(row) ? row : null;
      setProduct(visible);
      setLoading(false);
      if (visible) {
        const rows = await fetchVariantFamily({
          sku: visible.sku, name: visible.name,
          price: customerPrice(visible) ?? 0,
          supplier: visible.supplier ?? null,
          category: visible.category ?? null,
          image_url: visible.image_url ?? null,
        });
        if (!cancelled) { setVariants(rows); setVariantsSku(visible.sku); }
      }
    }
    if (sku) void load();
    return () => {
      cancelled = true;
    };
  }, [sku]);

  const price = product ? customerPrice(product) : null;

  const handleAdd = () => {
    if (!product || price === null) return;
    addItem({ sku: product.sku, name: product.name, price, quantity });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <main className="min-h-[100dvh] p-4 pb-28 font-sans" style={concreteStyle}>
      <button
        onClick={() => router.push("/cart")}
        aria-label="Toggle cart"
        className="fixed top-4 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full border border-[#39FF14]/40 bg-black/70 shadow-[0_0_20px_rgba(57,255,20,0.18)] backdrop-blur-sm"
      >
        <ShoppingCart className="h-6 w-6 text-[#39FF14]" />
        {cartItems.length > 0 && (
          <span className="absolute top-1 right-1 h-3 w-3 rounded-full bg-[#39FF14] border border-black/40 shadow-[0_0_8px_rgba(57,255,20,0.9)]" />
        )}
      </button>

      <div className="mx-auto w-full max-w-[720px]">
        <button
          type="button"
          onClick={() => router.push("/catalog")}
          className="mt-2 flex items-center gap-1 text-sm font-bold uppercase tracking-wide text-slate-400 hover:text-[#39FF14]"
        >
          <ArrowLeft className="h-4 w-4" /> Catalog
        </button>

        {loading || (product && product.sku !== sku) ? (
          <p className="mt-8 text-sm text-slate-400">Loading product…</p>
        ) : !product ? (
          <Card className="mt-8 border border-white/10 bg-[#000000]/80 backdrop-blur-xl">
            <CardContent className="p-6 text-center">
              <p className="text-sm text-slate-300">
                This product isn&apos;t available to order right now.
              </p>
              <Button
                onClick={() => router.push("/catalog")}
                className="mt-4 h-10 bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]"
              >
                Browse the catalog
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="mt-6 border border-white/10 bg-[#000000]/80 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
            <CardHeader>
              <CardTitle className="text-xl font-extrabold uppercase tracking-widest text-white">
                {product.name}
              </CardTitle>
              <p className="text-sm text-slate-500">
                Part {product.sku}
                {product.supplier ? ` · ${product.supplier}` : ""}
                {product.category ? ` · ${product.category}` : ""}
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {product.image_url?.startsWith("https://") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.image_url} alt={product.name} referrerPolicy="no-referrer" className="mx-auto max-h-64 w-auto rounded-2xl object-contain" />
              ) : (
                <div className="flex h-28 w-full items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/40 text-xs font-bold uppercase tracking-widest text-slate-500">
                  No photo available
                </div>
              )}
              {product.description && (
                <p className="text-sm leading-relaxed text-slate-300">{product.description}</p>
              )}
              <p className="text-xs text-slate-500">
                {(product.quantity_on_hand ?? 0) > 0 ? "In stock" : "Available to order"}
              </p>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {ESTIMATED_PRICE_LABEL}
                </p>
                <p className="text-3xl font-bold text-[#39FF14]">
                  {price !== null ? formatMoney(price) : "—"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {ESTIMATE_PRICING_NOTE}
                </p>
              </div>
              {variantsSku !== product.sku ? (
                <p className="py-2 text-sm text-slate-400">Checking color options…</p>
              ) : variants.length >= 2 ? (
                <VariantPicker
                  key={product.sku}
                  variants={variants}
                  currentSku={product.sku}
                  onAdd={(items) => items.forEach(addItem)}
                />
              ) : (
              <div className="flex items-center gap-3">
                <label className="text-sm text-slate-400" htmlFor="quantity">
                  Qty
                </label>
                <input
                  id="quantity"
                  type="number"
                  min={1}
                  max={999}
                  value={quantity}
                  onChange={(event) =>
                    setQuantity(Math.max(1, Math.min(999, Math.floor(Number(event.target.value)) || 1)))
                  }
                  className="w-20 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white focus:border-[#39FF14]/50 focus:outline-none"
                />
                <Button
                  onClick={handleAdd}
                  disabled={price === null}
                  className="h-11 flex-1 bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]"
                >
                  {added ? "Added ✓" : "Add to Cart"}
                </Button>
              </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <BottomNav />
    </main>
  );
}
