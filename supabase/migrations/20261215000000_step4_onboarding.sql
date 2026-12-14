-- ============================================================
-- Step 4 onboarding + auth completion (approval-based signup)
--
-- DO NOT APPLY without Colin's approval. Built locally 2026-12-13
-- on branch steps3-5 (Colin approved Steps 3-5 fully that day);
-- production is unchanged until Colin approves applying this
-- migration and deploying the matching code. Apply order:
-- Step 3 migration, then this migration, then deploy code, THEN
-- flip the Supabase Auth dashboard toggles (below) — never open
-- sign-ups before approval gating is live.
--
-- Prerequisites: Step 1 (is_admin(), admin-only org policies),
-- Step 2 (products.sell_price/is_visible), Step 3 (create_order +
-- assert_can_order seam) applied.
--
-- Dashboard steps at deploy (parent/Colin, not SQL):
--   1. Supabase Auth -> "Allow new users to sign up": ON (it was
--      turned OFF in Step 1; approval gating replaces the closure).
--   2. Email confirmation: keep ON (recommended). Signup then
--      requires confirming the email before first sign-in; the
--      account is still 'pending' until an admin approves it.
--      If confirmation is OFF, signup returns a session and the
--      app routes straight to the pending-approval screen.
--   3. Auth redirect URL allowlist must include:
--        https://www.gcoregolf.com/reset-password
--        https://www.gcoregolf.com/login
--      (plus the apex gcoregolf.com equivalents if that host is
--      used, and http://localhost:3000/reset-password +
--      /login for local dev). Password-reset and signup-confirm
--      emails link to those paths; Supabase refuses redirects
--      that are not allowlisted.
--
-- Defaults (Colin's blanket Steps 3-5 approval, 2026-12-13):
--   * Approval-based signup capturing name, course/company, phone.
--     New accounts are 'pending': they cannot scan (API-level
--     is_approved() check) or order (assert_can_order), but MAY
--     browse the visible catalog at public sell prices meanwhile.
--   * Admins approve/disable/re-enable and assign organizations
--     from the admin Customers tab; every action is audit-logged.
--   * org_pricing overrides apply server-side inside create_order
--     when a row exists for the caller's organization + SKU; the
--     product must still be visible + sell-priced + non-archived,
--     and price_at_purchase records the price actually charged.
--   * Existing users backfilled as approved: Colin
--     (arrowheadcolin@gmail.com, admin) and the test account
--     (harsheygolf@gmail.com) for the Step 5 dress rehearsal.
--     Any other pre-existing auth user backfills as pending.
--
-- organizations / org_pricing schema note: production verified
-- 2026-12-13 (information_schema): organizations(id uuid NOT
-- NULL, name text NOT NULL, created_at NOT NULL, 1 row);
-- org_pricing(org_id uuid NOT NULL, sku text NOT NULL,
-- custom_price numeric NOT NULL, 0 rows); orders.org_id uuid.
-- Column defaults were not verified, so this migration sets
-- id/created_at defaults defensively and relaxes NOT NULL on
-- the legacy org_id/custom_price columns. The canonicalization
--   organizations(id uuid, name text, created_at, updated_at)
--   org_pricing(organization_id uuid, sku text, price numeric,
--               created_at, updated_at, unique(org, sku))
-- creating them if absent, adding missing canonical columns, and
-- backfilling from plausible legacy aliases (org_id ->
-- organization_id, product_sku -> sku, custom_price -> price,
-- org_name -> name). A guard at the top ABORTS the migration if
-- organizations.id is not uuid or if either table has a legacy
-- NOT NULL column without a default that this migration does not
-- know how to fill — reconcile that schema first rather than
-- silently breaking admin inserts. Before applying, verify with:
--   select table_name, column_name, data_type, is_nullable,
--          column_default
--   from information_schema.columns
--   where table_schema = 'public'
--     and table_name in ('organizations', 'org_pricing', 'orders')
--   order by table_name, ordinal_position;
-- (orders.org_id is likewise production-only; assumed uuid.)
--
-- Idempotent: safe to re-run. Tables/columns/indexes use
-- IF NOT EXISTS, functions are CREATE OR REPLACE, policies and
-- triggers are dropped before recreation, and backfills only fill
-- missing rows/values. Re-running never changes an existing
-- profile's approval_status, so an admin decision to disable or
-- un-approve an account (including the two named accounts) is
-- preserved.
--
-- Rollback (manual, if ever needed — back up profiles first, per
-- Colin's safety-net rule):
--   -- 1. Restore the Step 3 assert_can_order (auth-only) and
--   --    create_order bodies from
--   --    supabase/migrations/20261214000000_step3_ordering.sql
--   --    (git history has the exact text), which also removes
--   --    org pricing + orders.org_id stamping.
--   drop trigger if exists on_auth_user_created on auth.users;
--   drop function if exists public.handle_new_user();
--   drop trigger if exists profiles_guard on public.profiles;
--   drop function if exists public.profiles_guard();
--   drop function if exists public.is_approved();
--   drop table if exists public.profiles;
--   -- 2. Restore admin-only org reads (Step 1 policies):
--   drop policy if exists "Members read own organization" on public.organizations;
--   drop policy if exists "Members read own org pricing" on public.org_pricing;
--   create policy "Admins can read organizations"
--     on public.organizations for select to authenticated
--     using (public.is_admin());
--   create policy "Admins can read org pricing"
--     on public.org_pricing for select to authenticated
--     using (public.is_admin());
--   -- 3. Audit log: only revert if no customer/organization
--   --    entries exist yet, else the constraint add will fail:
--   alter table public.admin_audit_log
--     drop constraint if exists admin_audit_log_entity_type_check;
--   alter table public.admin_audit_log
--     add constraint admin_audit_log_entity_type_check
--     check (entity_type in ('product', 'order', 'golf_cart'));
--   -- 4. Turn "Allow new users to sign up" back OFF in the
--   --    Supabase Auth dashboard.
--   Canonical org columns added by this migration are left in
--   place on rollback (harmless; dropping them could destroy
--   org pricing data).
-- ============================================================

-- ─────────────────────────────────────────────
-- 0. GUARD: refuse to canonicalize an incompatible legacy
-- organizations/org_pricing schema (see header note).
-- ─────────────────────────────────────────────
do $$
declare
  v_id_type text;
  v_unknown text;
  v_bad_types text;
begin
  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'organizations'
    and column_name = 'id';
  if v_id_type is not null and v_id_type <> 'uuid' then
    raise exception
      'Step 4 aborted: organizations.id is %, expected uuid. Reconcile the organizations schema before applying.',
      v_id_type;
  end if;

  -- Canonical/alias columns must have compatible types, or the
  -- backfills and create_order comparisons fail at runtime
  -- (plpgsql bodies are not type-checked at creation).
  select string_agg(
           table_name || '.' || column_name || ' (' || data_type || ')', ', '
         )
    into v_bad_types
  from information_schema.columns
  where table_schema = 'public'
    and (
      (table_name = 'organizations'
        and column_name in ('name', 'org_name')
        and data_type not in ('text', 'character varying', 'character'))
      or (table_name = 'org_pricing'
        and column_name in ('organization_id', 'org_id')
        and data_type <> 'uuid')
      or (table_name = 'org_pricing'
        and column_name in ('sku', 'product_sku')
        and data_type not in ('text', 'character varying', 'character'))
      or (table_name = 'org_pricing'
        and column_name in ('price', 'custom_price')
        and data_type not in (
          'numeric', 'double precision', 'real',
          'integer', 'bigint', 'smallint'
        ))
      or (table_name = 'orders'
        and column_name = 'org_id'
        and data_type <> 'uuid')
    );
  if v_bad_types is not null then
    raise exception
      'Step 4 aborted: legacy column(s) with incompatible types: %. Reconcile the schema before applying.',
      v_bad_types;
  end if;

  select string_agg(table_name || '.' || column_name, ', ')
    into v_unknown
  from information_schema.columns
  where table_schema = 'public'
    and (
      (table_name = 'organizations'
        and column_name not in ('id', 'name', 'org_name', 'created_at', 'updated_at'))
      or
      (table_name = 'org_pricing'
        and column_name not in (
          'id', 'organization_id', 'org_id', 'sku', 'product_sku',
          'price', 'custom_price', 'created_at', 'updated_at'
        ))
    )
    and is_nullable = 'NO'
    and column_default is null;
  if v_unknown is not null then
    raise exception
      'Step 4 aborted: legacy NOT NULL column(s) without defaults this migration cannot fill: %. Reconcile the schema before applying.',
      v_unknown;
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 1. ORGANIZATIONS + ORG_PRICING: canonical shape.
-- ─────────────────────────────────────────────
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.organizations
  add column if not exists name text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.org_pricing (
  organization_id uuid not null
    references public.organizations (id) on delete cascade,
  sku text not null
    references public.products (sku) on delete cascade,
  price numeric(12,2) not null check (price > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, sku)
);

alter table public.org_pricing
  add column if not exists organization_id uuid,
  add column if not exists sku text,
  add column if not exists price numeric(12,2),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Legacy-table defaults/nullability (production verified
-- 2026-12-13: organizations(id uuid NOT NULL, name text NOT NULL,
-- created_at NOT NULL); org_pricing(org_id uuid NOT NULL, sku
-- text NOT NULL, custom_price numeric NOT NULL); column defaults
-- unverified). The admin create-org insert supplies only name,
-- so id/created_at need defaults; legacy org_id/custom_price
-- must not block future canonical-column inserts.
alter table public.organizations
  alter column id set default gen_random_uuid(),
  alter column created_at set default now();

do $$
declare
  v_pk text;
begin
  -- Production org_pricing has a legacy primary key including
  -- org_id (verified 2026-12-13: drop not null failed with
  -- 42P16). Drop that PK first; the canonical unique index on
  -- (organization_id, sku) created below replaces it.
  select conname into v_pk
  from pg_constraint
  where conrelid = 'public.org_pricing'::regclass
    and contype = 'p'
    and exists (
      select 1 from unnest(conkey) as k(attnum)
      join pg_attribute a
        on a.attrelid = 'public.org_pricing'::regclass
       and a.attnum = k.attnum
      where a.attname = 'org_id'
    );
  if v_pk is not null then
    execute format('alter table public.org_pricing drop constraint %I', v_pk);
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'org_pricing'
      and column_name = 'org_id'
  ) then
    execute 'alter table public.org_pricing alter column org_id drop not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'org_pricing'
      and column_name = 'custom_price'
  ) then
    execute 'alter table public.org_pricing alter column custom_price drop not null';
  end if;
