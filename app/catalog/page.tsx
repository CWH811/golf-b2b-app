"use client";

// Step 2 customer catalog: browse + search + category/supplier
// filters. Only customer-visible products with a sell price are
// shown — enforced by RLS in the database and re-checked here with
// isCustomerVisible() so a misconfigured row can never render.
//
// Estimate pricing: sell_price is the distributor list price and is
// shown as an estimate (lib/pricing); the final price is
// confirmed before fulfillment. No markups in GCore.
//
// Pagination: the visible catalog is ~3,090 products, far past
// PostgREST's 1000-row max-rows cap, so results page server-side
// (CATALOG_PAGE_SIZE per page, exact total count). Search and the
// category/supplier filters run in the same query, across the full
// visible set — never just the loaded page.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ShoppingCart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useCartStore } from "@/lib/store";
import { BottomNav } from "@/components/BottomNav";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  CATALOG_NOT_ARCHIVED_OR_FILTER,
  catalogFilterOptionsFromFallback,
  catalogSearchOrFilters,
  customerPrice,
  isCustomerVisible,
  parseCatalogFilterOptions,
  type CatalogProduct,
} from "@/lib/catalog";
import {
  CATALOG_PAGE_SIZE,
  catalogPageRange,
  catalogTotalPages,
  clampCatalogPage,
  fetchAllPages,
} from "@/lib/pagination";
import {
  ESTIMATE_PRICING_NOTE,
  ESTIMATED_PRICE_LABEL,
  formatMoney,
} from "@/lib/pricing";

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
  const [page, setPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  // Filter chips come from the catalog_filter_options RPC (distinct
  // category/supplier over the visible catalog), so they never
  // depend on loading every product. Until that migration is
  // applied the RPC errors and we fall back to a chunked,
  // column-only fetch that pages past the 1000-row cap — same
  // values, just more requests. Either way the chips cover the
  // full visible set, not the first 1000 rows.
  const [categories, setCategories] = useState<string[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function loadFilters() {
      const { data, error: rpcError } = await supabase.rpc(
        "catalog_filter_options"
      );
      const options = rpcError ? null : parseCatalogFilterOptions(data);
      if (options) {
        if (!cancelled) {
          setCategories(options.categories);
          setSuppliers(options.suppliers);
        }
        return;
      }
      const fallback = await fetchAllPages((from, to) =>
        supabase
          .from("products")
          .select("category, supplier")
          .eq("is_visible", true)
          .gt("sell_price", 0)
          // Null status is legacy-active; .neq would drop those
          // rows (see CATALOG_NOT_ARCHIVED_OR_FILTER).
          .or(CATALOG_NOT_ARCHIVED_OR_FILTER)
          .order("sku", { ascending: true })
          .range(from, to)
      );
      if (cancelled) return;
      const fallbackOptions = catalogFilterOptionsFromFallback(fallback);
      if (!fallbackOptions) {
        // Partial rows would yield silently incomplete chips.
        // Degrade to no chips — search/pagination still work.
        console.error(
          "Could not load catalog filter options:",
          fallback.error?.message
        );
        setCategories([]);
        setSuppliers([]);
        return;
      }
      setCategories(fallbackOptions.categories);
      setSuppliers(fallbackOptions.suppliers);
    }
    void loadFilters();
    return () => {
      cancelled = true;
    };
  }, []);

  // Server-side search/filter + pagination: one query carries the
  // filters, the exact total count, and the current page's range,
  // so counts and pages always describe the same filtered set.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      const { from, to } = catalogPageRange(page, CATALOG_PAGE_SIZE);
      let request = supabase
        .from("products")
        .select(
          "sku, name, description, category, supplier, sell_price, image_url, status, quantity_on_hand, is_visible",
          { count: "exact" }
        )
        .eq("is_visible", true)
        .gt("sell_price", 0)
        // Null status is legacy-active; .neq would drop those rows
        // from both the count and the page (see
        // CATALOG_NOT_ARCHIVED_OR_FILTER). This .or() is ANDed with
        // the per-term search .or() filters below.
        .or(CATALOG_NOT_ARCHIVED_OR_FILTER);
      if (category) request = request.eq("category", category);
      if (supplier) request = request.eq("supplier", supplier);
      // One .or() per term: PostgREST ANDs them, so every term must
      // match somewhere — the same semantics filterCatalogProducts
      // used client-side, now correct under pagination.
      for (const filter of catalogSearchOrFilters(query)) {
        request = request.or(filter);
      }
      const { data, count, error: queryError } = await request
        .order("name", { ascending: true })
        .order("sku", { ascending: true })
        .range(from, to);
      if (cancelled) return;
      if (queryError) {
        setError("Could not load the catalog. Please try again.");
        setProducts([]);
        setTotalCount(0);
      } else {
        const total = count ?? 0;
        const clamped = clampCatalogPage(page, total, CATALOG_PAGE_SIZE);
        if (clamped !== page) {
          // Filters narrowed past the current page; refetch on the
          // last real page instead of showing an empty one.
          setPage(clamped);
          return;
        }
        setTotalCount(total);
        setProducts(
          ((data ?? []) as CatalogProduct[]).filter(isCustomerVisible)
        );
        setError(null);
      }
      setLoading(false);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, category, supplier, page, retryCount]);

  const totalPages = catalogTotalPages(totalCount, CATALOG_PAGE_SIZE);
  const rangeStart = totalCount === 0 ? 0 : (page - 1) * CATALOG_PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalCount, page * CATALOG_PAGE_SIZE);
  const hasFilters = Boolean(query.trim() || category || supplier);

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
        <p className="mt-1 text-xs text-slate-500">{ESTIMATE_PRICING_NOTE}</p>

        <div className="relative mt-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search products or part numbers…"
            aria-label="Search catalog"
            className="w-full rounded-2xl border border-white/10 bg-black/60 py-3 pl-11 pr-4 text-white placeholder:text-slate-500 focus:border-[#39FF14]/50 focus:outline-none"
          />
        </div>

        {suppliers.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <FilterChip
              label="All suppliers"
              active={supplier === null}
              onClick={() => {
                setSupplier(null);
                setPage(1);
              }}
            />
            {suppliers.map((name) => (
              <FilterChip
                key={name}
                label={name}
                active={supplier === name}
                onClick={() => {
                  setSupplier(supplier === name ? null : name);
                  setPage(1);
                }}
              />
            ))}
          </div>
        )}

        {categories.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <FilterChip
              label="All categories"
              active={category === null}
              onClick={() => {
                setCategory(null);
                setPage(1);
              }}
            />
            {categories.map((name) => (
              <FilterChip
                key={name}
                label={name}
                active={category === name}
                onClick={() => {
                  setCategory(category === name ? null : name);
                  setPage(1);
                }}
              />
            ))}
          </div>
        )}

        {!loading && !error && totalCount > 0 && (
          <p className="mt-4 text-sm text-slate-400">
            Showing {rangeStart}–{rangeEnd} of {totalCount} products
          </p>
        )}
        <div className="mt-6 space-y-3">
          {loading ? (
            <p role="status" className="text-sm text-slate-400">Loading catalog…</p>
          ) : error ? (
            <div role="alert" className="rounded-2xl border border-red-500/30 bg-[#000000]/80 p-6 text-center">
              <p className="text-sm text-red-400">{error}</p>
              <Button
                onClick={() => setRetryCount((count) => count + 1)}
                className="mt-4 h-10 bg-white/10 px-4 font-bold uppercase text-slate-200 hover:bg-white/20"
              >
                Retry
              </Button>
            </div>
          ) : products.length === 0 ? (
            <Card className="border border-white/10 bg-[#000000]/80 backdrop-blur-xl">
              <CardContent className="p-6 text-center">
                <p className="text-sm text-slate-300">
                  {!hasFilters
                    ? "No products are available to order yet. Check back soon, or scan a part to identify it."
                    : "No products match your search. Try a different part number or category."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {hasFilters && (
                    <Button
                      onClick={() => {
                        setQuery("");
                        setCategory(null);
                        setSupplier(null);
                        setPage(1);
                      }}
                      className="h-10 bg-white/10 px-4 font-bold uppercase text-slate-200 hover:bg-white/20"
                    >
                      Clear search &amp; filters
                    </Button>
                  )}
                  <Button
                    onClick={() => router.push("/")}
                    className="h-10 bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]"
                  >
                    Scan a part instead
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            products.map((product) => {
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
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        {ESTIMATED_PRICE_LABEL}
                      </p>
                      <p className="text-lg font-bold text-[#39FF14]">
                        {price !== null ? formatMoney(price) : "—"}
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

        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between gap-3">
            <Button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={loading || page <= 1}
              className="h-10 bg-white/10 px-4 text-xs font-bold uppercase text-slate-200 hover:bg-white/20 disabled:opacity-50"
            >
              Previous
            </Button>
            <p className="text-sm text-slate-400">
              Page {page} of {totalPages}
            </p>
            <Button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={loading || page >= totalPages}
              className="h-10 bg-white/10 px-4 text-xs font-bold uppercase text-slate-200 hover:bg-white/20 disabled:opacity-50"
            >
              Next
            </Button>
          </div>
        )}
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
