"use client";

// Step 2 customer catalog: browse + search + category/supplier
// filters. Only customer-visible products with a sell price are
// shown — enforced by RLS in the database and re-checked here with
// isCustomerVisible() so a misconfigured row can never render.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ShoppingCart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useCartStore } from "@/lib/store";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  catalogCategories,
  catalogSuppliers,
  customerPrice,
  filterCatalogProducts,
  isCustomerVisible,
  type CatalogProduct,
} from "@/lib/catalog";

const concreteStyle = {
  backgroundColor: "#161719",
  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
};

export default function CatalogPage() {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<string | null>(null);
  const [addedSku, setAddedSku] = useState<string | null>(null);

  // Filter values for the chips, from a lightweight column-only
  // fetch (visible products only, enforced by RLS + filters).
  const [filterSource, setFilterSource] = useState<CatalogProduct[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function loadFilters() {
      const { data } = await supabase
        .from("products")
        .select("sku, name, category, supplier, sell_price, is_visible, status")
        .eq("is_visible", true)
        .gt("sell_price", 0)
        .neq("status", "archived")
        .range(0, 9999);
      if (!cancelled) {
        setFilterSource(((data ?? []) as CatalogProduct[]).filter(isCustomerVisible));
      }
    }
    void loadFilters();
    return () => {
      cancelled = true;
    };
  }, []);

  // Server-side search/filter so the full catalog stays searchable
  // past PostgREST's default 1000-row cap; results capped at 500
  // with a refine-your-search note when truncated.
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      let request = supabase
        .from("products")
        .select(
          "sku, name, description, category, supplier, sell_price, image_url, status, quantity_on_hand, is_visible"
        )
        .eq("is_visible", true)
        .gt("sell_price", 0)
        .neq("status", "archived");
      if (category) request = request.eq("category", category);
      if (supplier) request = request.eq("supplier", supplier);
      const term = query.trim().replace(/[%_,()]/g, " ");
      if (term) {
        request = request.or(
          `name.ilike.%${term}%,sku.ilike.%${term}%,description.ilike.%${term}%`
        );
      }
      const { data, error: queryError } = await request
        .order("name", { ascending: true })
        .limit(501);
      if (cancelled) return;
      if (queryError) {
        setError("Could not load the catalog. Please try again.");
        setProducts([]);
      } else {
        const rows = ((data ?? []) as CatalogProduct[]).filter(isCustomerVisible);
        setTruncated(rows.length > 500);
        setProducts(rows.slice(0, 500));
        setError(null);
      }
      setLoading(false);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, category, supplier]);

  const categories = useMemo(() => catalogCategories(filterSource), [filterSource]);
  const suppliers = useMemo(() => catalogSuppliers(filterSource), [filterSource]);
  // Server already filtered; local filter is a belt-and-suspenders
  // re-check (multi-term queries narrow further client-side).
  const visible = useMemo(
    () => filterCatalogProducts(products, { query, category, supplier }),
    [products, query, category, supplier]
  );

  const handleAdd = (product: CatalogProduct) => {
    const price = customerPrice(product);
    if (price === null) return;
    addItem({ sku: product.sku, name: product.name, price, quantity: 1 });
    setAddedSku(product.sku);
    setTimeout(() => setAddedSku((current) => (current === product.sku ? null : current)), 1500);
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
        <h1 className="mt-2 text-2xl font-black uppercase tracking-[0.2em] text-[#dbe8f4]">
          Catalog
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Browse course supplies from Standard Golf and Par Aide, or search by name or part number.
        </p>

        <div className="relative mt-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products or part numbers…"
            aria-label="Search catalog"
            className="w-full rounded-2xl border border-white/10 bg-black/60 py-3 pl-11 pr-4 text-white placeholder:text-slate-500 focus:border-[#39FF14]/50 focus:outline-none"
          />
        </div>

        {suppliers.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <FilterChip label="All suppliers" active={supplier === null} onClick={() => setSupplier(null)} />
            {suppliers.map((name) => (
              <FilterChip
                key={name}
                label={name}
                active={supplier === name}
                onClick={() => setSupplier(supplier === name ? null : name)}
              />
            ))}
          </div>
        )}

        {categories.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <FilterChip label="All categories" active={category === null} onClick={() => setCategory(null)} />
            {categories.map((name) => (
              <FilterChip
                key={name}
                label={name}
                active={category === name}
                onClick={() => setCategory(category === name ? null : name)}
              />
            ))}
          </div>
        )}

        {truncated && (
          <p className="mt-4 text-sm text-amber-300">
            Showing the first 500 matches — refine your search to narrow it down.
          </p>
        )}
        <div className="mt-6 space-y-3">
          {loading ? (
            <p className="text-sm text-slate-400">Loading catalog…</p>
          ) : error ? (
            <p className="text-sm text-red-400">{error}</p>
          ) : visible.length === 0 ? (
            <Card className="border border-white/10 bg-[#000000]/80 backdrop-blur-xl">
              <CardContent className="p-6 text-center">
                <p className="text-sm text-slate-300">
                  {filterSource.length === 0 && !query && !category && !supplier
                    ? "No products are available to order yet. Check back soon, or scan a part to identify it."
                    : "No products match your search. Try a different part number or category."}
                </p>
                <Button
                  onClick={() => router.push("/")}
                  className="mt-4 h-10 bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]"
                >
                  Scan a part instead
                </Button>
              </CardContent>
            </Card>
          ) : (
            visible.map((product) => {
              const price = customerPrice(product);
              return (
                <Card
                  key={product.sku}
                  className="border border-white/10 bg-[#000000]/80 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
                >
                  <CardContent className="flex items-center gap-4 p-4">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/catalog/${encodeURIComponent(product.sku)}`}
                        className="block truncate font-bold text-white hover:text-[#39FF14]"
                      >
                        {product.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {product.sku}
                        {product.supplier ? ` · ${product.supplier}` : ""}
                        {product.category ? ` · ${product.category}` : ""}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {(product.quantity_on_hand ?? 0) > 0 ? "In stock" : "Available to order"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-[#39FF14]">
                        {price !== null ? `$${price.toFixed(2)}` : "—"}
                      </p>
                      <Button
                        onClick={() => handleAdd(product)}
                        disabled={price === null}
                        className="mt-1 h-9 bg-[#007BFF] px-3 text-xs font-bold uppercase text-white hover:bg-[#0062cc]"
                      >
                        {addedSku === product.sku ? "Added ✓" : "Add to Cart"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      <BottomNav />
    </main>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors ${
        active
          ? "border-[#39FF14] bg-[#39FF14] text-black"
          : "border-white/10 bg-black/50 text-slate-400 hover:text-slate-200"
      }`}
    >
      {label}
    </button>
  );
}
