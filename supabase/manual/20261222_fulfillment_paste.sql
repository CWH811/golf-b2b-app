-- GCore fulfillment workflow + org-pricing override removal:
-- ONE paste for Supabase SQL Editor.
-- Project golf-b2b-app (edcbhsjbxoteimafraxf). Run whole file once.
-- Safe to re-run: backups use IF NOT EXISTS, migration is
-- transactional and idempotent. App code tolerates either deploy
-- order; fulfillment actions unlock once this has run.
--
-- Flow: pending (Received) -> confirmed (final total) -> shipped
-- (carrier + tracking) -> invoiced (invoice number/amount/terms)
-- -> delivered. Each status change emails the customer once.

-- 1) Backups (safety net) + RLS lockdown on ALL backup tables,
--    including the idempotency paste's tables if they exist.
--    Backup tables hold customer data: RLS on, no client grants.
create table if not exists public.orders_backup_20261222_fulfillment as table public.orders;
create table if not exists public.order_items_backup_20261222_fulfillment as table public.order_items;
create table if not exists public.profiles_backup_20261222_fulfillment as table public.profiles;
create table if not exists public.organizations_backup_20261222_fulfillment as table public.organizations;

do $$
declare
  t text;
begin
  foreach t in array array[
    'orders_backup_20261222_fulfillment',
    'order_items_backup_20261222_fulfillment',
    'profiles_backup_20261222_fulfillment',
    'organizations_backup_20261222_fulfillment',
    'orders_backup_20261222',
    'order_items_backup_20261222'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from public', t);
      execute format('revoke all on table public.%I from anon', t);
      execute format('revoke all on table public.%I from authenticated', t);
    end if;
  end loop;
end $$;

select 'orders' as tbl, count(*) as rows from public.orders
union all select 'orders_backup_20261222_fulfillment', count(*) from public.orders_backup_20261222_fulfillment
union all select 'order_items', count(*) from public.order_items
union all select 'order_items_backup_20261222_fulfillment', count(*) from public.order_items_backup_20261222_fulfillment
union all select 'profiles', count(*) from public.profiles
union all select 'profiles_backup_20261222_fulfillment', count(*) from public.profiles_backup_20261222_fulfillment
union all select 'organizations', count(*) from public.organizations
union all select 'organizations_backup_20261222_fulfillment', count(*) from public.organizations_backup_20261222_fulfillment;

-- 2) Preflight: expect create_order(jsonb,text,text,text,uuid);
--    fulfillment columns absent on first run, present on re-run.
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('create_order', 'admin_update_order_fulfillment');

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'orders'
  and column_name in (
    'final_total', 'confirmed_at', 'carrier', 'tracking_number',
    'shipped_at', 'invoice_number', 'invoice_amount',
    'invoice_terms', 'invoiced_at', 'delivered_at'
  )
order by column_name;