end $$;

-- Backfill canonical columns from plausible legacy aliases, only
-- where those columns actually exist (dynamic SQL).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name = 'org_name'
  ) then
    execute 'update public.organizations set name = org_name where name is null and org_name is not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'org_pricing'
      and column_name = 'org_id'
  ) then
    execute 'update public.org_pricing set organization_id = org_id where organization_id is null and org_id is not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'org_pricing'
      and column_name = 'product_sku'
  ) then
    execute 'update public.org_pricing set sku = product_sku where sku is null and product_sku is not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'org_pricing'
      and column_name = 'custom_price'
  ) then
    execute 'update public.org_pricing set price = custom_price where price is null and custom_price is not null';
  end if;
end $$;

-- Any legacy org_pricing row that still has no canonical
-- organization/sku/price after the alias backfill is unusable and
-- would be silently ignored by create_order; duplicates would
-- make the override ambiguous. Abort loudly instead.
do $$
begin
  if exists (
    select 1 from public.org_pricing
    where organization_id is null or sku is null or price is null
  ) then
    raise exception
      'Step 4 aborted: org_pricing has rows with null organization_id/sku/price after alias backfill. Reconcile or delete those rows before applying.';
  end if;
  if exists (
    select 1 from public.org_pricing
    group by organization_id, sku
    having count(*) > 1
  ) then
    raise exception
      'Step 4 aborted: org_pricing has duplicate (organization_id, sku) rows. Delete the stale duplicates before applying.';
  end if;
