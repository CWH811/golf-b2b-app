-- Estimate catalog: distinct filter options for the customer catalog.
--
-- The visible catalog is ~3,090 products. The catalog page used to
-- derive its category/supplier filter chips from a single
-- .range(0, 9999) fetch, which PostgREST silently truncates at
-- max-rows (1000 default) — chips for products past row 1000 never
-- appeared. PostgREST cannot express SELECT DISTINCT, so this RPC
-- returns the distinct category/supplier values over exactly the
-- customer-visible set (visible, sell_price > 0, not archived —
-- the same rule as the products RLS policy and isCustomerVisible).
--
-- SECURITY INVOKER on purpose: the caller's RLS applies, so a
-- customer only ever aggregates rows they may read, and the WHERE
-- clause additionally pins the result to the visible set even for
-- admins (who can read hidden rows). No price data is returned.
-- The client falls back to a chunked column-only fetch if this
-- function does not exist yet, so code and migration can ship in
-- either order.
--
-- Rollback: drop function if exists public.catalog_filter_options();

create or replace function public.catalog_filter_options()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'categories', coalesce(
      (
        select jsonb_agg(category order by category)
        from (
          select distinct trim(p.category) as category
          from public.products p
          where p.is_visible = true
            and p.sell_price is not null
            and p.sell_price > 0
            and coalesce(p.status, 'active') <> 'archived'
            and p.category is not null
            and trim(p.category) <> ''
        ) distinct_categories
      ),
      '[]'::jsonb
    ),
    'suppliers', coalesce(
      (
        select jsonb_agg(supplier order by supplier)
        from (
          select distinct trim(p.supplier) as supplier
          from public.products p
          where p.is_visible = true
            and p.sell_price is not null
            and p.sell_price > 0
            and coalesce(p.status, 'active') <> 'archived'
            and p.supplier is not null
            and trim(p.supplier) <> ''
        ) distinct_suppliers
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function public.catalog_filter_options() from public;
revoke all on function public.catalog_filter_options() from anon;
grant execute on function public.catalog_filter_options() to authenticated;
