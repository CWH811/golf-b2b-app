# Admin env reminder

Set these environment variables before production deployment or when you want strict admin-only access:

```env
ADMIN_USER_ID=your-supabase-user-id
ADMIN_EMAIL=your-admin-email@example.com
```

Notes:
- Without them, the app allows authenticated local/dev admin access so the dashboard can be tested.
- In production, keep these values configured to restrict access to the intended admin account.

## Required: register your admin in the database (RLS enforcement)

Migration `20260914203000_secure_rls_policies.sql` replaced the old "any
authenticated user" RLS policies (which let *any* signed-up user read/edit
everyone's orders and products directly via Supabase, bypassing the
owner-only Next.js API) with real owner-scoped and admin-gated policies.

Admin status is now enforced at the database level via an `admin_users`
table, not just the `ADMIN_USER_ID`/`ADMIN_EMAIL` env vars. After applying
the migration, run this once in the Supabase SQL editor (or via the CLI)
for every account that should have admin (catalog/order-management) write
access:

```sql
insert into public.admin_users (user_id) values ('<ADMIN_USER_ID>');
```

Without this step, the admin dashboard's catalog edits, bulk imports, and
order status updates will be rejected at the database level even when the
app-layer `ADMIN_USER_ID`/`ADMIN_EMAIL` check passes. This also applies to
local/dev Supabase projects — the previous "any authenticated user is admin
in dev" convenience no longer bypasses RLS, so add your dev/test user to
`admin_users` too if you need admin access locally.

## Custom domain: gcoregolf.com (hosted on Hostinger)

The app reads its canonical URL from `NEXT_PUBLIC_SITE_URL` (see `lib/site.ts`), defaulting to `https://gcoregolf.com` (apex).