end $$;

-- One override price per org + SKU. (On the canonical create-table
-- path the primary key already enforces this; the unique index
-- covers legacy tables created without it. Duplicate legacy rows
-- would fail here loudly — delete the stale duplicates first.)
create unique index if not exists org_pricing_org_sku_key
  on public.org_pricing (organization_id, sku);

-- Price sanity for legacy tables that lacked the check.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'org_pricing_price_positive'
      and conrelid = 'public.org_pricing'::regclass
  ) then
    alter table public.org_pricing
      add constraint org_pricing_price_positive
      check (price is null or price > 0);
  end if;
end $$;

comment on table public.organizations is
  'Customer organizations (golf courses). Members read their own org; admins manage all (Step 4).';
comment on table public.org_pricing is
  'Per-organization price overrides by SKU. Applied server-side in create_order; members read their own org''s rows, admins write (Step 4).';

-- orders.org_id: production-only column, stamped by create_order
-- with the caller''s organization from Step 4 on.
alter table public.orders
  add column if not exists org_id uuid
    references public.organizations (id) on delete set null;

-- ─────────────────────────────────────────────
-- 2. PROFILES: one row per auth user, approval state + org link.
-- email is denormalized from auth.users at signup/backfill so the
-- admin customers view needs no auth-schema access; it is not
-- user-editable (guard trigger below).
-- ─────────────────────────────────────────────
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  phone text,
  company_name text,
  organization_id uuid
    references public.organizations (id) on delete set null,
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_approval_status
  on public.profiles (approval_status, created_at);
