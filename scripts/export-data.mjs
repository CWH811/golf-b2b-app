#!/usr/bin/env node
// Read-only data export for backups (see docs/backup-runbook.md).
//
// Usage (key via read -s so it never lands in shell history —
// see the runbook):
//   read -rs SUPABASE_SERVICE_ROLE_KEY; export SUPABASE_SERVICE_ROLE_KEY
//   SUPABASE_URL=https://<project>.supabase.co \
//   node scripts/export-data.mjs [--out <dir>] [--format json|csv|both]
//                                [--tables products,orders,...]
//
// The service-role key is required for a complete export: the
// anon key is RLS-limited (hidden products, other customers'
// orders/profiles, and admin tables would silently export as
// empty/partial). This script only ever issues GET requests to
// PostgREST, never prints the key, and writes timestamped files
// under --out (default ./backups/<timestamp>/, gitignored) with
// owner-only permissions (dir 0o700, files 0o600).
// Treat the output as sensitive: it contains customer emails,
// phone numbers, and order history. Store it somewhere private,
// never commit it.
//
// Completeness: each table is paged with Prefer: count=exact
// and a stable primary-key order, looping until the
// Content-Range total is reached; a row-count mismatch (or a
// total that changes mid-export) fails the run instead of
// writing a silently truncated backup.

import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_TABLES = [
  'products',
  'product_list_prices',
  'profiles',
  'organizations',
  'org_pricing',
  'orders',
  'order_items',
  'order_notifications',
  'account_notifications',
  'golf_cart_fleet',
  'admin_users',
  'admin_audit_log',
  'stock_decrements',
];

// Stable paging order per table: its primary key (from the
// migrations), so concurrent inserts/updates cannot make a row
// appear twice or fall between pages. Unknown tables fall back
// to created_at,id.
export const TABLE_ORDER = {
  products: 'sku.asc',
  product_list_prices: 'sku.asc',
  profiles: 'user_id.asc',
  organizations: 'id.asc',
  org_pricing: 'organization_id.asc,sku.asc',
  orders: 'id.asc',
  order_items: 'id.asc',
  order_notifications: 'id.asc',
  account_notifications: 'id.asc',
  golf_cart_fleet: 'id.asc',
  admin_users: 'user_id.asc',
  admin_audit_log: 'id.asc',
  stock_decrements: 'order_item_id.asc',
};

const PAGE_SIZE = 1000;

// Table names become URL path segments and output filenames:
// only plain lowercase identifiers are accepted.
const TABLE_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;

export function validateTableNames(tables) {
  const seen = new Set();
  for (const table of tables) {
    if (!TABLE_NAME_PATTERN.test(table)) {
      throw new Error(
        `Invalid table name: ${JSON.stringify(table)} ` +
          '(expected a lowercase identifier like "orders")'
      );
    }
    seen.add(table);
  }
  return [...seen];
}

