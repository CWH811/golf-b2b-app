"use client";

// Multi-color ordering: one row per variant color with its own
// quantity; "Add selected to cart" adds every color with qty > 0
// in one action. Each variant keeps its own SKU/estimated price.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/pricing";
import type { VariantProduct } from "@/lib/variants";

export type VariantRow = VariantProduct & { option: string };

export function VariantPicker({
  variants,
  currentSku,
  onAdd,
}: {
  variants: VariantRow[];
  currentSku: string;
  onAdd: (items: { sku: string; name: string; price: number; quantity: number }[]) => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({
    [currentSku]: 1,
  });
  const [added, setAdded] = useState(false);
  const selected = variants.filter((v) => (quantities[v.sku] ?? 0) > 0);
  const totalQty = selected.reduce((sum, v) => sum + quantities[v.sku], 0);

  const handleAdd = () => {
    if (selected.length === 0) return;
    onAdd(
      selected.map((v) => ({
        sku: v.sku,
        name: v.name,
        price: v.price,
        quantity: quantities[v.sku],
      }))
    );
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
        Choose colors &amp; quantities
      </p>
      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {variants.map((v) => (
          <div
            key={v.sku}
            className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-3 py-2"
          >
            <span className="flex-1 text-left text-sm text-slate-200">
              {v.option}
              <span className="block text-[11px] text-slate-500">
                {v.sku} · est. {formatMoney(v.price)}
              </span>
            </span>
            <input
              type="number"
              min={0}
              max={999}
              aria-label={`Quantity for ${v.option}`}
              value={quantities[v.sku] ?? 0}
              onChange={(e) =>
                setQuantities((q) => ({
                  ...q,
                  [v.sku]: Math.max(
                    0,
                    Math.min(999, Math.floor(Number(e.target.value)) || 0)
                  ),
                }))
              }
              className="w-16 rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-white focus:border-[#39FF14]/50 focus:outline-none"
            />
          </div>
        ))}
      </div>
      <Button
        onClick={handleAdd}
        disabled={selected.length === 0}
        className="h-11 w-full bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]"
      >
        {added
          ? "Added ✓"
          : `Add ${totalQty} item${totalQty === 1 ? "" : "s"} to cart`}
      </Button>
    </div>
  );
}
