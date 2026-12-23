"use client";

// Signed-in home (scanner). Step 5 moved this out of app/page.tsx
// unchanged in layout: / now renders the public landing page for
// signed-out visitors and this screen for signed-in users. Only
// the scan-result states were polished (review routing for
// low-confidence matches, friendly failure messages).

import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCartStore } from "@/lib/store";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BottomNav } from "@/components/BottomNav";
import { ShoppingCart } from "lucide-react";
import { useAccount } from "@/lib/use-account";
import { scanUiState } from "@/lib/scan";
import { VariantPicker, type VariantRow } from "@/components/VariantPicker";
import { fetchVariantFamily } from "@/lib/variants-client";
import {
  ESTIMATED_PRICE_LABEL,
  ESTIMATED_TOTAL_LABEL,
  FINAL_PRICE_NOTE,
  formatMoney,
} from "@/lib/pricing";

type ScanResult = {
  match_found: boolean;
  matched_sku: string | null;
  confidence: number;
  reasoning: string;
  product_details?: {
    sku: string;
    name: string;
    base_price: number;
    image_url?: string | null;
    supplier?: string | null;
    category?: string | null;
  };
  error?: string;
  needs_review?: boolean;
  timeout?: boolean;
  low_light?: boolean;
};

export default function ScannerPage() {
  const router = useRouter();
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const account = useAccount();
  const scanLocked = !account.loading && !account.gate.canScan;

  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);
  const getTotal = useCartStore((state) => state.getTotal);
  const clearCart = useCartStore((state) => state.clearCart);

  // Reusing your custom procedural concrete texture
  const emulatedConcreteStyle = {
    backgroundColor: "#161719",
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    setScanResult(null);
    setDismissedSku(null);
    setQuantity(1);
    setVariants([]);
    setVariantsSku(null);
    setImgError(false);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/scan", {
        method: "POST",
        body: formData,
      });

      const result = (await response.json().catch(() => null)) as ScanResult | null;
      if (!result) {
        setScanResult({
          match_found: false,
          matched_sku: null,
          confidence: 0,
          reasoning:
            "Something went wrong while scanning. Please try again, or search the catalog by name.",
          error: "scan_failed",
        });
      } else if (!response.ok && !result.reasoning) {
        // Auth/approval/rate-limit responses carry a friendly
        // server message in `error`; anything else gets ours.
        // Raw error text is never shown as-is.
        setScanResult({
          ...result,
          match_found: false,
          matched_sku: null,
          confidence: 0,
          reasoning:
            result.error ??
            "Something went wrong while scanning. Please try again.",
        });
      } else {
        setScanResult(result);
      }
    } catch {
      setScanResult({
        match_found: false,
        matched_sku: null,
        confidence: 0,
        reasoning:
          "We couldn't reach GCore — check your connection and try again, or search the catalog by name.",
        error: "network",
      });
    } finally {
      setIsScanning(false);
      event.target.value = "";
    }
  };

  const [quantity, setQuantity] = useState(1);
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [variantsSku, setVariantsSku] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [dismissedSku, setDismissedSku] = useState<string | null>(null);
  const confirmOpen = Boolean(
    scanResult?.match_found && scanResult.product_details &&
    dismissedSku !== scanResult.product_details.sku
  );
  const setConfirmOpen = (open: boolean) => {
    if (!open) setDismissedSku(scanResult?.product_details?.sku ?? null);
  };

  useEffect(() => {
    const pd = scanResult?.product_details;
    if (!pd || !scanResult?.match_found) return;
    let cancelled = false;
    void fetchVariantFamily({
      sku: pd.sku, name: pd.name, price: pd.base_price,
      supplier: pd.supplier ?? null, category: pd.category ?? null,
      image_url: pd.image_url ?? null,
    }).then((rows) => { if (!cancelled) { setVariants(rows); setVariantsSku(pd.sku); } });
    return () => { cancelled = true; };
  }, [scanResult]);

  useEffect(() => {
    if (!confirmOpen) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDismissedSku(scanResult?.product_details?.sku ?? null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen, scanResult]);

  const handleAddToCart = () => {
    if (scanResult?.product_details) {
      addItem({
        sku: scanResult.product_details.sku,
        name: scanResult.product_details.name,
        price: scanResult.product_details.base_price,
        quantity,
      });
      setConfirmOpen(false);
      setScanResult(null);
    }
  };

  const getDimpleStyle = (index: number) => {
    const positions = [
      { top: "18%", left: "28%", size: "12px" },
      { top: "24%", left: "64%", size: "10px" },
      { top: "38%", left: "18%", size: "14px" },
      { top: "32%", left: "72%", size: "10px" },
      { top: "55%", left: "22%", size: "14px" },
      { top: "57%", left: "55%", size: "12px" },
      { top: "72%", left: "28%", size: "16px" },
      { top: "66%", left: "76%", size: "10px" },
      { top: "82%", left: "45%", size: "14px" },
      { top: "42%", left: "42%", size: "12px" },
      { top: "12%", left: "45%", size: "10px" },
      { top: "86%", left: "15%", size: "14px" },
      { top: "26%", left: "85%", size: "12px" },
      { top: "50%", left: "50%", size: "16px" },
    ];

    const position = positions[index % positions.length];
    return {
      position: "absolute",
      width: position.size,
      height: position.size,
      top: position.top,
      left: position.left,
      borderRadius: "9999px",
      backgroundColor: "rgba(0,0,0,0.55)",
      boxShadow: "0 0 8px rgba(0,0,0,0.35)",
    } as const;
  };

  return (
    <main
      className="min-h-[100dvh] flex flex-col items-center justify-between p-4 pb-28 relative font-sans overflow-hidden"
      style={emulatedConcreteStyle}
    >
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

      <div className="w-full max-w-[720px] flex flex-col items-center mt-2 mb-6 relative z-10">
        <div
          className="relative w-full max-w-[680px] aspect-[1200/655] overflow-hidden rounded-3xl shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
          style={{
            maskImage: "radial-gradient(ellipse at center, black 40%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse at center, black 40%, transparent 70%)",
          }}
        >
          <Image
            src="/logo.jpg"
            alt="GCore Logo"
            fill
            sizes="(max-width: 712px) calc(100vw - 2rem), 680px"
            className="object-cover"
            loading="eager"
          />
        </div>
      </div>

      {scanLocked ? (
        <Card className="w-full max-w-sm bg-[#000000]/80 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative z-10 mb-10">
          <CardHeader>
            <CardTitle className="text-lg font-extrabold text-center uppercase tracking-widest text-white">
              {account.gate.state === "disabled"
                ? "Account Disabled"
                : "Awaiting Approval"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-sm text-slate-300">{account.gate.message}</p>
            <Button
              onClick={() => router.push("/catalog")}
              className="w-full h-10 bg-[#007BFF] text-white font-bold uppercase hover:bg-[#0062cc]"
            >
              Browse the catalog
            </Button>
            <Button
              onClick={() => router.push("/account")}
              className="w-full h-10 bg-white/10 text-slate-200 font-bold uppercase hover:bg-white/20"
            >
              View account status
            </Button>
          </CardContent>
        </Card>
      ) : (
      <div className="relative z-10 flex flex-col items-center justify-center mb-10">
        <button
          onClick={() => fileInputRef.current?.click()}
          className="relative flex h-[220px] w-[220px] items-center justify-center rounded-full border border-[#39FF14]/15 bg-[radial-gradient(circle_at_35%_35%,#202020_0%,#0b0b0b_60%,#030303_100%)] shadow-[0_0_0_1px_rgba(57,255,20,0.12),0_0_45px_rgba(57,255,20,0.15),inset_0_0_30px_rgba(0,0,0,0.45)] transition-transform duration-300 hover:scale-[1.02] overflow-hidden"
          style={{ boxShadow: "0 0 0 1px rgba(57,255,20,0.12), inset 0 0 40px rgba(0,0,0,0.45), 0 0 40px rgba(57,255,20,0.12)" }}
          aria-label="Take Photo"
        >
          <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_20%,rgba(57,255,20,0.18),transparent_35%)]" />
          <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_60%,rgba(255,255,255,0.06),transparent_45%)]" />
          <div className="absolute inset-0 rounded-full border-2 border-white/5" />

          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#0f1416]/80 border border-white/5 shadow-inner shadow-black/50">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="url(#cameraGradient)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-12 w-12 text-white">
                <defs>
                  <linearGradient id="cameraGradient" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#39FF14" />
                    <stop offset="100%" stopColor="#0FB2FF" />
                  </linearGradient>
                </defs>
                <path d="M4.5 7.5h3l1.5-2h6l1.5 2h3a1.5 1.5 0 011.5 1.5v9a1.5 1.5 0 01-1.5 1.5H4.5A1.5 1.5 0 013 16.5v-9A1.5 1.5 0 014.5 7.5z" />
                <path d="M12 15.75a3.75 3.75 0 100-7.5 3.75 3.75 0 000 7.5z" />
              </svg>
            </div>
          </div>

          <div className="absolute inset-0 rounded-full pointer-events-none">
            {Array.from({ length: 14 }).map((_, index) => (
              <span
                key={index}
                className="absolute block rounded-full bg-black/50"
                style={getDimpleStyle(index)}
              />
            ))}
          </div>
        </button>

        <div className="mt-5 text-center">
          <span className="text-[1.35rem] font-black uppercase tracking-[0.28em] text-[#dbe8f4]">
            {isScanning ? "Scanning..." : "TAKE PHOTO"}
          </span>
          <button
            type="button"
            onClick={() => router.push("/catalog")}
            className="mt-2 block w-full text-xs font-bold uppercase tracking-[0.2em] text-slate-400 hover:text-[#39FF14]"
          >
            or browse the catalog
          </button>
        </div>
      </div>

      )}

      {/* Hidden file input */}
      <input
        type="file"
        aria-label="Take or upload a photo of a part"
        ref={fileInputRef}
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Scan Results */}
      {scanResult && !confirmOpen && (
        <Card className="w-full max-w-sm bg-[#000000]/80 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative z-10 mb-6">
          <CardHeader>
            <CardTitle className="text-lg font-extrabold text-center uppercase tracking-widest text-white">
              Scan Results
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {(() => {
              const state = scanUiState(scanResult);
              const searchButton = (
                <Button
                  onClick={() => router.push("/catalog")}
                  className="w-full h-10 bg-[#007BFF] text-white font-bold uppercase hover:bg-[#0062cc]"
                >
                  Search the catalog instead
                </Button>
              );
              if (state === "match" || state === "review") {
                const needsReview = state === "review";
                return (
                  <>
                    <div className="text-center">
                      {needsReview && (
                        <p className="mb-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200">
                          Possible match — please verify this is the right
                          part before ordering.
                        </p>
                      )}
                      <p className="text-[#39FF14] font-bold text-xl">
                        {scanResult.product_details!.name}
                      </p>
                      <p className="text-gray-400 text-sm mt-1">
                        SKU: {scanResult.product_details!.sku}
                      </p>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500 mt-2">
                        {ESTIMATED_PRICE_LABEL}
                      </p>
                      <p className="text-[#39FF14] font-bold text-2xl">
                        {formatMoney(scanResult.product_details!.base_price)}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        {FINAL_PRICE_NOTE}
                      </p>
                      <p className="text-xs text-gray-500 mt-2">
                        Confidence: {scanResult.confidence}%
                      </p>
                    </div>
                    <p className="text-xs text-gray-400 text-center">
                      {scanResult.reasoning}
                    </p>
                    {needsReview ? (
                      <>
                        <Button
                          onClick={() =>
                            router.push(
                              `/catalog/${encodeURIComponent(scanResult.product_details!.sku)}`
                            )
                          }
                          className="w-full h-10 bg-[#007BFF] text-white font-bold uppercase hover:bg-[#0062cc]"
                        >
                          Verify in the catalog
                        </Button>
                        <Button
                          onClick={handleAddToCart}
                          className="w-full h-10 bg-white/10 text-slate-200 font-bold uppercase hover:bg-white/20"
                        >
                          This is it — add to cart
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          onClick={handleAddToCart}
                          className="w-full h-10 bg-[#007BFF] text-white font-bold uppercase hover:bg-[#0062cc]"
                        >
                          Add to Cart
                        </Button>
                        <Button
                          onClick={() => router.push("/catalog")}
                          className="w-full h-10 bg-white/10 text-slate-200 font-bold uppercase hover:bg-white/20"
                        >
                          Not it? Search the catalog
                        </Button>
                      </>
                    )}
                  </>
                );
              }
              const heading =
                state === "low-light"
                  ? "Photo too dark or blurry"
                  : state === "timeout"
                    ? "Scan timed out"
                    : state === "error"
                      ? "Scan didn't go through"
                      : "No match found";
              return (
                <div className="text-center">
                  <p className="text-gray-200 font-bold text-sm">{heading}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    {scanResult.reasoning}
                  </p>
                  <div className="mt-4">{searchButton}</div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Cart Summary (floating) */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-24 right-4 z-20">
          <Card className="bg-[#000000]/80 backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <ShoppingCart className="w-5 h-5 text-[#39FF14]" />
                <span className="text-white font-bold">{cartItems.length} items</span>
              </div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">
                {ESTIMATED_TOTAL_LABEL}
              </p>
              <p className="text-[#39FF14] font-bold text-xl">
                {formatMoney(getTotal())}
              </p>
              <Button
                onClick={clearCart}
                size="sm"
                className="w-full mt-2 h-8 bg-red-500/20 text-red-400 hover:bg-red-500/30"
              >
                Clear Cart
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Scan confirmation popup */}
      {confirmOpen && scanResult?.product_details && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Confirm scanned item">
          <Card ref={dialogRef} tabIndex={-1} className="max-h-[92dvh] w-full max-w-sm overflow-y-auto border border-white/10 bg-[#0b0b0c]/95 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
            <CardHeader>
              <CardTitle className="text-center text-lg font-extrabold uppercase tracking-widest text-white">
                {scanResult.needs_review ? "Possible match — verify" : "Is this the right part?"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {scanResult.product_details.image_url?.startsWith("https://") && !imgError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={scanResult.product_details.image_url} alt={scanResult.product_details.name} referrerPolicy="no-referrer" onError={() => setImgError(true)} className="mx-auto max-h-52 w-auto rounded-2xl object-contain" />
              ) : (
                <div className="mx-auto flex h-32 w-full items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/40 text-xs font-bold uppercase tracking-widest text-slate-500">
                  No photo available
                </div>
              )}
              <div className="text-center">
                <p className="text-xl font-bold text-[#39FF14]">{scanResult.product_details.name}</p>
                <p className="mt-1 text-sm text-gray-400">SKU: {scanResult.product_details.sku}</p>
                <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-gray-500">{ESTIMATED_PRICE_LABEL}</p>
                <p className="text-2xl font-bold text-[#39FF14]">{formatMoney(scanResult.product_details.base_price)}</p>
                <p className="mt-1 text-xs text-gray-500">{FINAL_PRICE_NOTE}</p>
                <p className="mt-2 text-xs text-gray-500">Confidence: {scanResult.confidence}%</p>
              </div>
              {scanResult.needs_review && (
                <>
                  <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-xs font-semibold text-amber-200">
                    {scanResult.reasoning}
                  </p>
                  <Button onClick={() => router.push(`/catalog/${encodeURIComponent(scanResult.product_details!.sku)}`)}
                    className="h-10 w-full bg-white/10 font-bold uppercase text-slate-200 hover:bg-white/20">
                    Verify in the catalog
                  </Button>
                </>
              )}
              {variantsSku !== scanResult.product_details.sku ? (
                <p className="py-4 text-center text-sm text-slate-400">Checking color options…</p>
              ) : variants.length >= 2 ? (
                <VariantPicker
                  key={scanResult.product_details.sku}
                  variants={variants}
                  currentSku={scanResult.product_details.sku}
                  onAdd={(items) => { items.forEach(addItem); setConfirmOpen(false); setScanResult(null); }}
                />
              ) : (
                <>
                  <div className="flex items-center justify-center gap-3">
                    <label className="text-sm text-slate-400" htmlFor="scan-qty">Qty</label>
                    <input id="scan-qty" type="number" min={1} max={999} value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1)))}
                      className="w-20 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-white focus:border-[#39FF14]/50 focus:outline-none" />
                  </div>
                  <Button onClick={handleAddToCart} className="h-11 w-full bg-[#007BFF] font-bold uppercase text-white hover:bg-[#0062cc]">
                    Confirm — add to cart
                  </Button>
                </>
              )}
              <Button onClick={() => { setConfirmOpen(false); setScanResult(null); fileInputRef.current?.click(); }}
                className="h-10 w-full bg-white/10 font-bold uppercase text-slate-200 hover:bg-white/20">
                Not it — rescan
              </Button>
              <Button onClick={() => setConfirmOpen(false)}
                className="h-10 w-full bg-transparent font-bold uppercase text-slate-400 hover:bg-white/5">
                Cancel
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <BottomNav />
    </main>
  );
}