create index if not exists idx_profiles_organization
  on public.profiles (organization_id);

-- Length checks matching lib/profile.ts validation.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_full_name_length') then
    alter table public.profiles
      add constraint profiles_full_name_length
      check (full_name is null or char_length(full_name) <= 120);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_company_name_length') then
    alter table public.profiles
      add constraint profiles_company_name_length
      check (company_name is null or char_length(company_name) <= 160);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_phone_length') then
    alter table public.profiles
      add constraint profiles_phone_length
      check (phone is null or char_length(phone) <= 32);
  end if;
end $$;

comment on table public.profiles is
  'Customer profile + approval state (Step 4). Pending/disabled cannot scan or order; catalog browse stays open. Users edit own name/phone/company only — approval_status and organization_id are admin-controlled (guard trigger).';

-- ─────────────────────────────────────────────
-- 3. GUARD TRIGGER: non-admins cannot change protected columns,
-- whatever the client sends. auth.uid() is null for service-role
-- and SQL-editor writes, which stay unrestricted (backfills,
-- support fixes). Also maintains updated_at.
-- ─────────────────────────────────────────────
create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.user_id is distinct from old.user_id
       or new.email is distinct from old.email
       or new.approval_status is distinct from old.approval_status
       or new.organization_id is distinct from old.organization_id then
      raise exception
        'approval_status and organization are managed by GCore admin.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.profiles_guard() from public;
revoke all on function public.profiles_guard() from anon;
revoke all on function public.profiles_guard() from authenticated;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();

-- ─────────────────────────────────────────────
-- 4. PROFILES RLS: read/update own, admins all. Insert is
-- normally the signup trigger (definer, bypasses RLS); the
-- insert policy only lets a signed-in user create their own
-- still-pending, org-less profile as a fallback.
-- ─────────────────────────────────────────────
alter table public.profiles enable row level security;

