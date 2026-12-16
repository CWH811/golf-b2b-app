# GCore backup / export runbook

What to back up, how, and how a restore would work. No paid
services: exports are plain files you store privately.

## What exists where

| Asset | Where | Backup |
| --- | --- | --- |
| Code | GitHub `CWH811/golf-b2b-app` | Git itself; tag before risky changes (snapshot rule) |
| Database | Supabase (products, profiles, orders, …) | `scripts/export-data.mjs` below; also Supabase dashboard backups if the plan includes them |
| Env vars | Vercel project settings | Keep a private note of names (not values in git): see `.env.example` |
| DNS | Domain registrar / DNS host for gcoregolf.com | Screenshot/export DNS records before changing them (email setup touches DNS) |

## Export the database (read-only)

You need the **service-role key** for a complete export. The
anon/publishable key is RLS-limited: hidden products, other
customers' orders and profiles, and admin tables would export
empty or partial without any error. Get the key from Supabase
dashboard → Project Settings → API Keys → `service_role`.
It bypasses RLS — treat it like a password, never commit it,
never put it in the app or in Vercel (the app does not use it).

```bash
cd golf-b2b-app
# Paste the key at the silent prompt: read -s keeps it out of
# shell history and off the screen (never put it inline in a
# command, where history/process lists would retain it).
read -rs SUPABASE_SERVICE_ROLE_KEY; export SUPABASE_SERVICE_ROLE_KEY
SUPABASE_URL=https://<project-ref>.supabase.co \
node scripts/export-data.mjs
unset SUPABASE_SERVICE_ROLE_KEY
```

- Writes `backups/<timestamp>/` with one JSON + one CSV per
  table plus `manifest.json` (row counts, source host, time).
- Tables: products, product_list_prices, profiles,
  organizations, org_pricing, orders, order_items,
  order_notifications, account_notifications, golf_cart_fleet,
  admin_users, admin_audit_log, stock_decrements. A table that
  does not exist yet (migration pending) is skipped, not fatal.
- Options: `--format json|csv|both`, `--out <dir>`,
  `--tables products,orders`.
- The script only issues GET requests and never prints the key.
- Completeness is checked, not assumed: tables page in
  primary-key order with an exact row count
  (`Prefer: count=exact` / `Content-Range`), and the run fails
  if the exported count does not match the database total —
  re-run rather than trusting a partial export.
- Output is owner-only: directory `0700`, files `0600`
  (tightened even if the output directory already existed).
- `backups/` is gitignored. The export contains customer names,
  emails, phone numbers, and order history — store it in a
  private location (encrypted drive / private cloud folder),
  not in the repo and not in chat/email.

## When to run it

- Before applying any migration (standing safety-net rule).
- Before bulk catalog imports or category cleanups.
- Weekly during the pilot, or after any day with real orders.
- Keep the last few exports; delete older ones deliberately.

## Restore (outline — rehearse before you need it)

1. Code: `git checkout <tag-or-commit>` and redeploy.
2. Data: exports are row-level JSON/CSV, not a SQL dump.
   Restoring means re-inserting rows table by table in
   dependency order (organizations → profiles → products →
   product_list_prices → orders → order_items → notifications),
   via the Supabase SQL editor or a script using the
   service-role key. Auth users (`auth.users`) are **not** in
   this export; profile rows reference user ids that must exist
   in Auth first.
3. For a full-fidelity restore path, prefer Supabase's own
   database backups / point-in-time recovery if the project
   plan includes them — check Project Settings → Database →
   Backups. This export is the portable, plan-independent copy.

## Verify an export

- `manifest.json` row counts look sane (products in the
  thousands, orders matching the admin panel).
- Open one JSON file and confirm real rows, not `[]` for
  tables that should have data (empty usually means the wrong
  key — anon instead of service-role).
