-- GCore order idempotency: ONE paste for Supabase SQL Editor.
-- Project golf-b2b-app (edcbhsjbxoteimafraxf). Run whole file once.
-- 1) Backups (safety net)
create table if not exists public.orders_backup_20261222 as table public.orders;
create table if not exists public.order_items_backup_20261222 as table public.order_items;
select 'orders' as tbl, count(*) as rows from public.orders
union all select 'orders_backup_20261222', count(*) from public.orders_backup_20261222
union all select 'order_items', count(*) from public.order_items
union all select 'order_items_backup_20261222', count(*) from public.order_items_backup_20261222;

-- 2) Preflight: expect create_order(jsonb,text,text,text) only,
--    no client_request_id column yet.
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='create_order';

-- 3) Migration (transactional, re-runnable)
-- Order idempotency (2026-12-22, Colin approved).
--
-- A retry after a timeout, refresh-and-resubmit, or second device
-- could create a duplicate order, decrement stock again, and send
-- duplicate emails. The client now sends one UUID per checkout /
-- reorder attempt; create_order stores it and returns the
-- original order (replayed: true) for the same user + key.
--
-- Apply BEFORE deploying the matching code. The new parameter has
-- a default, so the currently deployed code (4 named args) keeps
-- working against the new function during the gap.
--
-- Backup first (run separately, keep the counts):
--   create table public.orders_backup_20261222 as table public.orders;
--   create table public.order_items_backup_20261222 as table public.order_items;
--
-- Rollback: revert the deployed code FIRST (new code calls the
-- 5-arg function; dropping it first breaks checkout), then drop
-- the 5-arg function, re-run the Step 4
-- create_order definition (20261215000000_step4_onboarding.sql),
-- then:
--   drop index if exists public.orders_user_client_request_id_key;
--   alter table public.orders drop column if exists client_request_id;

begin;

alter table public.orders
  add column if not exists client_request_id uuid;

comment on column public.orders.client_request_id is
  'Client-generated UUID for one checkout/reorder attempt; unique per user so retries return the original order instead of duplicating it. Null for orders placed before idempotency.';

create unique index if not exists orders_user_client_request_id_key
  on public.orders (user_id, client_request_id)
  where client_request_id is not null;

-- Replace the 4-arg function with the 5-arg one (default keeps
-- old callers working; keeping both would be ambiguous).
drop function if exists public.create_order(jsonb, text, text, text);

create or replace function public.create_order(
  p_items jsonb,
  p_po_number text default null,
  p_delivery_address text default null,
  p_notes text default null,
  p_client_request_id uuid default null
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
  v_existing record;
  i integer;
begin
  -- Idempotent replay: the same user + client request id returns
  -- the original order, before the rate limit, with no new order
  -- number and no second stock decrement.
  if p_client_request_id is not null and v_uid is not null then
    select o.id, o.order_number, o.total into v_existing
    from public.orders o
    where o.user_id = v_uid
      and o.client_request_id = p_client_request_id;
    if found then
      select coalesce(jsonb_agg(jsonb_build_object(
        'sku', oi.sku,
        'name', coalesce(p.name, oi.sku),
        'quantity', oi.quantity,
        'price_at_purchase', oi.price_at_purchase,
        'line_total', round(oi.price_at_purchase * oi.quantity, 2)
      ) order by oi.sku), '[]'::jsonb)
      into v_lines
      from public.order_items oi
      left join public.products p on p.sku = oi.sku
      where oi.order_id = v_existing.id;
      return jsonb_build_object(
        'order_id', v_existing.id,
        'order_number', v_existing.order_number,
        'total', v_existing.total,
        'items', v_lines,
        'replayed', true
      );
    end if;
  end if;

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
    po_number, delivery_address, notes, total, client_request_id
  ) values (
    v_uid, v_email, 'pending', v_order_number, v_org_id,
    v_po_number, v_delivery_address, v_notes, v_total,
    p_client_request_id
  )
  on conflict (user_id, client_request_id)
    where client_request_id is not null
  do nothing
  returning id into v_order_id;

  -- Concurrent duplicate submit won the insert race: return the
  -- winner as a replay instead of decrementing stock again.
  if v_order_id is null then
    select o.id, o.order_number, o.total into v_existing
    from public.orders o
    where o.user_id = v_uid
      and o.client_request_id = p_client_request_id;
    select coalesce(jsonb_agg(jsonb_build_object(
      'sku', oi.sku,
      'name', coalesce(p.name, oi.sku),
      'quantity', oi.quantity,
      'price_at_purchase', oi.price_at_purchase,
      'line_total', round(oi.price_at_purchase * oi.quantity, 2)
    ) order by oi.sku), '[]'::jsonb)
    into v_lines
    from public.order_items oi
    left join public.products p on p.sku = oi.sku
    where oi.order_id = v_existing.id;
    return jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'total', v_existing.total,
      'items', v_lines,
      'replayed', true
    );
  end if;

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
    'items', v_lines,
    'replayed', false
  );
end;
$$;

revoke all on function public.create_order(jsonb, text, text, text, uuid) from public;
revoke all on function public.create_order(jsonb, text, text, text, uuid) from anon;
grant execute on function public.create_order(jsonb, text, text, text, uuid) to authenticated;

comment on function public.create_order(jsonb, text, text, text, uuid) is
  'Single atomic order path: validates caller via assert_can_order, prices lines server-side, inserts order + items with GC-#### number, decrements stock once per item. p_client_request_id makes retries idempotent: same user + key returns the original order flagged replayed.';

commit;

-- 4) Verify: expect 5-arg create_order, column + unique index.
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='create_order';
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='orders' and column_name='client_request_id';
select indexname from pg_indexes
where schemaname='public' and indexname='orders_user_client_request_id_key';
