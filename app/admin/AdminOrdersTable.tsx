'use client';

import { Fragment, useState, type ChangeEvent } from 'react';
import type { AdminOrderSummary } from '@/src/lib/types/admin';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/src/lib/types/orders';
import {
  allowedNextStatuses,
  legacyAllowedNextStatuses,
  trackingUrl,
  type FulfillmentRecord,
} from '@/lib/fulfillment';
import {
  ESTIMATED_PRICE_SHORT_LABEL,
  ESTIMATED_TOTAL_LABEL,
  FINAL_PRICE_NOTE,
  formatMoney,
} from '@/lib/pricing';

type OrdersTableProps = {
  orders: AdminOrderSummary[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  searchQuery: string;
  /**
   * False until the fulfillment migration is applied: only legacy
   * statuses (Received/Fulfilled/Shipped/Cancelled) can save, with
   * no fulfillment field inputs. Defaults to true.
   */
  fulfillmentSchemaReady?: boolean;
};

type Draft = {
  status: OrderStatus;
  finalTotal: string;
  carrier: string;
  trackingNumber: string;
  invoiceNumber: string;
  invoiceAmount: string;
  invoiceTerms: string;
};

function draftFrom(order: AdminOrderSummary): Draft {
  const f = order.fulfillment;
  return {
    status: order.status,
    finalTotal: f?.finalTotal != null ? String(f.finalTotal) : '',
    carrier: f?.carrier ?? '',
    trackingNumber: f?.trackingNumber ?? '',
    invoiceNumber: f?.invoiceNumber ?? '',
    invoiceAmount: f?.invoiceAmount != null ? String(f.invoiceAmount) : '',
    invoiceTerms: f?.invoiceTerms ?? '',
  };
}

function timeline(order: AdminOrderSummary): { label: string; at: string }[] {
  const f: FulfillmentRecord | undefined = order.fulfillment;
  const entries: { label: string; at: string | null | undefined }[] = [
    { label: 'Received', at: order.created_at },
    { label: 'Confirmed', at: f?.confirmedAt },
    { label: 'Shipped', at: f?.shippedAt },
    { label: 'Invoiced', at: f?.invoicedAt },
    { label: 'Delivered', at: f?.deliveredAt },
  ];
  return entries.filter(
    (e): e is { label: string; at: string } => Boolean(e.at)
  );
}

const inputClass =
  'w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#39FF14]/50 focus:outline-none';
const labelClass = 'block text-[10px] font-bold uppercase tracking-wide text-slate-500';

export function AdminOrdersTable({
  orders,
  loading,
  onRefresh,
  searchQuery,
  fulfillmentSchemaReady = true,
}: OrdersTableProps) {
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const draftFor = (order: AdminOrderSummary): Draft =>
    drafts[order.id] ?? draftFrom(order);

  const setDraft = (order: AdminOrderSummary, patch: Partial<Draft>) =>
    setDrafts((prev) => ({
      ...prev,
      [order.id]: { ...draftFor(order), ...patch },
    }));

  const handleSave = async (order: AdminOrderSummary, resendEmail = false) => {
    const draft = draftFor(order);
    setUpdatingOrderId(order.id);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          fulfillmentSchemaReady
            ? {
                status: draft.status,
                final_total:
                  draft.finalTotal === '' ? null : Number(draft.finalTotal),
                carrier: draft.carrier || null,
                tracking_number: draft.trackingNumber || null,
                invoice_number: draft.invoiceNumber || null,
                invoice_amount:
                  draft.invoiceAmount === '' ? null : Number(draft.invoiceAmount),
                invoice_terms: draft.invoiceTerms || null,
                // Explicit same-status (re)send; omitted otherwise so
                // repeat saves never email by default.
                ...(resendEmail ? { resend_email: true } : {}),
              }
            : {
                // Pre-migration: legacy status only, no fields to store.
                status: draft.status,
                ...(resendEmail ? { resend_email: true } : {}),
              }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update order');
      }
      const label = ORDER_STATUS_LABELS[draft.status];
      showToast(
        data.emailStatus === 'sent'
          ? `Order ${label.toLowerCase()} — customer emailed.`
          : data.emailStatus === 'failed'
            ? `Order ${label.toLowerCase()} — customer email failed (see notifications).`
            : `Order saved as ${label}.`
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      await onRefresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update order');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const filtered = orders.filter((order) =>
    order.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (order.order_number ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (order.po_number ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    order.user_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (order.user_email ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (order.customer_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (order.org_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    order.status.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'confirmed': return 'bg-teal-500/10 text-teal-300 border-teal-500/20';
      case 'fulfilled': return 'bg-[#39FF14]/10 text-[#39FF14] border-[#39FF14]/20';
      case 'shipped': return 'bg-[#007BFF]/10 text-[#6db3ff] border-[#007BFF]/20';
      case 'invoiced': return 'bg-purple-500/10 text-purple-300 border-purple-500/20';
      case 'delivered': return 'bg-[#39FF14]/10 text-[#39FF14] border-[#39FF14]/20';
      case 'cancelled': return 'bg-red-500/10 text-red-400 border-red-500/20';
      default: return 'bg-white/10 text-slate-400 border-white/10';
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#1b1d20]/95 shadow-[0_12px_45px_rgba(0,0,0,0.35)]">
      {toast && (
        <div className="fixed top-4 right-4 z-50 rounded-xl border border-[#39FF14]/30 bg-[#1b1d20]/95 px-4 py-3 text-sm text-[#dfffe2] shadow-lg backdrop-blur">
          {toast}
        </div>
      )}

      <div className="border-b border-white/10 px-5 py-4">
        <h2 className="text-lg font-semibold text-white">Incoming Orders</h2>
        <p className="mt-1 text-sm text-slate-400">
          Received → Confirmed (final total) → Shipped (carrier + tracking) →
          Invoiced → Delivered. Each status change emails the customer once;
          repeat saves do not resend unless you choose “Save &amp; email
          customer”. Totals are estimates at distributor list price.{' '}
          {FINAL_PRICE_NOTE}
        </p>
        {!fulfillmentSchemaReady && (
          <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
            Fulfillment fields are not set up in the database yet, so orders
            can only be marked Fulfilled, Shipped, or Cancelled for now.
            Final total, tracking, and invoice entry unlock once the
            fulfillment migration is applied.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        {loading ? (
          <div className="space-y-3 p-8">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-sm text-slate-400">
            {searchQuery ? 'No orders match your search.' : 'No orders have been submitted yet.'}
          </div>
        ) : (
          <table className="min-w-full divide-y divide-white/10 text-left text-sm">
            <thead className="bg-white/5 text-slate-300">
              <tr>
                <th className="px-5 py-3 font-medium">Order</th>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Items</th>
                <th className="px-5 py-3 font-medium">Submitted</th>
                <th className="px-5 py-3 font-medium">Fulfillment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 bg-[#17191c]">
              {filtered.map((order) => {
                const draft = draftFor(order);
                const f = order.fulfillment;
                const url = trackingUrl(f?.carrier, f?.trackingNumber);
                const expanded = expandedId === order.id;
                return (
                  <Fragment key={order.id}>
                    <tr className="hover:bg-white/5">
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs text-slate-300">
                          {order.order_number ?? order.id.slice(0, 8)}
                        </div>
                        {typeof order.total === 'number' ? (
                          <div className="mt-1 font-semibold text-white">
                            <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                              {ESTIMATED_TOTAL_LABEL}
                            </span>
                            {formatMoney(order.total)}
                          </div>
                        ) : null}
                        {f?.finalTotal != null ? (
                          <div className="mt-0.5 text-xs text-teal-300">
                            Final total: {formatMoney(f.finalTotal)}
                          </div>
                        ) : null}
                        {f?.invoiceNumber ? (
                          <div className="mt-0.5 text-xs text-purple-300">
                            Invoice {f.invoiceNumber}
                            {f.invoiceAmount != null
                              ? ` • ${formatMoney(f.invoiceAmount)}`
                              : ''}
                            {f.invoiceTerms ? ` • ${f.invoiceTerms}` : ''}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-slate-200">
                        <div>
                          {order.customer_name ?? order.user_email ?? order.user_id}
                        </div>
                        {order.org_name ? (
                          <div className="mt-0.5 text-xs text-slate-300">{order.org_name}</div>
                        ) : null}
                        {order.customer_name && order.user_email ? (
                          <div className="mt-0.5 text-xs text-slate-400">{order.user_email}</div>
                        ) : null}
                        {order.po_number ? (
                          <div className="mt-1 text-xs text-slate-400">PO: {order.po_number}</div>
                        ) : null}
                        {order.delivery_address ? (
                          <div className="mt-1 text-xs text-slate-400">
                            Deliver to: {order.delivery_address}
                          </div>
                        ) : null}
                        {order.notes ? (
                          <div className="mt-1 text-xs text-slate-400">Notes: {order.notes}</div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full border px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${getStatusColor(order.status)}`}
                        >
                          {ORDER_STATUS_LABELS[order.status] ?? order.status}
                        </span>
                        {f?.trackingNumber ? (
                          <div className="mt-1.5 text-xs text-slate-400">
                            {f.carrier ? `${f.carrier} ` : ''}
                            {url ? (
                              <a
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#6db3ff] underline"
                              >
                                {f.trackingNumber}
                              </a>
                            ) : (
                              f.trackingNumber
                            )}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-slate-300">
                        <div className="space-y-1">
                          {order.order_items.map((item) => (
                            <div key={`${order.id}-${item.sku}`} className="text-sm">
                              {item.sku} × {item.quantity} • {ESTIMATED_PRICE_SHORT_LABEL}{' '}
                              {formatMoney(item.price_at_purchase)}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-slate-400">
                        {new Date(order.created_at).toLocaleString()}
                      </td>
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : order.id)}
                          aria-expanded={expanded}
                          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                        >
                          {expanded ? 'Close' : 'Update'}
                        </button>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-black/30">
                        <td colSpan={6} className="px-5 py-4">
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                              <label className={labelClass} htmlFor={`status-${order.id}`}>
                                Status
                              </label>
                              <select
                                id={`status-${order.id}`}
                                aria-label={`Status for order ${order.order_number ?? order.id.slice(0, 8)}`}
                                value={draft.status}
                                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                                  setDraft(order, {
                                    status: event.target.value as OrderStatus,
                                  })
                                }
                                className={`${inputClass} mt-1 cursor-pointer`}
                              >
                                {(fulfillmentSchemaReady
                                  ? allowedNextStatuses(order.status)
                                  : legacyAllowedNextStatuses(order.status)
                                ).map((s) => (
                                  <option key={s} value={s} className="bg-[#17191c]">
                                    {ORDER_STATUS_LABELS[s]}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {fulfillmentSchemaReady && (
                              <>
                            <div>
                              <label className={labelClass} htmlFor={`final-${order.id}`}>
                                Final total ($)
                              </label>
                              <input
                                id={`final-${order.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                placeholder="Required to confirm"
                                value={draft.finalTotal}
                                onChange={(e) =>
                                  setDraft(order, { finalTotal: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor={`carrier-${order.id}`}>
                                Carrier
                              </label>
                              <input
                                id={`carrier-${order.id}`}
                                type="text"
                                placeholder="UPS, FedEx, USPS, DHL…"
                                value={draft.carrier}
                                onChange={(e) =>
                                  setDraft(order, { carrier: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor={`tracking-${order.id}`}>
                                Tracking number
                              </label>
                              <input
                                id={`tracking-${order.id}`}
                                type="text"
                                placeholder="Required to ship"
                                value={draft.trackingNumber}
                                onChange={(e) =>
                                  setDraft(order, { trackingNumber: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor={`invnum-${order.id}`}>
                                Invoice number
                              </label>
                              <input
                                id={`invnum-${order.id}`}
                                type="text"
                                placeholder="Required to invoice"
                                value={draft.invoiceNumber}
                                onChange={(e) =>
                                  setDraft(order, { invoiceNumber: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor={`invamt-${order.id}`}>
                                Invoice amount ($)
                              </label>
                              <input
                                id={`invamt-${order.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                value={draft.invoiceAmount}
                                onChange={(e) =>
                                  setDraft(order, { invoiceAmount: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                            <div>
                              <label className={labelClass} htmlFor={`invterms-${order.id}`}>
                                Invoice terms
                              </label>
                              <input
                                id={`invterms-${order.id}`}
                                type="text"
                                placeholder="e.g. Net 30"
                                value={draft.invoiceTerms}
                                onChange={(e) =>
                                  setDraft(order, { invoiceTerms: e.target.value })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </div>
                              </>
                            )}
                            <div className="flex flex-col justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSave(order)}
                                disabled={updatingOrderId === order.id}
                                className="w-full rounded-lg bg-[#39FF14] px-4 py-2 text-sm font-semibold text-[#101210] transition hover:bg-[#2edb0d] disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {updatingOrderId === order.id
                                  ? 'Saving…'
                                  : draft.status !== order.status
                                    ? `Save & email: ${ORDER_STATUS_LABELS[draft.status]}`
                                    : 'Save'}
                              </button>
                              {draft.status === order.status &&
                                order.status !== 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleSave(order, true)}
                                    disabled={updatingOrderId === order.id}
                                    className="w-full rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    Save &amp; email customer
                                  </button>
                                )}
                            </div>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                            {timeline(order).map((entry) => (
                              <span key={entry.label}>
                                <span className="font-semibold text-slate-300">
                                  {entry.label}
                                </span>{' '}
                                {new Date(entry.at).toLocaleString()}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