-- 3) Migration (transactional, re-runnable)
-- GCore fulfillment workflow + org-pricing override removal
-- (2026-12-22, Colin approved).
--
-- What this does:
--   1. Adds fulfillment columns to public.orders: final_total,
--      confirmed_at, carrier, tracking_number, shipped_at,
--      invoice_number, invoice_amount, invoice_terms, invoiced_at,
--      delivered_at.
--   2. Widens the orders.status check to:
--      pending (Received) -> confirmed -> shipped -> invoiced ->
--      delivered, plus cancelled and legacy fulfilled.
--   3. Adds admin_update_order_fulfillment(...): the ONLY write
--      path for fulfillment fields. SECURITY DEFINER, admin-only
--      (public.is_admin()), validates the transition + required
--      fields under a row lock, stamps stage timestamps, and
--      returns {previous_status, status, order} so the app emails
--      the customer only on a real status change (repeat saves of
--      the same status never resend). No anon/PUBLIC access; RLS
--      on orders is unchanged.
--   4. Redefines create_order WITHOUT the org_pricing override:
--      lines always price from products.sell_price (distributor
--      list price, shown as an estimate). The org_pricing table
--      itself is kept (0 rows in production); orders.org_id is
--      still stamped from the caller's profile.
--
-- Deploy order: the app code tolerates the missing columns/RPC
-- (legacy selects + legacy status fallback), so it may deploy
-- before or after this migration. Fulfillment actions return a
-- clear 503 until this migration is applied.
--
-- Backups (the one-paste file creates these first; if applying
-- this migration directly, run them first and keep the counts):
--   create table if not exists public.orders_backup_20261222_fulfillment as table public.orders;
--   create table if not exists public.order_items_backup_20261222_fulfillment as table public.order_items;
--   create table if not exists public.profiles_backup_20261222_fulfillment as table public.profiles;
--   create table if not exists public.organizations_backup_20261222_fulfillment as table public.organizations;
--   -- and enable RLS + revoke client access on every backup table
--   -- (including orders_backup_20261222 / order_items_backup_20261222
--   -- from the idempotency paste, if they exist).
--
-- Rollback (revert app code FIRST if it depends on the new
-- statuses, then):
--   drop function if exists public.admin_update_order_fulfillment(uuid, text, numeric, text, text, text, numeric, text);
--   -- restore create_order from 20261222000000_order_idempotency.sql
--   -- only if the org-pricing override must return (not recommended);
--   alter table public.orders drop constraint if exists orders_status_check;
--   alter table public.orders add constraint orders_status_check
--     check (status in ('pending', 'fulfilled', 'shipped', 'cancelled'));
--     -- NOTE: fails if any order uses confirmed/invoiced/delivered;
--     -- remap those rows first.
--   alter table public.orders
--     drop column if exists final_total, drop column if exists confirmed_at,
--     drop column if exists carrier, drop column if exists tracking_number,
--     drop column if exists shipped_at, drop column if exists invoice_number,
--     drop column if exists invoice_amount, drop column if exists invoice_terms,
--     drop column if exists invoiced_at, drop column if exists delivered_at;
--   -- Backup tables are kept until fulfillment is verified live.

begin;

-- ─────────────────────────────────────────────
-- 1. Fulfillment columns.
-- ─────────────────────────────────────────────
alter table public.orders
  add column if not exists final_total numeric(12,2),
  add column if not exists confirmed_at timestamptz,
  add column if not exists carrier text,
  add column if not exists tracking_number text,
  add column if not exists shipped_at timestamptz,
  add column if not exists invoice_number text,
  add column if not exists invoice_amount numeric(12,2),
  add column if not exists invoice_terms text,
  add column if not exists invoiced_at timestamptz,
  add column if not exists delivered_at timestamptz;

comment on column public.orders.final_total is
  'Final confirmed order total entered by admin at confirmation. Null until confirmed; orders.total remains the estimated total.';
comment on column public.orders.carrier is
  'Shipping carrier entered by admin (e.g. UPS, FedEx, USPS, DHL).';
comment on column public.orders.tracking_number is
  'Carrier tracking number entered by admin at shipment.';
comment on column public.orders.invoice_number is
  'Invoice number entered by admin at invoicing.';
comment on column public.orders.invoice_amount is
  'Invoice amount entered by admin at invoicing.';
comment on column public.orders.invoice_terms is
  'Invoice terms entered by admin (e.g. Net 30).';

