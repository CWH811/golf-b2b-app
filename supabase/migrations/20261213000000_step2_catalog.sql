-- ============================================================
-- Step 2 catalog: supplier / list price / sell price / visibility
--
-- DO NOT APPLY without Colin's approval. Built locally 2026-12-13
-- on branch step2-catalog; production is unchanged until Colin
-- approves applying this migration, loading catalog data, and
-- pushing/deploying the matching code (in that order — the new
-- code selects the new columns, so migration first).
--
-- Pricing model (Colin, 2026-12-12): distributors are Standard
-- Golf and Par Aide. Colin gets distributor price lists; his cost
-- markup is not yet known. So:
--   * list_price  = distributor list/retail price (placeholder
--                   until markup exists; never the sell price).
--                   Stored in the admin-only product_list_prices
--                   side table, NOT on products: RLS is row-level,
--                   so a list_price column on products would be
--                   readable by any signed-in customer querying
--                   PostgREST directly, revealing Colin's markup.
--   * sell_price  = customer-facing price; NULL until markup set
--   * is_visible  = customer visibility; DEFAULT FALSE so every
--                   imported product loads hidden
--   * supplier    = 'Standard Golf' / 'Par Aide' (free text so a
--                   future distributor needs no schema change)
--   * base_price  = legacy column, kept as a mirror of sell_price
--                   by trigger so scanner/cart code keeps working
--
-- Customer visibility rule, enforced in RLS (not just the UI):
-- a signed-in customer can read a product only when
-- is_visible = true AND sell_price > 0 AND status <> 'archived'.
-- Admins (public.is_admin(), Step 1) can read everything,
-- including hidden and archived rows, so the admin catalog and
-- import preview keep working. Writes stay admin-only (Step 1
-- policies unchanged). Anon still has no access.
--
-- Existing products (3 priced rows kept in Step 1) are backfilled
-- sell_price = base_price and made visible, so the live catalog
-- does not go empty when this lands.
--
-- A BEFORE INSERT/UPDATE trigger enforces two invariants no
-- matter which client writes:
--   1. is_visible can only be true with sell_price > 0
--      (otherwise it is forced back to false);
--   2. base_price mirrors sell_price whenever sell_price is set.
--
-- Idempotent: safe to re-run.
--
-- Rollback (manual, if ever needed):
--   drop trigger if exists products_step2_guard on public.products;
--   drop function if exists public.products_step2_guard();
--   drop policy if exists "Customers read visible products, admins read all" on public.products;
--   create policy "Authenticated users can read products"
--     on public.products for select to authenticated using (true);
--   drop table if exists public.product_list_prices;
--   drop index if exists products_category_idx;
--   drop index if exists products_supplier_idx;
--   drop index if exists products_visible_idx;
--   alter table public.products
--     drop column if exists supplier,
--     drop column if exists sell_price,
--     drop column if exists is_visible;
-- (Take a products backup table first, per Colin's safety-net rule.)
-- ============================================================

-- Record whether sell_price already existed so the backfill below
-- only runs on first application (re-running this migration must
-- never resurrect a product an admin deliberately unpublished).
do $$
begin
  perform set_config(
    'gcore.step2_sell_price_existed',
    (select case when exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'products'
         and column_name = 'sell_price'
     ) then 'yes' else 'no' end),
    true
  );
end $$;

alter table public.products
  add column if not exists supplier text,
  add column if not exists sell_price numeric(12,2),
  add column if not exists is_visible boolean not null default false;

-- Admin-only distributor list prices (see header).
create table if not exists public.product_list_prices (
  sku text primary key references public.products (sku) on delete cascade,
  list_price numeric(12,2) not null check (list_price >= 0),
  updated_at timestamptz not null default now()
);

alter table public.product_list_prices enable row level security;

drop policy if exists "Admins read list prices" on public.product_list_prices;
drop policy if exists "Admins insert list prices" on public.product_list_prices;
drop policy if exists "Admins update list prices" on public.product_list_prices;
drop policy if exists "Admins delete list prices" on public.product_list_prices;

create policy "Admins read list prices"
  on public.product_list_prices for select to authenticated
  using (public.is_admin());
create policy "Admins insert list prices"
  on public.product_list_prices for insert to authenticated
  with check (public.is_admin());
create policy "Admins update list prices"
  on public.product_list_prices for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete list prices"
  on public.product_list_prices for delete to authenticated
  using (public.is_admin());

revoke all on public.product_list_prices from anon;

comment on table public.product_list_prices is
  'Distributor list/retail prices. Admin-only: never readable by customers (would reveal markup).';

-- Price sanity: never negative. Added via DO block so re-runs and
-- pre-existing constraints don't error.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'products_sell_price_nonnegative'
  ) then
    alter table public.products
      add constraint products_sell_price_nonnegative
      check (sell_price is null or sell_price >= 0);
  end if;
end $$;

comment on column public.products.supplier is
  'Distributor name (Standard Golf, Par Aide). Null for legacy rows.';
comment on column public.products.sell_price is
  'Customer-facing price. NULL until Colin''s markup is applied; product stays hidden.';
comment on column public.products.is_visible is
  'Customer visibility. Defaults false; can only be true with sell_price > 0 (trigger-enforced).';
comment on column public.products.base_price is
  'Legacy price column, mirrored from sell_price by trigger. Prefer sell_price.';

-- Backfill the products that are already sellable today so the
-- customer catalog is not empty after this migration. Only rows
-- with a real legacy price become visible; $0 rows stay hidden.
do $$
begin
  if current_setting('gcore.step2_sell_price_existed', true) = 'no' then
    update public.products
    set sell_price = base_price,
        is_visible = true
    where sell_price is null
      and base_price is not null
      and base_price > 0
      and coalesce(status, 'active') <> 'archived';
  end if;
end $$;

-- Guard trigger: visibility requires a sell price; base_price
-- mirrors sell_price.
create or replace function public.products_step2_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- base_price is a pure mirror of sell_price (0 when unpriced),
  -- so a stale legacy price can never resurface.
  new.base_price := coalesce(new.sell_price, 0);
  if new.is_visible and (new.sell_price is null or new.sell_price <= 0) then
    new.is_visible := false;
  end if;
  return new;
end;
$$;

drop trigger if exists products_step2_guard on public.products;
create trigger products_step2_guard
  before insert or update on public.products
  for each row execute function public.products_step2_guard();

-- Indexes for catalog browse/search.
create index if not exists products_category_idx
  on public.products (category);
create index if not exists products_supplier_idx
  on public.products (supplier);
create index if not exists products_visible_idx
  on public.products (is_visible)
  where is_visible = true;

-- RLS: replace the Step 1 blanket authenticated read with
-- visible-only for customers, everything for admins. Insert /
-- update / delete policies from Step 1 (admin-only) are untouched.
alter table public.products enable row level security;

drop policy if exists "Authenticated users can read products" on public.products;
drop policy if exists "Customers read visible products, admins read all" on public.products;

create policy "Customers read visible products, admins read all"
  on public.products
  for select
  to authenticated
  using (
    public.is_admin()
    or (
      is_visible = true
      and sell_price is not null
      and sell_price > 0
      and coalesce(status, 'active') <> 'archived'
    )
  );