1. In Vercel: Project Settings → Domains → add `gcoregolf.com` (apex, canonical) and `www.gcoregolf.com` redirecting to it.
2. In Hostinger DNS for `gcoregolf.com`, add the records Vercel shows you, typically:
   - `CNAME` `www` → `cname.vercel-dns.com`
   - `A` `@` → `76.76.21.21` (or the apex value Vercel displays — use whatever Vercel's domain screen shows, it can change)
3. Set `NEXT_PUBLIC_SITE_URL=https://gcoregolf.com` in Vercel Project Settings → Environment Variables.
4. Redeploy after DNS propagates (can take a few minutes to a few hours).

## GoHighLevel CRM integration

GCore syncs accounts and orders to GoHighLevel (see `lib/gohighlevel.ts`):

- **Signup** (pending profile, via `/api/notifications/signup-request`):
  contact upsert, tags `GCore Signup` + `GCore Pending Approval`,
  `approval_status=pending`.
- **Admin approval decision** (`/api/admin/customers`): exactly one of
  `GCore Pending Approval` / `GCore Approved` / `GCore Disabled` remains,
  `approval_status` custom field mirrors the profile.
- **Login** (`/api/crm/sync-contact`): `GCore Login` tag (own email only).
- **Order placed / reorder** (`/api/order`, `/api/orders/[id]/reorder`):
  contact (`GCore Order`, `GCore Customer`, last-order fields, dormant tag
  cleared) + pipeline opportunity `GCore Order <orderNumber>` at the
  Received stage, monetary value = catalog **estimate** total, PO number
  in `po_number`.
- **Fulfillment transitions** (`/api/admin/orders/[id]`): opportunity moves
  Received -> Confirmed -> Shipped -> Invoiced -> Delivered (Delivered =
  won, Cancelled = lost), monetary value becomes the admin-confirmed
  final total, and carrier/tracking/invoice custom fields are refreshed.
  Opportunity sync is idempotent per order number (search-then-update;
  a failed search never creates a duplicate). Admin transitions touch
  the opportunity and the `GCore Order: <status>` tag **only** — they
  never re-stamp `last_order_at`/last-order fields or clear
  `GCore Dormant` (the order being worked may not be the latest).
  If an admin clears the final total, tracking, or invoice fields,
  the sync sends explicit empty-string clears for them and the
  monetary value falls back to the estimate total; if GoHighLevel
  rejects empty-string clears (400/422), the sync retries once
  without them so the stage still moves (logged as
  `ghl.opportunity_clear_fields_rejected`) and the cleared values
  may need manual removal in GoHighLevel.
- **Reorder/dormant**: ordering (placement/reorder only) clears
  `GCore Dormant` and stamps `last_order_at`. Tagging dormant
  customers needs a scheduler — use a GoHighLevel workflow
  (inactivity/last-order-date trigger adding `GCore Dormant`); no
  cron is built into the app.

Known limits / races:

- **Concurrent-sync race**: search-then-create is not atomic. Two
  syncs for the same order running at the same moment (e.g.
  placement sync plus an immediate admin save, or a double save)
  can both miss the existing opportunity and create duplicates.
  The create call is never blind-retried on ambiguous failures
  (5xx/network/timeout — only 429 retries), which removes the
  retry-driven duplicates; a true simultaneous race can still
  duplicate, in which case later syncs update the first match
  and the extra opportunity should be merged/deleted by hand.
- The idempotency search lists the contact's opportunities in the
  pipeline with `limit=100` and matches locally (by name or the
  `gcore_order_number` field). A contact with more than 100
  opportunities in the pipeline could push an old order's record
  out of the window; re-syncing that old order could then create
  a duplicate.
- **Deprecated search endpoint**: the sync uses
  `GET /opportunities/search` with the pinned `Version: 2021-07-28`
  header. That endpoint is deprecated in newer API versions —
  before bumping the API version in `lib/gohighlevel.ts`, migrate
  the search to the then-current opportunity-search endpoint and
  re-verify its parameters and response shape against
  `matchOpportunity`.

Sync runs after the response (`lib/gohighlevel-schedule.ts`), failures are
logged (`ghl.*` structured logs) and never block signup/checkout/admin.
**Without the keys below, CRM sync silently no-ops** — current behavior
is preserved exactly. Partial config degrades in steps: keys without a
pipeline ID = contacts/tags only; pipeline without a stage ID =
opportunity created/updated without moving that stage.

### 1. Create the Private Integration token + get the Location ID

1. In the GoHighLevel **sub-account** (location) for GCore:
   Settings -> Private Integrations -> Create new integration, name it
   e.g. `GCore`.
2. Scopes needed: `contacts.readonly`, `contacts.write`,
   `opportunities.readonly`, `opportunities.write`. (Read scopes are
   required for the opportunity idempotency search.)
3. Copy the token (shown once; starts with `pit-`) — that is
   `GOHIGHLEVEL_API_KEY`. Enter it only in Vercel env settings (secure
   entry), never in chat/code. Rotate per GoHighLevel guidance.
4. Location ID: Settings -> Business Profile (or the location id in the
   sub-account URL) — that is `GOHIGHLEVEL_LOCATION_ID`.

### 2. Pipeline + stages (IDs from the GoHighLevel UI)

Create a pipeline (e.g. `GCore Orders`) with stages **Received,
Confirmed, Shipped, Invoiced, Delivered** (optional: Cancelled).
Pipeline/stage IDs are not shown plainly in every UI screen; get them
from the pipeline settings URL, or via the API once the token exists:
`GET https://services.leadconnectorhq.com/opportunities/pipelines?locationId=<LOCATION_ID>`
with headers `Authorization: Bearer <token>` and `Version: 2021-07-28`.

Also enable **allow duplicate opportunities** for the location
(Settings -> Opportunities / pipeline settings): repeat customers need
one opportunity per order in the same pipeline; without it GoHighLevel
may reject/move the existing opportunity instead.

Conversely, **duplicate contacts must be OFF** (plan §11.6): check the
location's duplicate-contact/dedupe setting and make sure contacts
dedupe on email — i.e. "allow duplicate contacts" disabled. The sync
upserts contacts by email and attaches tags/opportunities to the
returned contact; if duplicate contacts are allowed, repeat
signups/orders for the same email can create split duplicate
contacts, with tags and opportunities scattered across them. Verify
before enabling: run a test signup/order twice with the same email
and confirm exactly one contact exists afterwards.

### 3. Custom fields to create in GoHighLevel

Settings -> Custom Fields. Contact fields (unique key `contact.<key>`):
`approval_status` (text), `company_name` (text),
`last_order_number` (text), `last_order_status` (text),
`last_order_estimate_total` (number/monetary),
`last_order_final_total` (number/monetary), `last_order_at`
(**date** — the app sends date-only `YYYY-MM-DD`, stamped only at
order placement/reorder; do not create it as text, and do not
expect a timestamp).

Opportunity fields (key as listed): `gcore_order_number` (text),
`po_number` (text), `order_status` (text), `estimate_total`
(number/monetary), `final_total` (number/monetary), `carrier` (text),
`tracking_number` (text), `invoice_number` (text), `invoice_amount`
(number/monetary), `invoice_terms` (text), `organization_name` (text).

Missing fields do not break sync: opportunity values for unknown fields
are ignored by the API, and a contact upsert rejected for unknown
fields is retried once without them (logged as
`ghl.contact_custom_fields_rejected`).

### 4. Environment variables (Vercel Project Settings -> Environment Variables)

```env
GOHIGHLEVEL_API_KEY=pit-...            # Private Integration token (step 1)
GOHIGHLEVEL_LOCATION_ID=...            # sub-account/location id (step 1)
GOHIGHLEVEL_PIPELINE_ID=...            # GCore Orders pipeline (step 2)
GOHIGHLEVEL_STAGE_RECEIVED=...
GOHIGHLEVEL_STAGE_CONFIRMED=...
GOHIGHLEVEL_STAGE_SHIPPED=...
GOHIGHLEVEL_STAGE_INVOICED=...
GOHIGHLEVEL_STAGE_DELIVERED=...
GOHIGHLEVEL_STAGE_CANCELLED=...        # optional
# Optional tuning (defaults shown):
# GOHIGHLEVEL_TIMEOUT_MS=8000
# GOHIGHLEVEL_RETRY_BASE_MS=300
# GOHIGHLEVEL_API_BASE=https://services.leadconnectorhq.com
```

Redeploy after setting them, then verify with a test signup + test
order: contact/tags in GoHighLevel, one opportunity at Received, stage
moves on admin transitions, and no duplicate opportunity when the same
order transition is saved twice. The API route `/api/crm/sync-contact`
remains login-only (own email, fixed login tag) — order/signup tags
cannot be spoofed through it.