drop policy if exists "Users read own profile, admins read all" on public.profiles;
create policy "Users read own profile, admins read all"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users create own pending profile, admins create any" on public.profiles;
create policy "Users create own pending profile, admins create any"
  on public.profiles
  for insert
  to authenticated
  with check (
    public.is_admin()
    or (
      auth.uid() = user_id
      and approval_status = 'pending'
      and organization_id is null
      -- The admin customers view displays profiles.email; a
      -- self-created fallback profile must not spoof someone
      -- else's address.
      and (
        email is null
        or lower(email) = lower(auth.jwt() ->> 'email')
      )
    )
  );

drop policy if exists "Users update own profile, admins update all" on public.profiles;
create policy "Users update own profile, admins update all"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins delete profiles" on public.profiles;
create policy "Admins delete profiles"
  on public.profiles
  for delete
  to authenticated
  using (public.is_admin());

revoke all on table public.profiles from public;
revoke all on table public.profiles from anon;
grant select, insert, update, delete on table public.profiles to authenticated;

-- ─────────────────────────────────────────────
-- 5. SIGNUP TRIGGER: create the pending profile from signup
-- metadata (full_name / company_name / phone, as sent by the
-- signup form; name/company accepted as aliases). Truncation
-- keeps hostile metadata from failing the auth insert.
-- ─────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    user_id, email, full_name, phone, company_name, approval_status
  ) values (
    new.id,
    lower(new.email),
    left(nullif(btrim(coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name', ''
    )), ''), 120),
    left(nullif(btrim(coalesce(
      new.raw_user_meta_data ->> 'phone', ''
    )), ''), 32),
    left(nullif(btrim(coalesce(
      new.raw_user_meta_data ->> 'company_name',
      new.raw_user_meta_data ->> 'company', ''
    )), ''), 160),
    'pending'
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon;
revoke all on function public.handle_new_user() from authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

comment on function public.handle_new_user() is
  'Creates the pending Step 4 profile for a new auth user from signup metadata (full_name/company_name/phone).';

-- ─────────────────────────────────────────────
-- 6. BACKFILL existing auth users. Colin (admin) and the test
-- account are approved on first insert so ordering/scanning keep
-- working and the Step 5 dress rehearsal can run; anyone else is
-- pending. On conflict the existing approval_status is preserved,
-- so re-running never resurrects a disabled/un-approved account.
-- ─────────────────────────────────────────────
insert into public.profiles (
  user_id, email, full_name, phone, company_name, approval_status
)
select
  u.id,
  lower(u.email),
  left(nullif(btrim(coalesce(
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'name', ''
  )), ''), 120),
  left(nullif(btrim(coalesce(
    u.raw_user_meta_data ->> 'phone', ''
  )), ''), 32),
  left(nullif(btrim(coalesce(
    u.raw_user_meta_data ->> 'company_name',
    u.raw_user_meta_data ->> 'company', ''
  )), ''), 160),
  case
    when lower(u.email) in (
      'arrowheadcolin@gmail.com',
      'harsheygolf@gmail.com'
    ) then 'approved'
    else 'pending'
  end
from auth.users u
on conflict (user_id) do update
  set email = coalesce(public.profiles.email, excluded.email);

-- ─────────────────────────────────────────────
-- 7. is_approved(): the single approval predicate. True for
-- admins and approved profiles; false for pending/disabled/
-- profile-less/anonymous callers. Used by assert_can_order and
-- exposed to authenticated for the scan-route gate.
-- ─────────────────────────────────────────────
create or replace function public.is_approved()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select public.is_admin()
    or exists (
      select 1
      from public.profiles
      where user_id = auth.uid()
        and approval_status = 'approved'
    );
$$;

revoke all on function public.is_approved() from public;
revoke all on function public.is_approved() from anon;
grant execute on function public.is_approved() to authenticated;

comment on function public.is_approved() is
  'True if the caller is an admin or has an approved Step 4 profile. Gates ordering (assert_can_order) and scanning (API route).';