-- Amount/length guards (idempotent adds).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_final_total_positive') then
    alter table public.orders
      add constraint orders_final_total_positive
      check (final_total is null or (final_total > 0 and final_total <= 1000000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_invoice_amount_positive') then
    alter table public.orders
      add constraint orders_invoice_amount_positive
      check (invoice_amount is null or (invoice_amount > 0 and invoice_amount <= 1000000));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_carrier_length') then
    alter table public.orders
      add constraint orders_carrier_length
      check (carrier is null or char_length(carrier) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_tracking_number_length') then
    alter table public.orders
      add constraint orders_tracking_number_length
      check (tracking_number is null or char_length(tracking_number) <= 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_invoice_number_length') then
    alter table public.orders
      add constraint orders_invoice_number_length
      check (invoice_number is null or char_length(invoice_number) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_invoice_terms_length') then
    alter table public.orders
      add constraint orders_invoice_terms_length
      check (invoice_terms is null or char_length(invoice_terms) <= 120);
  end if;
end $$;

-- ─────────────────────────────────────────────
-- 2. Status check: widen to the fulfillment flow. The original
--    constraint name is discovered, not assumed.
-- ─────────────────────────────────────────────
do $$
declare
  v_conname text;
begin
  select con.conname into v_conname
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'orders'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%status%'
    and pg_get_constraintdef(con.oid) ilike '%pending%'
  limit 1;
  if v_conname is not null and v_conname <> 'orders_status_check' then
    execute format('alter table public.orders drop constraint %I', v_conname);
  end if;
end $$;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status in (
    'pending', 'confirmed', 'shipped', 'invoiced', 'delivered',
    'fulfilled', 'cancelled'
  ));

-- ─────────────────────────────────────────────
-- 3. Admin-only fulfillment update RPC.
--    Transition rules mirror lib/fulfillment.ts: forward moves
--    (skips allowed) + cancel from pending/confirmed/fulfilled;
--    same-status saves edit fields. Required fields by stage:
--    confirmed+ final_total, shipped+ carrier+tracking,
--    invoiced+ invoice number+amount.
-- ─────────────────────────────────────────────
create or replace function public.admin_update_order_fulfillment(
  p_order_id uuid,
  p_status text,
  p_final_total numeric default null,
  p_carrier text default null,
  p_tracking_number text default null,
  p_invoice_number text default null,
  p_invoice_amount numeric default null,
  p_invoice_terms text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_previous text;
  v_from_rank integer;
  v_to_rank integer;
  v_carrier text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_tracking text := nullif(btrim(coalesce(p_tracking_number, '')), '');
  v_invoice_number text := nullif(btrim(coalesce(p_invoice_number, '')), '');
  v_invoice_terms text := nullif(btrim(coalesce(p_invoice_terms, '')), '');
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Unauthorized.';
  end if;
  if p_status not in (
    'pending', 'confirmed', 'shipped', 'invoiced', 'delivered',
    'fulfilled', 'cancelled'
  ) then
    raise exception 'Invalid status.';
  end if;

  -- Row lock serializes concurrent admin saves; the second save
  -- sees the first save's status, so the app cannot double-email.
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  v_previous := v_order.status;

  v_from_rank := case v_previous
    when 'pending' then 0
    when 'confirmed' then 1
    when 'fulfilled' then 1
    when 'shipped' then 2
    when 'invoiced' then 3
    when 'delivered' then 4
    else -1
  end;
  v_to_rank := case p_status
    when 'pending' then 0
    when 'confirmed' then 1
    when 'fulfilled' then 1
    when 'shipped' then 2
    when 'invoiced' then 3
    when 'delivered' then 4
    else -1
  end;

  if p_status <> v_previous then
    if v_previous in ('cancelled', 'delivered') then
      raise exception 'Cannot move an order from % to %.', v_previous, p_status;
    end if;
    if p_status = 'cancelled' then
      if v_previous not in ('pending', 'confirmed', 'fulfilled') then
        raise exception 'Cannot move an order from % to %.', v_previous, p_status;
      end if;
    elsif p_status = 'fulfilled' or v_to_rank < v_from_rank then
      raise exception 'Cannot move an order from % to %.', v_previous, p_status;
    end if;
  end if;

  if p_final_total is not null
     and (p_final_total <= 0 or p_final_total > 1000000) then
    raise exception 'Final total must be greater than $0.';
  end if;
  if p_invoice_amount is not null
     and (p_invoice_amount <= 0 or p_invoice_amount > 1000000) then
    raise exception 'Invoice amount must be greater than $0.';
  end if;
  if v_carrier is not null and char_length(v_carrier) > 60 then
    raise exception 'Carrier is too long (max 60 characters).';
  end if;
  if v_tracking is not null and char_length(v_tracking) > 100 then
    raise exception 'Tracking number is too long (max 100 characters).';
  end if;
  if v_invoice_number is not null and char_length(v_invoice_number) > 60 then
    raise exception 'Invoice number is too long (max 60 characters).';
  end if;
  if v_invoice_terms is not null and char_length(v_invoice_terms) > 120 then
    raise exception 'Invoice terms is too long (max 120 characters).';
  end if;

  if v_to_rank >= 1 and p_status <> 'cancelled' and p_final_total is null then
    raise exception 'Enter the final total before confirming this order.';
  end if;
  if v_to_rank >= 2 and (v_carrier is null or v_tracking is null) then
    raise exception 'Enter the carrier and tracking number before marking this order shipped.';
  end if;
  if v_to_rank >= 3 and (v_invoice_number is null or p_invoice_amount is null) then
    raise exception 'Enter the invoice number and amount before marking this order invoiced.';
  end if;

  update public.orders set
    status = p_status,
    final_total = p_final_total,
    carrier = v_carrier,
    tracking_number = v_tracking,
    invoice_number = v_invoice_number,
    invoice_amount = p_invoice_amount,
    invoice_terms = v_invoice_terms,
    confirmed_at = case
      when v_to_rank >= 1 and p_status <> 'cancelled'
      then coalesce(confirmed_at, now()) else confirmed_at end,
    shipped_at = case
      when v_to_rank >= 2 then coalesce(shipped_at, now()) else shipped_at end,
    invoiced_at = case
      when v_to_rank >= 3 then coalesce(invoiced_at, now()) else invoiced_at end,
    delivered_at = case
      when p_status = 'delivered' then coalesce(delivered_at, now())
      else delivered_at end,
    updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return jsonb_build_object(
    'previous_status', v_previous,
    'status', v_order.status,
    'changed', v_previous <> v_order.status,
    'order', to_jsonb(v_order)
  );
end;
$$;

revoke all on function public.admin_update_order_fulfillment(uuid, text, numeric, text, text, text, numeric, text) from public;
revoke all on function public.admin_update_order_fulfillment(uuid, text, numeric, text, text, text, numeric, text) from anon;
grant execute on function public.admin_update_order_fulfillment(uuid, text, numeric, text, text, text, numeric, text) to authenticated;

comment on function public.admin_update_order_fulfillment(uuid, text, numeric, text, text, text, numeric, text) is
  'Admin-only fulfillment update: validates status transition + required fields under a row lock, stamps confirmed/shipped/invoiced/delivered timestamps, returns previous_status so the app emails only on a real change.';

-- ─────────────────────────────────────────────
-- 4. create_order without the org-pricing override.
--    Identical to 20261222000000 except: no org price lookup;
--    org_id still stamped. Table org_pricing is kept, unused.
-- ─────────────────────────────────────────────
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

  -- The caller's organization is stamped on the order for
  -- reporting/personalization. It no longer affects pricing:
  -- the per-organization price override was removed 2026-12-22
  -- (its table is kept, unused by ordering).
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
  -- sell_price (the distributor list price, shown to customers
  -- as an estimate). No per-organization price override: removed
  -- 2026-12-22. The product must be visible + sell-priced +
  -- non-archived.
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
  'Single atomic order path: validates caller via assert_can_order, prices lines server-side from sell_price (no per-organization override since 2026-12-22), inserts order + items with GC-#### number, decrements stock once per item. p_client_request_id makes retries idempotent.';

commit;

-- 4) Verify (expect: 10 fulfillment columns; status check with
--    confirmed/invoiced/delivered; both functions present;
--    create_order body has NO org price lookup; backup tables
--    all rowsecurity = true; anon has no execute on either fn).
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'orders'
  and column_name in (
    'final_total', 'confirmed_at', 'carrier', 'tracking_number',
    'shipped_at', 'invoice_number', 'invoice_amount',
    'invoice_terms', 'invoiced_at', 'delivered_at'
  )
order by column_name;

select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.orders'::regclass and contype = 'c'
  and pg_get_constraintdef(oid) ilike '%status%';

select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute,
       (pg_get_functiondef(p.oid) ilike '%from public.org_pricing%') as has_org_price_lookup
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('create_order', 'admin_update_order_fulfillment');

select relname, relrowsecurity as rls_enabled
from pg_class
where relnamespace = 'public'::regnamespace
  and relname like '%\_backup\_%'
order by relname;

select status, count(*) as orders from public.orders group by status order by status;
