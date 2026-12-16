'use client';

// Step 2 admin import preview: choosing a CSV/JSON catalog file
// parses and validates it locally first (same rules as the server,
// lib/catalog) and shows counts, errors, warnings, and a row
// preview. Nothing is written until the admin clicks Import, and
// the server re-validates before upserting. Distributor files
// carry list prices only, so products load hidden until the
// customer-facing estimate (= list price, no markup) is set.

import { useState } from 'react';
import { ADMIN_ESTIMATE_PRICE_LABEL } from '@/lib/pricing';
import {
  catalogRowsFromJson,
  parseCatalogCsv,
  validateCatalogRows,
  type CatalogValidationResult,
} from '@/lib/catalog';

type ImportPreviewProps = {
  onImported: () => Promise<void>;
  /** SKUs currently visible to customers, to flag overwrite risk. */
  visibleSkus?: string[];
};

const PREVIEW_ROWS = 15;
const PREVIEW_ISSUES = 20;

export function AdminImportPreview({ onImported, visibleSkus = [] }: ImportPreviewProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<CatalogValidationResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileName(file.name);
    setMessage(null);
    setParseError(null);
    setPreview(null);
    try {
      const text = await file.text();
      const rawRows = file.name.toLowerCase().endsWith('.json')
        ? catalogRowsFromJson(JSON.parse(text))
        : parseCatalogCsv(text);
      if (rawRows.length === 0) {
        setParseError('No catalog rows found in that file. Expected a CSV with a header row or a JSON array.');
        return;
      }
      setPreview(validateCatalogRows(rawRows));
    } catch {
      setParseError('Could not parse that file. Check it is valid CSV or JSON.');
    }
  };

  const handleImport = async () => {
    if (!preview || preview.valid.length === 0) return;
    setImporting(true);
    setMessage(null);
    try {
      const response = await fetch('/api/admin/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: preview.valid }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Catalog import failed');
      }
      setMessage(
        `Imported ${data.imported ?? 0} catalog rows` +
          (data.rejected ? `, ${data.rejected} rejected by the server` : '') +
          '. Imported products stay hidden until an estimate (list) price is set and they are made visible.'
      );
      setPreview(null);
      setFileName(null);
      await onImported();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Catalog import failed');
    } finally {
      setImporting(false);
    }
  };

  const hiddenCount = preview?.valid.filter((row) => row.is_visible !== true).length ?? 0;
  const visibleOverlap =
    preview?.valid.filter((row) => visibleSkus.includes(row.sku)).length ?? 0;
  const hidingOverlap =
    preview?.valid.filter(
      (row) => visibleSkus.includes(row.sku) && row.is_visible === false
    ).length ?? 0;

  return (
    <div className="rounded-2xl border border-dashed border-[#007BFF]/40 bg-[#007BFF]/10 p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[#39FF14]">Upload Catalog</p>
      <h3 className="mt-3 text-xl font-semibold text-white">Bulk import with preview</h3>
      <p className="mt-2 text-sm text-slate-400">
        Choose a CSV or JSON catalog file to preview and validate it before anything is
        written. Distributor list prices load hidden — set the estimate (list) price
        per product before customers can see it.
      </p>
      <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#161719] px-4 py-8 text-center text-sm text-slate-300 transition hover:border-[#39FF14]/40 hover:text-white">
        <span className="text-lg font-semibold text-white">
          {fileName ?? 'Choose a catalog file'}
        </span>
        <span className="mt-2 text-slate-400">CSV or JSON • preview before import</span>
        <input type="file" accept=".csv,.json" aria-label="Choose catalog CSV or JSON file" className="sr-only" onChange={handleFile} />
      </label>

      {parseError && <p className="mt-4 text-sm text-red-400">{parseError}</p>}
      {message && <p className="mt-4 text-sm text-slate-300">{message}</p>}

      {preview && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-white/10 bg-[#161719] px-3 py-3">
              <div className="text-xl font-semibold text-[#39FF14]">{preview.valid.length}</div>
              <div className="text-xs uppercase tracking-wide text-slate-400">Valid rows</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#161719] px-3 py-3">
              <div className="text-xl font-semibold text-red-400">{preview.errors.length}</div>
              <div className="text-xs uppercase tracking-wide text-slate-400">Rejected</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#161719] px-3 py-3">
              <div className="text-xl font-semibold text-amber-300">{preview.warnings.length}</div>
              <div className="text-xs uppercase tracking-wide text-slate-400">Warnings</div>
            </div>
          </div>
          <p className="text-sm text-slate-400">
            {hiddenCount} of {preview.valid.length} valid rows are not flagged visible in this
            file; existing products keep their current visibility unless the file sets it.
          </p>
          {visibleOverlap > 0 && (
            <p className="text-sm text-amber-300">
              {visibleOverlap} row{visibleOverlap === 1 ? '' : 's'} match products currently
              visible to customers
              {hidingOverlap > 0
                ? ` — ${hidingOverlap} of them would be hidden by this file.`
                : ' — their names/prices will be updated where the file specifies them.'}
            </p>
          )}

          {preview.errors.length > 0 && (
            <IssueList title="Rejected rows (not imported)" issues={preview.errors} tone="text-red-400" />
          )}
          {preview.warnings.length > 0 && (
            <IssueList title="Warnings" issues={preview.warnings} tone="text-amber-300" />
          )}

          {preview.valid.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="min-w-full divide-y divide-white/10 text-left text-xs">
                <thead className="bg-white/5 text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-medium">SKU</th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Supplier</th>
                    <th className="px-3 py-2 font-medium">List</th>
                    <th className="px-3 py-2 font-medium">{ADMIN_ESTIMATE_PRICE_LABEL}</th>
                    <th className="px-3 py-2 font-medium">Visible</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 bg-[#17191c]">
                  {preview.valid.slice(0, PREVIEW_ROWS).map((row) => (
                    <tr key={row.sku}>
                      <td className="px-3 py-2 font-mono text-slate-400">{row.sku}</td>
                      <td className="px-3 py-2 text-slate-200">{row.name}</td>
                      <td className="px-3 py-2 text-slate-300">{row.supplier ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-300">
                        {row.list_price !== null ? `$${row.list_price.toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {row.sell_price !== null ? `$${row.sell_price.toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-300">
                        {row.is_visible === null ? 'Unchanged' : row.is_visible ? 'Yes' : 'Hidden'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.valid.length > PREVIEW_ROWS && (
                <p className="bg-[#17191c] px-3 py-2 text-xs text-slate-500">
                  …and {preview.valid.length - PREVIEW_ROWS} more rows
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={importing || preview.valid.length === 0}
            onClick={() => void handleImport()}
            className="w-full rounded-xl bg-[#39FF14] px-4 py-3 text-sm font-semibold text-[#101210] transition hover:bg-[#2edb0d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {importing
              ? 'Importing…'
              : `Import ${preview.valid.length} valid rows`}
          </button>
        </div>
      )}
    </div>
  );
}

function IssueList({
  title,
  issues,
  tone,
}: {
  title: string;
  issues: { row: number; sku: string | null; message: string }[];
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#161719] px-4 py-3">
      <p className={`text-xs font-semibold uppercase tracking-wide ${tone}`}>{title}</p>
      <ul className="mt-2 space-y-1 text-xs text-slate-300">
        {issues.slice(0, PREVIEW_ISSUES).map((issue, index) => (
          <li key={`${issue.row}-${index}`}>
            Row {issue.row}
            {issue.sku ? ` (${issue.sku})` : ''}: {issue.message}
          </li>
        ))}
        {issues.length > PREVIEW_ISSUES && (
          <li className="text-slate-500">…and {issues.length - PREVIEW_ISSUES} more</li>
        )}
      </ul>
    </div>
  );
}
