-- ============================================================
-- Step 1 security lockdown
--
-- Production RLS had drifted from the intended state in
-- 20260914203000_secure_rls_policies.sql. The verified pre-existing
-- holes (production inspection, 2026-12-12) were:
--   * products: a public SELECT policy (true) — anyone could read
--     the whole catalog without signing in. (There was NO public
--     product update policy; writes were already admin-only.)
--   * order_items: authenticated INSERT with check (true) and
--     SELECT using (true) — any signed-in user could read every
--     order item and insert items into any order.
--   * organizations and org_pricing: RLS enabled with ZERO
--     policies, so the API returned no data for them.
--   * decrement_product_stock() and is_admin() executable by anon.
--
-- This migration reconciles production to the intended secure state:
--   * drops ALL existing policies on the 8 app tables (loop over
--     pg_policies, so drifted policy names don't matter), then
--     recreates exactly the intended set;
--   * products: readable by authenticated users, writes admin-only;
--   * orders: owner-scoped read; insert constrained to own pending
--     orders (no org, no spoofed email/modified_by); admin override;
--   * order_items: owner-scoped via a recent pending parent order,
--     admin override;
--   * golf_cart_fleet, organizations, org_pricing: admin-only read
--     and writes until org membership exists (fleet is only used
--     by admin API routes);
--   * admin_users: no client access at all;
--   * admin_audit_log: admin read; admin may insert ONLY their own
--     entries (the admin API writes audit rows with the admin's own
--     session — a blanket no-writes policy would silently break
--     audit logging; no update/delete for anyone);
--   * is_admin(): direct indexed check against admin_users
--     (production schema verified: user_id uuid), revoked from
--     anon/public, kept for authenticated (RLS policies evaluate
--     it as the calling user);
--   * decrement_product_stock(): hardened to decrement only
--     against the caller's OWN recent order items with an exact
--     quantity match, at most once per order item (see
--     stock_decrements), revoked from anon/public;
--   * orders.updated_at repaired (production lacked the column
--     while app code selects and writes it);
--   * table privileges on the 8 app tables revoked from anon as
--     defense in depth (RLS already blocks anon).
--
-- Idempotent: safe to re-run. Re-running drops and recreates the
-- same policies and replaces the same functions.
--
-- Production schema verified 2026-12-12: admin_users(user_id,
-- created_at); products has quantity_on_hand and no supplier
-- column; order_items(id uuid, order_id, sku, quantity,
-- price_at_purchase) with no created_at; orders(id, org_id,
-- status, created_at, user_id, modified_by, user_email).
-- organizations / org_pricing exist only in production (not in
-- repo migrations); their creation is intentionally NOT done
-- here — policy setup is skipped if absent.
-- ============================================================

-- ─────────────────────────────────────────────
-- ADMIN MEMBERSHIP TABLE (no-op if it already exists; production
-- shape verified as (user_id, created_at))
-- ─────────────────────────────────────────────
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────
-- is_admin(): direct indexed check against admin_users.
-- Production schema verified 2026-12-12: admin_users(user_id uuid,
-- created_at), with the owner's row present. user_id is the primary
-- key, so this is a single index lookup.
-- ─────────────────────────────────────────────
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

comment on function public.is_admin() is
  'True if the calling user is in public.admin_users. Authenticated-only; used by RLS policies.';

-- ─────────────────────────────────────────────
-- STOCK DECREMENT LOG: one row per order item whose stock has
-- been decremented, so decrement_product_stock can never be
-- replayed against the same purchase. No client access: RLS on
-- with no policies, and table privileges revoked. Only the
-- SECURITY DEFINER function below (running as owner) touches it.
-- ─────────────────────────────────────────────
create table if not exists public.stock_decrements (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  sku text not null,
  quantity integer not null check (quantity > 0),
  decremented_by uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_decrements_sku
  on public.stock_decrements (sku);

alter table public.stock_decrements enable row level security;

revoke all on table public.stock_decrements from public;
revoke all on table public.stock_decrements from anon;
revoke all on table public.stock_decrements from authenticated;

comment on table public.stock_decrements is
  'Replay guard for decrement_product_stock: one row per order item already decremented. No client access.';

-- ─────────────────────────────────────────────
-- ORDERS.UPDATED_AT REPAIR
--
-- Production lacked orders.updated_at while app code selects and
-- writes it (order history select, admin status update), so those
-- queries fail against production. Add the column, backfill from
-- created_at, set the default/not-null, and attach the existing
-- update_orders_updated_at() trigger function if the trigger is
-- missing. Idempotent.
-- ─────────────────────────────────────────────
alter table public.orders
  add column if not exists updated_at timestamptz;

update public.orders
set updated_at = created_at
where updated_at is null;

alter table public.orders
  alter column updated_at set default now();

alter table public.orders
  alter column updated_at set not null;

do $$
begin
  if to_regprocedure('public.update_orders_updated_at()') is not null
     and not exists (
       select 1
       from pg_trigger
       where tgname = 'update_orders_updated_at'
         and tgrelid = 'public.orders'::regclass
         and not tgisinternal
     ) then
    execute 'create trigger update_orders_updated_at '
         || 'before update on public.orders '
         || 'for each row execute function public.update_orders_updated_at()';
  end if;
end $$;

-- ─────────────────────────────────────────────
-- DROP ALL EXISTING POLICIES on the app tables, whatever they are
-- named in production, so no drifted permissive policy survives.
-- ─────────────────────────────────────────────
do $$
declare
  v_table text;
  v_policy record;
begin
  foreach v_table in array array[
    'products',
    'orders',
    'order_items',
    'golf_cart_fleet',
    'admin_users',
    'admin_audit_log',
    'organizations',
    'org_pricing',
    'stock_decrements'
  ]
  loop
    for v_policy in
      select policyname
      from pg_policies
      where schemaname = 'public' and tablename = v_table
    loop
      execute format('drop policy %I on public.%I', v_policy.policyname, v_table);
    end loop;
  end loop;
end $$;

-- ─────────────────────────────────────────────
-- PRODUCTS: read for authenticated users (scanning/ordering);
-- writes admin-only. No anon access.
-- ─────────────────────────────────────────────
alter table public.products enable row level security;

create policy "Authenticated users can read products"
  on public.products
  for select
  to authenticated
  using (true);

create policy "Admins can insert products"
  on public.products
  for insert
  to authenticated
  with check (public.is_admin());

create policy "Admins can update products"
  on public.products
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins can delete products"
  on public.products
  for delete
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────
-- ORDERS: owner-scoped read/create; admin override; only admins
-- update (status transitions) or delete.
-- ─────────────────────────────────────────────
alter table public.orders enable row level security;

create policy "Users read own orders, admins read all"
  on public.orders
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

create policy "Users create their own orders"
  on public.orders
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and org_id is null
    and (user_email is null or lower(user_email) = lower(auth.jwt() ->> 'email'))
    and (modified_by is null or modified_by = auth.uid())
  );

create policy "Admins update orders"
  on public.orders
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete orders"
  on public.orders
  for delete
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────
-- ORDER_ITEMS: owner-scoped via the parent order, admin
-- override; mutation of existing items is admin-only.
-- ─────────────────────────────────────────────
alter table public.order_items enable row level security;

create policy "Users read own order items, admins read all"
  on public.order_items
  for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id and o.user_id = auth.uid()
    )
  );

