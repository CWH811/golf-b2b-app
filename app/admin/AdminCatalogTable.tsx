'use client';

import { useState } from 'react';
import type { AdminCatalogRecord, CatalogStatus } from '@/src/lib/types/admin';
import {
  ADMIN_ESTIMATE_PRICE_LABEL,
  FINAL_PRICE_NOTE,
  formatMoney,
} from '@/lib/pricing';

type CatalogTableProps = {
  catalog: AdminCatalogRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  searchQuery: string;
};

export function AdminCatalogTable({ catalog, loading, onRefresh, searchQuery }: CatalogTableProps) {
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    list_price: string;
    sell_price: string;
    is_visible: boolean;
    quantity_on_hand: number;
  }>({ name: '', list_price: '', sell_price: '', is_visible: false, quantity_on_hand: 0 });
  const [deletingSku, setDeletingSku] = useState<string | null>(null);
  const [confirmDeleteSku, setConfirmDeleteSku] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingSku, setTogglingSku] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const filtered = catalog.filter((item) =>
    item.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.supplier ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (item.category ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const startEditing = (item: AdminCatalogRecord) => {
    setEditingSku(item.sku);
    setEditForm({
      name: item.name,
      list_price: item.list_price != null ? String(item.list_price) : '',
      sell_price: item.sell_price != null ? String(item.sell_price) : '',
      is_visible: item.is_visible ?? false,
      quantity_on_hand: item.quantity_on_hand ?? 0,
    });
  };

  const cancelEditing = () => {
    setEditingSku(null);
    setEditForm({ name: '', list_price: '', sell_price: '', is_visible: false, quantity_on_hand: 0 });
  };

  const handleSave = async (sku: string) => {
    setSaving(true);
    try {
      const sellPrice = editForm.sell_price.trim() === '' ? null : Number(editForm.sell_price);
      const res = await fetch(`/api/admin/catalog/${encodeURIComponent(sku)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editForm.name,
          list_price: editForm.list_price.trim() === '' ? null : Number(editForm.list_price),
          sell_price: sellPrice,
          // Visibility requires a sell price (also DB-enforced).
          is_visible: editForm.is_visible && sellPrice !== null && sellPrice > 0,
          quantity_on_hand: editForm.quantity_on_hand,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update product');
      }
      showToast(`Product "${sku}" updated`);
      cancelEditing();
      await onRefresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update product');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (sku: string) => {
    setDeletingSku(sku);
    try {
      const res = await fetch(`/api/admin/catalog/${encodeURIComponent(sku)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to archive product');
      }
      showToast(`Product "${sku}" archived`);
      setConfirmDeleteSku(null);
      await onRefresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to archive product');
    } finally {
      setDeletingSku(null);
    }
  };

  const handleStatusToggle = async (sku: string, currentStatus: CatalogStatus | undefined) => {
    const nextStatus: CatalogStatus = currentStatus === 'archived' ? 'active' : 'archived';
    setTogglingSku(sku);
    try {
      const res = await fetch(`/api/admin/catalog/${encodeURIComponent(sku)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update status');
      }
      showToast(`Product "${sku}" ${nextStatus === 'archived' ? 'archived' : 'reactivated'}`);
      await onRefresh();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to update status');
    } finally {
      setTogglingSku(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#1b1d20]/95 shadow-[0_12px_45px_rgba(0,0,0,0.35)]">
      {/* Toast notification */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 rounded-xl border border-[#39FF14]/30 bg-[#1b1d20]/95 px-4 py-3 text-sm text-[#dfffe2] shadow-lg backdrop-blur">
          {toast}
        </div>
      )}

      {/* Confirmation dialog */}
      {confirmDeleteSku && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#1b1d20]/95 p-6 shadow-[0_12px_45px_rgba(0,0,0,0.5)]">
            <h3 className="text-lg font-semibold text-white">Archive Product</h3>
            <p className="mt-2 text-sm text-slate-400">
              Are you sure you want to archive <span className="font-mono text-[#39FF14]">{confirmDeleteSku}</span>? It will be hidden from the active catalog.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteSku(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteSku)}
                disabled={deletingSku === confirmDeleteSku}
                className="flex-1 rounded-xl bg-red-500/20 px-4 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/30 transition disabled:opacity-60"
              >
                {deletingSku === confirmDeleteSku ? 'Archiving…' : 'Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="border-b border-white/10 px-5 py-4">
        <h2 className="text-lg font-semibold text-white">Master Catalog</h2>
        <p className="mt-1 text-sm text-slate-400">
          Distributor list price vs. the customer-facing estimate (sell_price, set
          equal to list — no markups in GCore). {FINAL_PRICE_NOTE} Products stay
          hidden from customers until an estimate price is set and Visible is on.
          Archived products remain listed here so they can be reactivated.
        </p>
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
            {searchQuery ? 'No catalog items match your search.' : 'No catalog rows have been imported yet.'}
          </div>
        ) : (
          <table className="min-w-full divide-y divide-white/10 text-left text-sm">
            <thead className="bg-white/5 text-slate-300">
              <tr>
                <th className="px-5 py-3 font-medium">SKU</th>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Supplier</th>
                <th className="px-5 py-3 font-medium">List Price</th>
                <th className="px-5 py-3 font-medium">{ADMIN_ESTIMATE_PRICE_LABEL}</th>
                <th className="px-5 py-3 font-medium">Visible</th>
                <th className="px-5 py-3 font-medium">In Stock</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 bg-[#17191c]">
              {filtered.map((item) => (
                <tr key={item.sku} className="hover:bg-white/5">
                  {editingSku === item.sku ? (
                    <>
                      <td className="px-5 py-3 font-mono text-xs text-slate-400">{item.sku}</td>
                      <td className="px-5 py-3">
                        <input
                          type="text"
                          aria-label={`Name for ${item.sku}`}
                          value={editForm.name}
                          onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                          className="w-full rounded-lg border border-white/10 bg-[#161719] px-2 py-1 text-sm text-white"
                        />
                      </td>
                      <td className="px-5 py-3 text-slate-300">{item.supplier ?? '—'}</td>
                      <td className="px-5 py-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="—"
                          aria-label={`List price for ${item.sku}`}
                          value={editForm.list_price}
                          onChange={(e) => setEditForm((f) => ({ ...f, list_price: e.target.value }))}
                          className="w-24 rounded-lg border border-white/10 bg-[#161719] px-2 py-1 text-sm text-white"
                        />
                      </td>
                      <td className="px-5 py-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Not set"
                          aria-label={`Estimated sell price for ${item.sku}`}
                          value={editForm.sell_price}
                          onChange={(e) => setEditForm((f) => ({ ...f, sell_price: e.target.value }))}
                          className="w-24 rounded-lg border border-white/10 bg-[#161719] px-2 py-1 text-sm text-white"
                        />
                      </td>
                      <td className="px-5 py-3">
                        <input
                          type="checkbox"
                          checked={editForm.is_visible}
                          onChange={(e) => setEditForm((f) => ({ ...f, is_visible: e.target.checked }))}
                          aria-label="Visible to customers"
                          className="h-4 w-4 accent-[#39FF14]"
                        />
                      </td>
                      <td className="px-5 py-3">
                        <input
                          type="number"
                          min="0"
                          aria-label={`Quantity on hand for ${item.sku}`}
                          value={editForm.quantity_on_hand}
                          onChange={(e) => setEditForm((f) => ({ ...f, quantity_on_hand: parseInt(e.target.value) || 0 }))}
                          className="w-20 rounded-lg border border-white/10 bg-[#161719] px-2 py-1 text-sm text-white"
                        />
                      </td>
                      <td className="px-5 py-3 text-slate-400">{item.status ?? 'active'}</td>
                      <td className="px-5 py-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSave(item.sku)}
                            disabled={saving}
                            className="rounded-lg bg-[#39FF14]/20 px-3 py-1.5 text-xs font-semibold text-[#39FF14] hover:bg-[#39FF14]/30 transition disabled:opacity-60"
                          >
                            {saving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditing}
                            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/20 transition"
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-5 py-3 font-mono text-xs text-slate-400">{item.sku}</td>
                      <td className="px-5 py-3 text-slate-200">{item.name}</td>
                      <td className="px-5 py-3 text-slate-300">{item.supplier ?? '—'}</td>
                      <td className="px-5 py-3 text-slate-300">
                        {item.list_price != null ? formatMoney(item.list_price) : '—'}
                      </td>
                      <td className="px-5 py-3 text-slate-300">
                        {item.sell_price != null ? formatMoney(item.sell_price) : 'Not set'}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                          item.is_visible
                            ? 'bg-[#39FF14]/10 text-[#39FF14] border-[#39FF14]/20'
                            : 'bg-white/5 text-slate-400 border-white/10'
                        }`}>
                          {item.is_visible ? 'Visible' : 'Hidden'}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`font-semibold ${(item.quantity_on_hand ?? 0) > 0 ? 'text-[#39FF14]' : 'text-red-400'}`}>
                          {item.quantity_on_hand ?? 0}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                          item.status === 'archived'
                            ? 'bg-red-500/10 text-red-400 border-red-500/20'
                            : 'bg-[#39FF14]/10 text-[#39FF14] border-[#39FF14]/20'
                        }`}>
                          {item.status ?? 'active'}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => startEditing(item)}
                            className="rounded-lg bg-[#007BFF]/20 px-3 py-1.5 text-xs font-semibold text-[#007BFF] hover:bg-[#007BFF]/30 transition"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleStatusToggle(item.sku, item.status)}
                            disabled={togglingSku === item.sku}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                              item.status === 'archived'
                                ? 'bg-[#39FF14]/20 text-[#39FF14] hover:bg-[#39FF14]/30'
                                : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                            }`}
                          >
                            {togglingSku === item.sku
                              ? '…'
                              : item.status === 'archived'
                                ? 'Reactivate'
                                : 'Archive'}
                          </button>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}