-- ─────────────────────────────────────────────
-- 8. assert_can_order(): Step 3 seam filled in. Messages are
-- matched by lib/orders.ts isOrderUserError / orderErrorStatus
-- and shown to the customer as 403s — keep the prefixes.
-- ─────────────────────────────────────────────
create or replace function public.assert_can_order()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized. Please log in.';
  end if;
  -- Database-level rate limit matching the API route (10 orders /
  -- 10 minutes); create_order is callable directly via PostgREST,
  -- bypassing the in-memory API limiter and its notification
  -- emails, so the bound lives here. Applies to admins too, like
  -- the API limiter.
  if (
    select count(*)
    from public.orders
    where user_id = auth.uid()
      and created_at > now() - interval '10 minutes'
  ) >= 10 then
    raise exception
      'Too many order requests. Please wait a few minutes and try again.';
  end if;
  if public.is_admin() then
    return;
  end if;
  select approval_status into v_status
  from public.profiles
  where user_id = auth.uid();
  if v_status = 'approved' then
    return;
  elsif v_status = 'disabled' then
    raise exception
      'Account disabled: ordering is unavailable. Please contact GCore support.';
  else
    raise exception
      'Account pending approval: ordering unlocks once your account is approved. You can browse the catalog meanwhile.';
  end if;
end;
$$;

revoke all on function public.assert_can_order() from public;
revoke all on function public.assert_can_order() from anon;
revoke all on function public.assert_can_order() from authenticated;

comment on function public.assert_can_order() is
  'Gate called by create_order. Step 4: requires an approved account (or admin); pending/disabled/profile-less callers are rejected. Internal-only.';

-- ─────────────────────────────────────────────
-- 9. ORGANIZATION RLS: APPROVED members read their own org + its
-- pricing (pending/disabled members get nothing, matching the
-- scan/order gate);
-- writes stay admin-only (Step 1 policies replaced for reads,
-- recreated identically for writes so this file is self-contained).
-- ─────────────────────────────────────────────
alter table public.organizations enable row level security;
alter table public.org_pricing enable row level security;

drop policy if exists "Admins can read organizations" on public.organizations;
drop policy if exists "Members read own organization" on public.organizations;
create policy "Members read own organization"
  on public.organizations
  for select
  to authenticated
  using (
    public.is_admin()
    or id = (
      select organization_id
      from public.profiles
      where user_id = auth.uid()
        and approval_status = 'approved'
    )
  );

drop policy if exists "Admins can insert organizations" on public.organizations;
create policy "Admins can insert organizations"
  on public.organizations
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update organizations" on public.organizations;
create policy "Admins can update organizations"
  on public.organizations
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete organizations" on public.organizations;
create policy "Admins can delete organizations"
  on public.organizations
  for delete
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can read org pricing" on public.org_pricing;
drop policy if exists "Members read own org pricing" on public.org_pricing;
create policy "Members read own org pricing"
  on public.org_pricing
  for select
  to authenticated
  using (
    public.is_admin()
    or organization_id = (
      select organization_id
      from public.profiles
      where user_id = auth.uid()
        and approval_status = 'approved'
    )
  );

drop policy if exists "Admins can insert org pricing" on public.org_pricing;
create policy "Admins can insert org pricing"
  on public.org_pricing
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update org pricing" on public.org_pricing;
create policy "Admins can update org pricing"
  on public.org_pricing
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete org pricing" on public.org_pricing;
create policy "Admins can delete org pricing"
  on public.org_pricing
  for delete
  to authenticated
  using (public.is_admin());

revoke all on table public.organizations from public;
revoke all on table public.organizations from anon;
grant select, insert, update, delete on table public.organizations to authenticated;
revoke all on table public.org_pricing from public;
revoke all on table public.org_pricing from anon;
grant select, insert, update, delete on table public.org_pricing to authenticated;