create policy "Users insert items into their own orders"
  on public.order_items
  for insert
  to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and o.user_id = auth.uid()
        and o.status = 'pending'
        and o.created_at > now() - interval '15 minutes'
    )
  );

create policy "Admins update order items"
  on public.order_items
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins delete order items"
  on public.order_items
  for delete
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────
-- GOLF_CART_FLEET: admin-only read and writes (fleet is only used
-- by admin API routes — verified by grep).
-- ─────────────────────────────────────────────
alter table public.golf_cart_fleet enable row level security;

create policy "Admins can read golf cart fleet"
  on public.golf_cart_fleet
  for select
  to authenticated
  using (public.is_admin());

create policy "Admins can insert golf cart fleet"
  on public.golf_cart_fleet
  for insert
  to authenticated
  with check (public.is_admin());

create policy "Admins can update golf cart fleet"
  on public.golf_cart_fleet
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins can delete golf cart fleet"
  on public.golf_cart_fleet
  for delete
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────
-- ADMIN_USERS: no client access whatsoever. Membership is
-- managed via SQL / service role only. (is_admin() reads it as
-- the function owner, bypassing RLS.)
-- ─────────────────────────────────────────────
alter table public.admin_users enable row level security;

create policy "No client access to admin_users"
  on public.admin_users
  for all
  to public
  using (false)
  with check (false);

-- ─────────────────────────────────────────────
-- ADMIN_AUDIT_LOG: admins read; admins may insert only entries
-- attributed to themselves (the admin API logs with the admin's
-- own session). No update/delete policies: entries are immutable
-- from the client.
-- ─────────────────────────────────────────────
alter table public.admin_audit_log enable row level security;

create policy "Admins can read audit log"
  on public.admin_audit_log
  for select
  to authenticated
  using (public.is_admin());

create policy "Admins can write own audit log entries"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (public.is_admin() and admin_user_id = auth.uid());

