'use client';

// Step 5: category cleanup panel for the Catalog Manager tab.
// Lists every raw distributor category with its product count and
// renames/merges one category into another via the admin API
// (audit-logged server-side). Confirmation shows exactly how many
// products move before anything changes.

import { useCallback, useEffect, useState } from 'react';
import type { CategorySummary } from '@/lib/categories';

export function AdminCategoryCleanup({
  onChanged,
}: {
  onChanged: () => Promise<void>;
}) {
  const [summary, setSummary] = useState<CategorySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/catalog/categories');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to load categories');
      }
      setSummary((await res.json()) as CategorySummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const fromCount =
    summary?.categories.find((entry) => entry.category === from)?.count ?? 0;
  const toExists =
    summary?.categories.some((entry) => entry.category === to.trim()) ?? false;
  const canRename =
    from !== '' && to.trim() !== '' && to.trim() !== from && !saving;

  const handleRename = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/catalog/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: to.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to rename category');
      }
      setToast(
        `Moved ${body.updated} product${body.updated === 1 ? '' : 's'} from "${body.from}" to "${body.to}"`
      );
      setTimeout(() => setToast(null), 4000);
      setFrom('');
      setTo('');
      setConfirming(false);
      await load();
      await onChanged();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to rename category');
      setTimeout(() => setToast(null), 4000);
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#1b1d20]/95 shadow-[0_12px_45px_rgba(0,0,0,0.35)]">
      {toast && (
        <div className="fixed right-4 top-4 z-50 rounded-xl border border-[#39FF14]/30 bg-[#1b1d20]/95 px-4 py-3 text-sm text-[#dfffe2] shadow-lg backdrop-blur">
          {toast}
        </div>
      )}

      <div className="border-b border-white/10 px-5 py-4">
        <h2 className="text-lg font-semibold text-white">Category Cleanup</h2>
        <p className="mt-1 text-sm text-slate-400">
          Raw distributor categories with product counts. Rename one category
          into another to merge near-duplicates (for example two spellings of
          the same department). Every rename is audit-logged.
        </p>
      </div>

      <div className="space-y-5 px-5 py-4">
        {loading ? (
          <div className="h-12 animate-pulse rounded-lg bg-white/5" />
        ) : error ? (
          <div className="text-sm text-red-300">
            {error}{' '}
            <button
              type="button"
              onClick={() => void load()}
              className="font-semibold text-[#39FF14] hover:underline"
            >
              Retry
            </button>
          </div>
        ) : summary ? (
          <>
            <p className="text-sm text-slate-400">
              {summary.categories.length} categories across {summary.total}{' '}
              products
              {summary.uncategorized > 0
                ? ` · ${summary.uncategorized} with no category`
                : ''}
              .
            </p>

            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <label className="space-y-1 text-sm">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                  Rename / merge from
                </span>
                <select
                  value={from}
                  onChange={(event) => {
                    setFrom(event.target.value);
                    setConfirming(false);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#161719] px-3 py-2.5 text-white focus:border-[#39FF14]/40 focus:outline-none"
                >
                  <option value="">Choose a category…</option>
                  {summary.categories.map((entry) => (
                    <option key={entry.category} value={entry.category}>
                      {entry.category} ({entry.count})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                  Into (existing merges, new renames)
                </span>
                <input
                  value={to}
                  onChange={(event) => {
                    setTo(event.target.value);
                    setConfirming(false);
                  }}
                  list="gcore-category-names"
                  placeholder="e.g. Flags & Poles"
                  className="w-full rounded-xl border border-white/10 bg-[#161719] px-3 py-2.5 text-white placeholder:text-slate-500 focus:border-[#39FF14]/40 focus:outline-none"
                />
                <datalist id="gcore-category-names">
                  {summary.categories.map((entry) => (
                    <option key={entry.category} value={entry.category} />
                  ))}
                </datalist>
              </label>

              <button
                type="button"
                disabled={!canRename}
                onClick={() => setConfirming(true)}
                className="rounded-xl bg-[#39FF14] px-5 py-2.5 text-sm font-bold text-[#101210] transition hover:bg-[#2fda0d] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Rename
              </button>
            </div>

            {confirming && canRename && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                <p>
                  Move {fromCount} product{fromCount === 1 ? '' : 's'} from{' '}
                  <strong>&ldquo;{from}&rdquo;</strong> to{' '}
                  <strong>&ldquo;{to.trim()}&rdquo;</strong>
                  {toExists
                    ? ' — merging into the existing category. The old name disappears.'
                    : ' — renaming the category.'}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRename()}
                    className="rounded-full bg-[#39FF14] px-4 py-2 text-sm font-bold text-[#101210] transition hover:bg-[#2fda0d] disabled:opacity-50"
                  >
                    {saving ? 'Renaming…' : 'Yes, rename'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirming(false)}
                    className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto rounded-xl border border-white/10">
              <table className="min-w-full divide-y divide-white/10 text-left text-sm">
                <thead className="bg-white/5 text-slate-300">
                  <tr>
                    <th className="px-4 py-2 font-medium">Category</th>
                    <th className="px-4 py-2 text-right font-medium">Products</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-300">
                  {summary.categories.map((entry) => (
                    <tr key={entry.category}>
                      <td className="px-4 py-2">{entry.category}</td>
                      <td className="px-4 py-2 text-right">{entry.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