-- ─────────────────────────────────────────────
-- 10. AUDIT LOG: allow customer/organization entries so admin
-- approval and org actions are logged like product/order ones.
-- ─────────────────────────────────────────────
alter table public.admin_audit_log
  drop constraint if exists admin_audit_log_entity_type_check;
alter table public.admin_audit_log
  add constraint admin_audit_log_entity_type_check
  check (entity_type in (
    'product', 'order', 'golf_cart', 'customer', 'organization'
  ));

-- ─────────────────────────────────────────────
-- 11. create_order(): Step 3 body verbatim, plus Step 4 changes
-- marked inline: caller organization lookup, org_pricing
-- override per line, orders.org_id stamped. assert_can_order
-- (section 8) now enforces approval before any of this runs.
-- ─────────────────────────────────────────────
create or replace function public.create_order(
  p_items jsonb,
  p_po_number text default null,
  p_delivery_address text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), '');
  v_org_id uuid;
  v_org_price numeric;
  v_po_number text := nullif(btrim(coalesce(p_po_number, '')), '');
  v_delivery_address text := nullif(btrim(coalesce(p_delivery_address, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_element jsonb;
  v_sku text;
  v_qty_text text;
  v_qty integer;
  v_index integer;
  v_skus text[] := '{}';
  v_quantities integer[] := '{}';
  v_names text[] := '{}';
  v_prices numeric[] := '{}';
  v_unavailable text[] := '{}';
  v_product record;
  v_order_id uuid;
  v_order_item_id uuid;
  v_logged_id uuid;
  v_number bigint;
  v_order_number text;
  v_total numeric(12,2) := 0;
  v_lines jsonb := '[]'::jsonb;
  i integer;
begin
  perform public.assert_can_order();

  -- Step 4: the caller's organization drives org_pricing
  -- overrides and is stamped on the order.
  select organization_id into v_org_id
  from public.profiles
  where user_id = v_uid;

  if v_po_number is not null and char_length(v_po_number) > 100 then
    raise exception 'PO number is too long (max 100 characters).';
  end if;
  if v_delivery_address is not null and char_length(v_delivery_address) > 500 then
    raise exception 'Delivery address is too long (max 500 characters).';
  end if;
  if v_notes is not null and char_length(v_notes) > 2000 then
    raise exception 'Notes is too long (max 2000 characters).';
  end if;

  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Too many order lines (%); limit is 100.',
      jsonb_array_length(p_items);
  end if;

  -- Parse and aggregate duplicate SKUs into single lines.
  for v_element in select elem from jsonb_array_elements(p_items) as t(elem)
  loop
    v_sku := btrim(coalesce(v_element ->> 'sku', ''));
    v_qty_text := v_element ->> 'quantity';
    if v_sku = '' or char_length(v_sku) > 64 then
      raise exception 'Invalid order item: missing SKU.';
    end if;
    if v_qty_text is null or v_qty_text !~ '^[0-9]{1,3}$' then
      raise exception 'Invalid quantity for SKU %: must be a whole number between 1 and 999.', v_sku;
    end if;
    v_qty := v_qty_text::integer;
    if v_qty < 1 or v_qty > 999 then
      raise exception 'Invalid quantity for SKU %: must be a whole number between 1 and 999.', v_sku;
    end if;

    v_index := array_position(v_skus, v_sku);
    if v_index is null then
      v_skus := array_append(v_skus, v_sku);
      v_quantities := array_append(v_quantities, v_qty);
    else
      if v_quantities[v_index] + v_qty > 999 then
        raise exception 'Invalid quantity for SKU %: total exceeds 999.', v_sku;
      end if;
      v_quantities[v_index] := v_quantities[v_index] + v_qty;
    end if;
  end loop;

  -- Sort lines by SKU so product row locks are always taken in the
  -- same order (no deadlocks between concurrent orders).
  select array_agg(sku order by sku), array_agg(qty order by sku)
    into v_skus, v_quantities
  from unnest(v_skus, v_quantities) as lines(sku, qty);

  -- Validate every line against the database and price from
  -- sell_price, overridden by org_pricing when the caller's
  -- organization has a row for the SKU (Step 4). The product must
  -- still be visible + sell-priced + non-archived either way.
  -- Hidden, unpriced, archived, or unknown SKUs reject
  -- the whole order, listing every unavailable SKU.
  for i in 1 .. cardinality(v_skus)
  loop
    select p.sku, p.name, p.sell_price, p.is_visible, p.status
      into v_product
    from public.products p
    where p.sku = v_skus[i]
    for update;

    if not found
       or v_product.is_visible is not true
       or v_product.sell_price is null
       or v_product.sell_price <= 0
       or coalesce(v_product.status, 'active') = 'archived' then
      v_unavailable := array_append(v_unavailable, v_skus[i]);
    else
      v_names[i] := v_product.name;
      v_prices[i] := v_product.sell_price;
      if v_org_id is not null then
        select op.price into v_org_price
        from public.org_pricing op
        where op.organization_id = v_org_id
          and op.sku = v_skus[i]
          and op.price is not null
          and op.price > 0;
        if found then
          v_prices[i] := v_org_price;
        end if;
      end if;
    end if;
  end loop;

  if cardinality(v_unavailable) > 0 then
    raise exception 'Some items are not available to order: %',
      array_to_string(v_unavailable, ', ');
  end if;

  for i in 1 .. cardinality(v_skus)
  loop
    v_total := v_total + round(v_prices[i] * v_quantities[i], 2);
  end loop;

  v_number := nextval('public.order_number_seq');
  v_order_number := 'GC-' || case
    when v_number < 10000 then lpad(v_number::text, 4, '0')
    else v_number::text
  end;

  insert into public.orders (
    user_id, user_email, status, order_number, org_id,
    po_number, delivery_address, notes, total
  ) values (
    v_uid, v_email, 'pending', v_order_number, v_org_id,
    v_po_number, v_delivery_address, v_notes, v_total
  )
  returning id into v_order_id;

  for i in 1 .. cardinality(v_skus)
  loop
    insert into public.order_items (order_id, sku, quantity, price_at_purchase)
    values (v_order_id, v_skus[i], v_quantities[i], v_prices[i])
    returning id into v_order_item_id;

    -- Decrement stock exactly once per order item: the
    -- stock_decrements primary key is the replay guard (Step 1).
    -- A fresh order item id cannot conflict in practice; if it
    -- ever did, the other writer owns the decrement.
    insert into public.stock_decrements (order_item_id, sku, quantity, decremented_by)
    values (v_order_item_id, v_skus[i], v_quantities[i], v_uid)
    on conflict (order_item_id) do nothing
    returning order_item_id into v_logged_id;

    if v_logged_id is not null then
      update public.products
      set quantity_on_hand = greatest(coalesce(quantity_on_hand, 0) - v_quantities[i], 0)
      where sku = v_skus[i];
    end if;

    v_lines := v_lines || jsonb_build_object(
      'sku', v_skus[i],
      'name', v_names[i],
      'quantity', v_quantities[i],
      'price_at_purchase', v_prices[i],
      'line_total', round(v_prices[i] * v_quantities[i], 2)
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total', v_total,
    'items', v_lines
  );
end;
$$;

revoke all on function public.create_order(jsonb, text, text, text) from public;
revoke all on function public.create_order(jsonb, text, text, text) from anon;
grant execute on function public.create_order(jsonb, text, text, text) to authenticated;

comment on function public.create_order(jsonb, text, text, text) is
  'Single atomic order path (Step 3, Step 4 approval + org pricing): assert_can_order requires an approved account, lines price from products.sell_price with org_pricing override for the caller''s organization (visible + priced + non-archived only), order + items inserted with GC-#### number, server total, and org_id; stock decremented once per item. Authenticated-only.';
