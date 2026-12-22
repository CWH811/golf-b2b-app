"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ShoppingCart, ArrowLeft, Trash2, Minus, Plus, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { useCartStore } from "@/lib/store";
import {
  CHECKOUT_ATTEMPT_KEY,
  clearAttemptKey,
  getOrCreateAttemptKey,
} from "@/lib/idempotency-client";
import { BottomNav } from "@/components/BottomNav";
import {
  ESTIMATE_PRICING_NOTE,
  ESTIMATED_PRICE_SHORT_LABEL,
  ESTIMATED_SUBTOTAL_LABEL,
  ESTIMATED_TOTAL_LABEL,
  FINAL_PRICE_NOTE,
  formatEstimatedPrice,
  formatMoney,
} from "@/lib/pricing";

type OrderConfirmation = {
  orderNumber: string;
  total: number;
  confirmationEmail: "sent" | "failed" | "none";
  items: {
    sku: string;
    name: string;
    quantity: number;
    price_at_purchase: number;
    line_total: number;
  }[];
};

const inputClassName =
  "w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#39FF14]/40 focus:outline-none";
const labelClassName =
  "mb-1.5 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400";

export default function CartPage() {
  const router = useRouter();
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const clearCart = useCartStore((state) => state.clearCart);
  const getTotal = useCartStore((state) => state.getTotal);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [poNumber, setPoNumber] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);
  // One idempotency key per checkout attempt: kept across retries
  // of the same cart/fields, regenerated when they change or after
  // a successful order, so a retry can never duplicate the order.
  const checkoutAttempt = useRef<{ fingerprint: string; key: string } | null>(null);

  const subtotal = getTotal();

  const handleCheckout = async () => {
    if (items.length === 0) {
      setError("Your cart is empty.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.push("/login");
        return;
      }

      // Fingerprint on items only: PO/address/notes are not
      // persisted, so including them would break key restore
      // after a refresh. The attempt is persisted (24h) so a
      // refresh-and-resubmit replays instead of duplicating.
      const fingerprint = JSON.stringify(
        items.map((item) => [item.sku, item.quantity]).sort()
      );
      if (checkoutAttempt.current?.fingerprint !== fingerprint) {
        checkoutAttempt.current = {
          fingerprint,
          key: getOrCreateAttemptKey(CHECKOUT_ATTEMPT_KEY, fingerprint),
        };
      }

      // Prices are decided server-side from the catalog; the cart
      // only sends SKUs, quantities, and checkout fields.
      const response = await fetch("/api/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((item) => ({
            sku: item.sku,
            quantity: item.quantity,
          })),
          po_number: poNumber.trim() || null,
          delivery_address: deliveryAddress.trim() || null,
          notes: notes.trim() || null,
          idempotencyKey: checkoutAttempt.current.key,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Checkout failed.");
      }

      if (checkoutAttempt.current) {
        clearAttemptKey(CHECKOUT_ATTEMPT_KEY, checkoutAttempt.current.fingerprint);
        checkoutAttempt.current = null;
      }
      clearCart();
      setConfirmation({
        orderNumber: data.orderNumber ?? data.orderId,
        total: typeof data.total === "number" ? data.total : subtotal,
        confirmationEmail:
          data.confirmationEmail === "sent" || data.confirmationEmail === "none"
            ? data.confirmationEmail
            : "failed",
        items: Array.isArray(data.items) ? data.items : [],
      });
    } catch (checkoutError) {
      setError(
        checkoutError instanceof Error ? checkoutError.message : "Checkout failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#161719] p-4 pb-28 text-white">
      <div className="mx-auto max-w-md space-y-5 pb-8">
        <div className="flex items-center justify-between pt-2">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-[#39FF14]">
            <ArrowLeft className="h-4 w-4" />
            Continue scanning
          </Link>
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-2 text-sm text-slate-300">
            <ShoppingCart className="h-4 w-4 text-[#39FF14]" />
            {items.length} item{items.length === 1 ? "" : "s"}
          </div>
        </div>

        {confirmation ? (
          <Card className="border-white/10 bg-[#1b1d20]/90">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl font-black uppercase tracking-[0.2em] text-white">
                <CheckCircle2 className="h-6 w-6 text-[#39FF14]" />
                Order placed
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-300">
                Order <span className="font-mono font-bold text-[#39FF14]">{confirmation.orderNumber}</span> has
                been received.{" "}
                {confirmation.confirmationEmail === "sent"
                  ? "A confirmation email is on its way."
                  : "Please keep this order number for your records — we will confirm availability and delivery with you directly."}
              </p>
              <p className="text-xs text-slate-400">{ESTIMATE_PRICING_NOTE}</p>
              <div className="space-y-2">
                {confirmation.items.map((item) => (
                  <div
                    key={item.sku}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-white">{item.name || item.sku}</p>
                      <p className="text-slate-400">
                        {item.quantity} × {formatEstimatedPrice(item.price_at_purchase)}
                      </p>
                    </div>
                    <span className="font-semibold text-white">
                      {ESTIMATED_PRICE_SHORT_LABEL} {formatMoney(item.line_total)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-center justify-between text-sm text-slate-300">
                  <span>{ESTIMATED_TOTAL_LABEL}</span>
                  <span className="font-semibold text-white">{formatMoney(confirmation.total)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{FINAL_PRICE_NOTE}</p>
              </div>
              <Link href="/history" className="block">
                <Button className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012]">
                  View order history
                </Button>
              </Link>
              <Link href="/catalog" className="block">
                <Button
                  variant="outline"
                  className="w-full border-white/15 bg-transparent text-slate-200 font-bold uppercase tracking-widest hover:bg-white/10"
                >
                  Continue shopping
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-white/10 bg-[#1b1d20]/90">
            <CardHeader>
              <CardTitle className="text-xl font-black uppercase tracking-[0.2em] text-white">
                Cart
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {items.length === 0 ? (
                <div className="space-y-4 text-center">
                  <p className="text-slate-300">Your cart is empty.</p>
                  <Link href="/">
                    <Button className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012]">
                      Start scanning
                    </Button>
                  </Link>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {items.map((item) => (
                      <div
                        key={item.sku}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3"
                      >
                        <div>
                          <p className="font-semibold text-white">{item.name}</p>
                          <p className="text-sm text-slate-400">SKU: {item.sku}</p>
                          <p className="mt-1 text-[#39FF14] font-bold">
                            {formatEstimatedPrice(item.price)} each
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() => setQuantity(item.sku, item.quantity - 1)}
                              className="rounded-md border border-white/10 bg-white/5 p-1.5 text-slate-200 transition hover:bg-white/10"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={item.quantity}
                              aria-label={`Quantity of ${item.name}`}
                              onChange={(event) => {
                                if (event.target.value === "") return;
                                const next = Number(event.target.value);
                                if (Number.isFinite(next) && next >= 1) {
                                  setQuantity(item.sku, next);
                                }
                              }}
                              className="w-14 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-center text-sm text-slate-200 focus:border-[#39FF14]/40 focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() => setQuantity(item.sku, item.quantity + 1)}
                              className="rounded-md border border-white/10 bg-white/5 p-1.5 text-slate-200 transition hover:bg-white/10"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() => removeItem(item.sku)}
                            className="rounded-md border border-red-500/40 bg-red-500/10 p-2 text-red-300 transition hover:bg-red-500/20"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
                    <div>
                      <label htmlFor="po-number" className={labelClassName}>
                        PO number (optional)
                      </label>
                      <input
                        id="po-number"
                        type="text"
                        value={poNumber}
                        maxLength={100}
                        onChange={(event) => setPoNumber(event.target.value)}
                        placeholder="e.g. PO-2026-1042"
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <label htmlFor="delivery-address" className={labelClassName}>
                        Delivery address (optional)
                      </label>
                      <textarea
                        id="delivery-address"
                        value={deliveryAddress}
                        maxLength={500}
                        rows={2}
                        onChange={(event) => setDeliveryAddress(event.target.value)}
                        placeholder="Course name, street, city, ZIP"
                        className={inputClassName}
                      />
                    </div>
                    <div>
                      <label htmlFor="order-notes" className={labelClassName}>
                        Notes (optional)
                      </label>
                      <textarea
                        id="order-notes"
                        value={notes}
                        maxLength={2000}
                        rows={2}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Anything we should know about this order"
                        className={inputClassName}
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                    <div className="flex items-center justify-between text-sm text-slate-300">
                      <span>{ESTIMATED_SUBTOTAL_LABEL}</span>
                      <span className="font-semibold text-white">{formatMoney(subtotal)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {ESTIMATE_PRICING_NOTE}
                    </p>
                  </div>

                  {error && (
                    <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                      {error}
                    </p>
                  )}

                  <Button
                    onClick={handleCheckout}
                    disabled={isSubmitting}
                    className="w-full bg-[#39FF14] text-black font-bold uppercase tracking-widest hover:bg-[#32e012] disabled:opacity-60"
                  >
                    {isSubmitting ? "Processing..." : "Checkout"}
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <BottomNav />
    </main>
  );
}