-- ─────────────────────────────────────────────
-- ORGANIZATIONS / ORG_PRICING: production-only tables (not in
-- repo migrations). Admin-only read and writes until org
-- membership exists. Guarded so this migration still runs in an
-- environment where they don't exist yet.
-- ─────────────────────────────────────────────
do $$
begin
  if to_regclass('public.organizations') is not null then
    execute 'alter table public.organizations enable row level security';
    execute $pol$
      create policy "Admins can read organizations"
        on public.organizations
        for select
        to authenticated
        using (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can insert organizations"
        on public.organizations
        for insert
        to authenticated
        with check (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can update organizations"
        on public.organizations
        for update
        to authenticated
        using (public.is_admin())
        with check (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can delete organizations"
        on public.organizations
        for delete
        to authenticated
        using (public.is_admin())
    $pol$;
  end if;

  if to_regclass('public.org_pricing') is not null then
    execute 'alter table public.org_pricing enable row level security';
    execute $pol$
      create policy "Admins can read org pricing"
        on public.org_pricing
        for select
        to authenticated
        using (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can insert org pricing"
        on public.org_pricing
        for insert
        to authenticated
        with check (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can update org pricing"
        on public.org_pricing
        for update
        to authenticated
        using (public.is_admin())
        with check (public.is_admin())
    $pol$;
    execute $pol$
      create policy "Admins can delete org pricing"
        on public.org_pricing
        for delete
        to authenticated
        using (public.is_admin())
    $pol$;
  end if;
end $$;

-- ─────────────────────────────────────────────
-- DEFENSE IN DEPTH: revoke table privileges from anon on the 8
-- app tables. RLS already blocks anon everywhere; this makes the
-- denial explicit at the privilege layer too. Authenticated
-- privileges are untouched (RLS policies govern them). Guarded
-- per-table so absent production-only tables are skipped.
-- ─────────────────────────────────────────────
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'products',
    'orders',
    'order_items',
    'golf_cart_fleet',
    'admin_users',
    'admin_audit_log',
    'organizations',
    'org_pricing'
  ]
  loop
    if to_regclass('public.' || v_table) is not null then
      execute format('revoke all on table public.%I from anon', v_table);
    end if;
  end loop;
end $$;

-- ─────────────────────────────────────────────
-- HARDENED STOCK DECREMENT
--
-- Previously any authenticated user (and, in production, anon)
-- could call this for any SKU/quantity and drain inventory.
-- Now a decrement only happens against the caller's OWN order:
--   * caller must be authenticated;
--   * there must be an order_items row on one of the caller's
--     orders, same SKU, quantity exactly = p_qty, order created within
--     the last 15 minutes (the order route calls this immediately
--     after inserting the order; reorder creates a fresh order,
--     so it is covered too);
--   * that order item must not already have a stock_decrements
--     row (replay/repeat calls are no-ops).
-- Anything else is a silent no-op, matching the order route's
-- best-effort design (stock can be reconciled by an admin).
--
-- Note: if one order contains the same SKU on multiple lines,
-- each line can be decremented once. A single line cannot be
-- decremented in two partial calls — the order route always
-- passes the full line quantity, so this is not a limitation in
-- practice.
-- ─────────────────────────────────────────────
create or replace function public.decrement_product_stock(p_sku text, p_qty integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order_item_id uuid;
  v_logged_id uuid;
begin
  if v_uid is null or p_sku is null or p_qty is null or p_qty <= 0 then
    return;
  end if;

  select oi.id
    into v_order_item_id
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.user_id = v_uid
    and oi.sku = p_sku
    and oi.quantity = p_qty
    and o.created_at > now() - interval '15 minutes'
    and not exists (
      select 1 from public.stock_decrements sd
      where sd.order_item_id = oi.id
    )
  order by o.created_at desc, oi.id
  limit 1
  for update of oi skip locked;

  if v_order_item_id is null then
    return;
  end if;

  insert into public.stock_decrements (order_item_id, sku, quantity, decremented_by)
  values (v_order_item_id, p_sku, p_qty, v_uid)
  on conflict (order_item_id) do nothing
  returning order_item_id into v_logged_id;

  -- Lost a race with a concurrent call for the same order item:
  -- the other call performs the decrement.
  if v_logged_id is null then
    return;
  end if;

  update public.products
  set quantity_on_hand = greatest(quantity_on_hand - p_qty, 0)
  where sku = p_sku;
end;
$$;

revoke all on function public.decrement_product_stock(text, integer) from public;
revoke all on function public.decrement_product_stock(text, integer) from anon;
grant execute on function public.decrement_product_stock(text, integer) to authenticated;

comment on function public.decrement_product_stock(text, integer) is
  'Decrements stock only against the caller''s own order item (same SKU, quantity = p_qty, order < 15 minutes old), at most once per order item via public.stock_decrements. Authenticated-only.';

-- Security Advisor cleanup (applied to production 2026-12-12): pin search_path
-- on the updated_at trigger functions.
alter function public.update_golf_cart_fleet_updated_at() set search_path = '';
alter function public.update_products_updated_at() set search_path = '';
alter function public.update_orders_updated_at() set search_path = '';