export function parseArgs(argv) {
  const args = { format: 'both', out: null, tables: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') args.out = argv[++i];
    else if (arg === '--format') args.format = argv[++i];
    else if (arg === '--tables') {
      const value = argv[++i];
      args.tables = value
        ? validateTableNames(
            value.split(',').map((t) => t.trim()).filter(Boolean)
          )
        : null;
      if (!args.tables?.length) {
        throw new Error('--tables needs at least one table name');
      }
    } else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (args.out !== null && !args.out) {
    throw new Error('--out needs a directory');
  }
  if (!['json', 'csv', 'both'].includes(args.format)) {
    throw new Error('--format must be json, csv, or both');
  }
  return args;
}

// Spreadsheet formula injection: a string cell starting with
// =, +, -, @, |, % (or whitespace then one of those, or a
// leading tab/CR) can execute as a formula when the CSV is
// opened. Prefix such strings with a single quote, which
// spreadsheet apps render as a text marker. Numbers are left
// alone so negative amounts stay numeric.
const FORMULA_LEAD = /^[\t\r]|^\s*[=+\-@|%]/;

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  let text =
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (typeof value === 'string' && FORMULA_LEAD.test(text)) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows) {
  if (rows.length === 0) return '';
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const lines = [columns.map((column) => csvEscape(column)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((column) => csvEscape(row[column])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Parse a Content-Range total: "0-999/3093" -> 3093, "* /0" -> 0. */
export function parseContentRangeTotal(header) {
  if (!header) return null;
  const match = /\/(\d+)\s*$/.exec(header);
  return match ? Number(match[1]) : null;
}

export async function exportTable(baseUrl, key, table, fetchFn = fetch) {
  const order = TABLE_ORDER[table] ?? 'created_at.asc,id.asc';
  const rows = [];
  let total = null;
  for (let from = 0; ; from += PAGE_SIZE) {
    const response = await fetchFn(
      `${baseUrl}/rest/v1/${encodeURIComponent(table)}` +
        `?select=*&order=${encodeURIComponent(order)}`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          Range: `${from}-${from + PAGE_SIZE - 1}`,
          'Range-Unit': 'items',
          Prefer: 'count=exact',
        },
      }
    );
    if (response.status === 416) {
      // Range not satisfiable: `from` is at/past the end (exact
      // page multiple, or an empty table). Content-Range
      // carries the total ("*/N") for the final count check.
      const rangeTotal = parseContentRangeTotal(
        response.headers.get('content-range')
      );
      if (rangeTotal !== null) {
        if (total !== null && rangeTotal !== total) {
          throw new Error(
            `${table}: row count changed during export ` +
              `(${total} -> ${rangeTotal}); re-run the export`
          );
        }
        total = rangeTotal;
      }
      break;
    }
    if (response.status === 404 || response.status === 400) {
      // Table does not exist yet (migration pending): skip, do
      // not fail the whole backup.
      const detail = await response.text().catch(() => '');
      if (/does not exist|Could not find the table|PGRST205|42P01/i.test(detail)) {
        return { rows: null, skipped: 'table does not exist yet' };
      }
      throw new Error(`${table}: HTTP ${response.status} ${detail.slice(0, 200)}`);
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`${table}: HTTP ${response.status} ${detail.slice(0, 200)}`);
    }
    const rangeTotal = parseContentRangeTotal(
      response.headers.get('content-range')
    );
    if (rangeTotal !== null) {
      if (total !== null && rangeTotal !== total) {
        throw new Error(
          `${table}: row count changed during export ` +
            `(${total} -> ${rangeTotal}); re-run the export`
        );
      }
      total = rangeTotal;
    }
    const page = await response.json();
    if (!Array.isArray(page)) {
      throw new Error(`${table}: unexpected response shape`);
    }
    rows.push(...page);
    if (total !== null) {
      if (rows.length >= total) break;
      if (page.length === 0) {
        throw new Error(
          `${table}: export incomplete — got ${rows.length} of ${total} rows`
        );
      }
    } else if (page.length < PAGE_SIZE) {
      // No exact count in the response (should not happen with
      // Prefer: count=exact): fall back to short-page = end.
      break;
    }
  }
  if (total !== null && rows.length !== total) {
    throw new Error(
      `${table}: row count mismatch — exported ${rows.length}, ` +
        `database reports ${total}; re-run the export`
    );
  }
  return { rows, skipped: null };
}

async function writePrivateFile(path, contents) {
  await writeFile(path, contents, { mode: 0o600 });
  // mode only applies on creation; tighten pre-existing files too.
  await chmod(path, 0o600);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/export-data.mjs [--out <dir>] [--format json|csv|both] [--tables a,b]'
    );
    return;
  }

  const baseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!baseUrl) {
    console.error('Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL).');
    process.exitCode = 1;
    return;
  }
  if (!key) {
    console.error(
      'Missing SUPABASE_SERVICE_ROLE_KEY. A complete export needs the ' +
        'service-role key (Supabase dashboard -> Settings -> API); the ' +
        'anon key is RLS-limited and would export partial data silently. ' +
        'Never commit or share the service-role key.'
    );
    process.exitCode = 1;
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = args.out || join('backups', stamp);
  await mkdir(outDir, { recursive: true, mode: 0o700 });
  // mode only applies on creation; tighten a pre-existing dir too.
  await chmod(outDir, 0o700);

  const tables = args.tables?.length ? args.tables : DEFAULT_TABLES;
  const manifest = {
    exportedAt: new Date().toISOString(),
    source: new URL(baseUrl).host,
    tables: {},
  };

  for (const table of tables) {
    const { rows, skipped } = await exportTable(baseUrl, key, table);
    if (skipped) {
      console.log(`${table}: skipped (${skipped})`);
      manifest.tables[table] = { skipped };
      continue;
    }
    if (args.format === 'json' || args.format === 'both') {
      await writePrivateFile(
        join(outDir, `${table}.json`),
        `${JSON.stringify(rows, null, 2)}\n`
      );
    }
    if (args.format === 'csv' || args.format === 'both') {
      await writePrivateFile(join(outDir, `${table}.csv`), toCsv(rows));
    }
    console.log(`${table}: ${rows.length} rows`);
    manifest.tables[table] = { rows: rows.length };
  }

  await writePrivateFile(
    join(outDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  console.log(`Done. Export written to ${outDir}`);
  console.log(
    'Contains customer data: store privately, never commit to git.'
  );
}

const invokedDirectly =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Export failed');
    process.exitCode = 1;
  });
}
