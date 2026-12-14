-- ============================================================
-- Step 3 trustworthy ordering + notifications
--
-- DO NOT APPLY without Colin's approval. Built locally 2026-12-13
-- on branch steps3-5; production is unchanged until Colin approves
-- applying this migration and deploying the matching code
-- (migration first — the new code calls create_order and selects
-- the new columns).
--
-- Prerequisites: Step 1 (20261212000000: is_admin(),
-- stock_decrements, owner-scoped order policies) and Step 2
-- (20261213000000: products.sell_price / is_visible) applied.
--
-- What this does:
--   0. order_items canonicalization. Production schema verified
--      2026-12-13 (information_schema): order_items(id uuid NOT
--      NULL, order_id uuid, product_id bigint, qty integer,
--      price_at_purchase numeric) — there is NO sku and NO
--      quantity column in production, despite earlier notes.
--      This migration adds sku + quantity, backfills quantity
--      from legacy qty, ensures id has a gen_random_uuid()
--      default, relaxes NOT NULL on legacy product_id/qty so
--      they cannot block canonical inserts, and adds the
--      sku -> products(sku) FK (NOT VALID, then validated;
--      legacy rows keep sku NULL, which the FK allows, and the
--      FK is what PostgREST needs for the order_items ->
--      products(name) embeds in history/admin). Legacy
--      product_id/qty columns are left in place.
--   1. orders gains order_number (human-readable GC-#### from a
--      sequence, unique, backfilled), po_number, delivery_address,
--      notes, and total (server-computed by create_order).
--   2. public.create_order(p_items, p_po_number,
--      p_delivery_address, p_notes) — SECURITY DEFINER, one
--      transaction: validates the caller, aggregates duplicate
--      SKUs, locks each product row, requires visible + sell-priced
--      (> 0) + non-archived, prices from the database (never the
--      browser), inserts order + items, decrements stock exactly
--      once per item (stock_decrements replay guard from Step 1),
--      and returns {order_id, order_number, total, items}.
--      Invalid lines raise a plain-language exception listing the
--      unavailable SKUs; the whole order rolls back.
--      Step 4 seam: public.assert_can_order() is called first;
--      today it only requires authentication, so existing users
--      keep ordering. Step 4 adds the approval check there.
--   3. Bypass lockdown: direct INSERT on orders / order_items is
--      revoked from authenticated (and the Step 1 insert policies
--      are dropped), so orders can only be created through
--      create_order. Admins keep select / update (status) / delete
--      — the admin API only reads orders and updates status
--      (verified by grep 2026-12-13; no admin insert path exists).
--      decrement_product_stock execute is revoked from
--      authenticated/anon/public: create_order decrements inline,
--      so the standalone function is internal-only now (kept for
--      rollback compatibility).
--   4. public.order_notifications logs every order email
--      (kind, recipient, subject, status queued/sent/failed,
--      error, timestamps). RLS: admins read; nobody inserts,
--      updates, or deletes directly — the API writes through the
--      SECURITY DEFINER queue_order_notification /
--      mark_order_notification RPCs, which only allow the order's
--      owner (or an admin) to log against their own order.
--   5. Cleanup of the pre-pilot test orders (see the CLEANUP
--      section for the exact criteria and why they are safe),
--      including restoring any stock they decremented.
--
-- Idempotent: safe to re-run. Columns/indexes use IF NOT EXISTS,
-- backfills only touch rows still missing values, functions are
-- CREATE OR REPLACE, policies are dropped before recreation, and
-- the cleanup deletes nothing on a second run.
--
-- Rollback (manual, if ever needed — if Step 4 has been applied,
-- roll Step 4 back FIRST, then this file; take backup tables of orders,
-- order_items, and products first, per Colin's safety-net rule;
-- the test-order cleanup in step 5 is NOT reversible):
--   drop function if exists public.create_order(jsonb, text, text, text);
--   drop function if exists public.queue_order_notification(uuid, text, text, text);
--   drop function if exists public.mark_order_notification(uuid, text, text);
--   drop function if exists public.assert_can_order();
--   drop table if exists public.order_notifications;
--   drop index if exists public.orders_order_number_key;
--   alter table public.orders
--     drop column if exists order_number,
--     drop column if exists po_number,
--     drop column if exists delivery_address,
--     drop column if exists notes,
--     drop column if exists total;
--   drop sequence if exists public.order_number_seq;
--   -- order_items canonicalization (legacy qty/product_id and
--   -- the id default are left in place; dropping sku/quantity
--   -- loses canonical line data, restore from backup instead if
--   -- orders were placed after this migration):
--   alter table public.order_items
--     drop constraint if exists order_items_sku_fkey;
--   alter table public.order_items
--     drop column if exists sku,
--     drop column if exists quantity;
--   -- Restore the Step 1 direct-insert path:
--   grant insert on table public.orders to authenticated;
--   grant insert on table public.order_items to authenticated;
--   create policy "Users create their own orders"
--     on public.orders for insert to authenticated
--     with check (
--       auth.uid() = user_id
--       and status = 'pending'
--       and org_id is null
--       and (user_email is null or lower(user_email) = lower(auth.jwt() ->> 'email'))
--       and (modified_by is null or modified_by = auth.uid())
--     );
--   create policy "Users insert items into their own orders"
--     on public.order_items for insert to authenticated
--     with check (
--       public.is_admin()
--       or exists (
--         select 1 from public.orders o
--         where o.id = order_items.order_id
--           and o.user_id = auth.uid()
--           and o.status = 'pending'
--           and o.created_at > now() - interval '15 minutes'
--       )
--     );
--   grant execute on function public.decrement_product_stock(text, integer)
--     to authenticated;
-- ============================================================

-- ─────────────────────────────────────────────
-- 0. ORDER_ITEMS CANONICALIZATION (must precede every statement
-- below that references order_items.sku / quantity).
-- Production (verified 2026-12-13): order_items(id uuid NOT NULL,
-- order_id uuid, product_id bigint, qty integer,
-- price_at_purchase numeric) — no sku, no quantity. Add the
-- canonical columns, backfill quantity from legacy qty, and add
-- the sku FK. Idempotent: columns use IF NOT EXISTS, the
-- backfill only fills NULLs, the FK is added once and VALIDATE
-- is a no-op scan once valid.
-- ─────────────────────────────────────────────
alter table public.order_items
  add column if not exists sku text,
  add column if not exists quantity integer;

comment on column public.order_items.sku is
  'Canonical product SKU (Step 3). NULL on pre-Step-3 legacy rows, which only carry product_id/qty.';
comment on column public.order_items.quantity is
  'Canonical line quantity (Step 3), backfilled from legacy qty.';

-- Backfill quantity from legacy qty where that column exists.
-- Legacy sku cannot be backfilled (product_id is a bigint with no
-- known mapping to products.sku), so legacy rows keep sku NULL;
-- the cleanup in section 5 deletes the pre-pilot test orders and
-- their items anyway.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'order_items'
      and column_name = 'qty'
  ) then
    execute 'update public.order_items set quantity = qty where quantity is null and qty is not null';
    -- Legacy columns must not block canonical inserts that do
    -- not supply them.
    execute 'alter table public.order_items alter column qty drop not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'order_items'
      and column_name = 'product_id'
  ) then
    execute 'alter table public.order_items alter column product_id drop not null';
  end if;
end $$;

-- create_order inserts order_items without an id.
alter table public.order_items
  alter column id set default gen_random_uuid();

-- FK sku -> products(sku): needed for referential integrity and
-- for the PostgREST order_items -> products(name) embeds used by
-- order history / admin. Added NOT VALID then validated: legacy
-- rows have sku NULL (allowed by FKs), and every non-null sku
-- written since canonicalization came from create_order, which
-- only accepts SKUs present in products — so validation cannot
-- fail on existing data. ON DELETE RESTRICT matches the
-- pre-existing assumption that ordered products cannot vanish.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'order_items_sku_fkey'
      and conrelid = 'public.order_items'::regclass
  ) then
    alter table public.order_items
      add constraint order_items_sku_fkey
      foreign key (sku) references public.products (sku)
      on delete restrict
      not valid;
  end if;
end $$;

alter table public.order_items
  validate constraint order_items_sku_fkey;

-- ─────────────────────────────────────────────
-- 1. ORDERS: order number + checkout fields + server total
-- ─────────────────────────────────────────────
alter table public.orders
  add column if not exists order_number text,
  add column if not exists po_number text,
  add column if not exists delivery_address text,
  add column if not exists notes text,
  add column if not exists total numeric(12,2) not null default 0;

comment on column public.orders.order_number is
  'Human-readable order number (GC-####) from public.order_number_seq, assigned by create_order.';
comment on column public.orders.po_number is
  'Customer purchase-order number from checkout (optional).';
comment on column public.orders.delivery_address is
  'Delivery address from checkout (optional).';
comment on column public.orders.notes is
  'Customer notes from checkout (optional).';
comment on column public.orders.total is
  'Server-computed order total (sum of line totals at sell price), set by create_order. Never client-supplied.';

-- Length / sanity checks matching the API validation in
-- lib/orders.ts, so no other writer can store oversized fields.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_po_number_length') then
    alter table public.orders
      add constraint orders_po_number_length
      check (po_number is null or char_length(po_number) <= 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_delivery_address_length') then
    alter table public.orders
      add constraint orders_delivery_address_length
      check (delivery_address is null or char_length(delivery_address) <= 500);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_notes_length') then
    alter table public.orders
      add constraint orders_notes_length
      check (notes is null or char_length(notes) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_total_nonnegative') then
    alter table public.orders
      add constraint orders_total_nonnegative check (total >= 0);
  end if;
end $$;

create sequence if not exists public.order_number_seq start with 1001;

comment on sequence public.order_number_seq is
  'Backs orders.order_number (GC-####). Starts at 1001 so pilot orders read GC-1001, GC-1002, ...';

-- ─────────────────────────────────────────────
-- 5. CLEANUP: pre-pilot test orders (runs before the backfills so
-- deleted orders consume no order numbers).
--
-- Exact criteria: status = 'pending' AND created_at before
-- midnight America/Phoenix on 2026-12-13. That is the set of 9
-- pending test orders (6 items) found in the audit. Why date +
-- status alone is safe here: no real customers exist yet — public
-- sign-ups were open only briefly, were closed in Step 1
-- (2026-12-12), and the only auth users are Colin (admin) and his
-- test account, so every pending order from before 2026-12-13 is
-- a test order by construction, whatever email it carries (some
-- may have a null or spoofed user_email, which is why the guard
-- deliberately does not filter on email). Orders from 2026-12-13
-- onward (Step 2 verification) and any non-pending order are
-- untouched.
--
-- Stock those orders decremented is restored before their
-- stock_decrements rows are deleted, per the Step 3 plan
-- ("clean up the 9 pending test orders and any stock they
-- decremented").
-- ─────────────────────────────────────────────
do $$
declare
  v_test_order_ids uuid[];
begin
  select array_agg(id)
    into v_test_order_ids
  from public.orders
  where status = 'pending'
    and created_at < timestamptz '2026-12-13 00:00:00 America/Phoenix';

  if v_test_order_ids is null then
    return;
  end if;

  -- Restore decremented stock.
  update public.products p
  set quantity_on_hand = coalesce(p.quantity_on_hand, 0) + restored.qty
  from (
    select sd.sku, sum(sd.quantity) as qty
    from public.stock_decrements sd
    join public.order_items oi on oi.id = sd.order_item_id
    where oi.order_id = any (v_test_order_ids)
    group by sd.sku
  ) restored
  where p.sku = restored.sku;

  delete from public.stock_decrements sd
  using public.order_items oi
  where sd.order_item_id = oi.id
    and oi.order_id = any (v_test_order_ids);

  delete from public.order_items
  where order_id = any (v_test_order_ids);

  delete from public.orders
  where id = any (v_test_order_ids);
end $$;

-- Backfill order numbers for any surviving orders, oldest first.
-- (lpad would truncate past 9999, hence the case.)
do $$
declare
  v_order record;
  v_number bigint;
begin
  for v_order in
    select id from public.orders
    where order_number is null
    order by created_at, id
  loop
    v_number := nextval('public.order_number_seq');
    update public.orders
    set order_number = 'GC-' || case
      when v_number < 10000 then lpad(v_number::text, 4, '0')
      else v_number::text
    end
    where id = v_order.id;
  end loop;
end $$;

create unique index if not exists orders_order_number_key
  on public.orders (order_number);

alter table public.orders
  alter column order_number set not null;

-- Backfill totals for surviving legacy orders from their items.
-- create_order always sets a positive total, so total = 0 only
-- ever means "legacy row not yet backfilled".
update public.orders o
set total = coalesce((
  select sum(oi.quantity * oi.price_at_purchase)
  from public.order_items oi
  where oi.order_id = o.id
), 0)
where o.total = 0;

-- ─────────────────────────────────────────────
-- 4. ORDER_NOTIFICATIONS: email log, admin-read only.
-- ─────────────────────────────────────────────
create table if not exists public.order_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('new_order_admin', 'order_confirmation', 'order_status')),
  recipient text not null,
  subject text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_order_notifications_order
  on public.order_notifications (order_id);
create index if not exists idx_order_notifications_status_created
  on public.order_notifications (status, created_at desc);

alter table public.order_notifications enable row level security;

drop policy if exists "Admins read order notifications" on public.order_notifications;
create policy "Admins read order notifications"
  on public.order_notifications
  for select
  to authenticated
  using (public.is_admin());

-- No direct writes from any client role: the queue/mark RPCs below
-- (SECURITY DEFINER) are the only write path. Select is granted so
-- the admin panel can read through RLS.
revoke all on table public.order_notifications from public;
revoke all on table public.order_notifications from anon;
revoke all on table public.order_notifications from authenticated;
grant select on table public.order_notifications to authenticated;

comment on table public.order_notifications is
  'Log of order emails (new-order alert, customer confirmation, status change). Admin-read only; written via queue/mark_order_notification RPCs. Undelivered rows (status <> sent) surface in the admin panel.';

-- ─────────────────────────────────────────────
-- 2a. assert_can_order(): the Step 4 approval seam.
-- Today: authentication only, so existing users keep ordering.
-- Step 4 replaces this body with the approval/org check; nothing
-- else in create_order changes.
-- ─────────────────────────────────────────────
create or replace function public.assert_can_order()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Unauthorized. Please log in.';
  end if;
  -- Database-level rate limit matching the API route (10 orders /
  -- 10 minutes): create_order is callable directly via PostgREST,
  -- so the in-memory API limiter alone cannot bound order spam
  -- (which also skips the API-side notification emails).
  if (
    select count(*)
    from public.orders
    where user_id = auth.uid()
      and created_at > now() - interval '10 minutes'
  ) >= 10 then
    raise exception
      'Too many order requests. Please wait a few minutes and try again.';
  end if;
  -- STEP 4 SEAM: require an approved account (and org membership)
  -- here before scan/order privileges activate. Do not add the
  -- check anywhere else — create_order is the single order path.
end;
$$;

revoke all on function public.assert_can_order() from public;
revoke all on function public.assert_can_order() from anon;
revoke all on function public.assert_can_order() from authenticated;

comment on function public.assert_can_order() is
  'Gate called by create_order before an order is accepted. Step 3: authentication only. Step 4 adds the account-approval check here. Internal-only.';

-- ─────────────────────────────────────────────
-- 2b. create_order(): the single, atomic order path.
-- p_items is a jsonb array of {"sku": text, "quantity": int};
-- any client-supplied price in it is ignored. Checkout fields are
-- optional and length-checked again here (the API validates too).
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
  -- sell_price. Hidden, unpriced, archived, or unknown SKUs reject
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
    user_id, user_email, status, order_number,
    po_number, delivery_address, notes, total
  ) values (
    v_uid, v_email, 'pending', v_order_number,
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
  'Single atomic order path (Step 3): validates caller via assert_can_order, prices lines from products.sell_price (visible + priced + non-archived only), inserts order + items with a GC-#### order number and server total, decrements stock once per item. Authenticated-only.';

-- ─────────────────────────────────────────────
-- 4b. Notification log RPCs. The API runs with the customer's (or
-- admin's) session, and direct inserts are revoked, so logging
-- goes through these definer functions. A caller may only log
-- against their own order (admins against any), with a known kind
-- and bounded fields — they cannot forge another customer's log.
-- ─────────────────────────────────────────────
create or replace function public.queue_order_notification(
  p_order_id uuid,
  p_kind text,
  p_recipient text,
  p_subject text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_notification_id uuid;
begin
  if v_uid is null then
    raise exception 'Unauthorized. Please log in.';
  end if;
  if p_kind not in ('new_order_admin', 'order_confirmation', 'order_status') then
    raise exception 'Invalid notification kind.';
  end if;
  if p_recipient is null
     or char_length(btrim(p_recipient)) > 254
     or position('@' in btrim(p_recipient)) < 2 then
    raise exception 'Invalid notification recipient.';
  end if;
  if p_subject is null or char_length(btrim(p_subject)) = 0
     or char_length(p_subject) > 300 then
    raise exception 'Invalid notification subject.';
  end if;
  if not exists (
    select 1 from public.orders o
    where o.id = p_order_id
      and (o.user_id = v_uid or public.is_admin())
  ) then
    raise exception 'Order not found.';
  end if;
  -- Flood guard: a customer can call this RPC directly for their
  -- own order; cap queued rows per order per hour so fake
  -- notifications cannot push real failures out of the admin
  -- undelivered panel (which shows the latest 50).
  if (
    select count(*)
    from public.order_notifications
    where order_id = p_order_id
      and created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'Too many notifications for this order.';
  end if;

  insert into public.order_notifications (order_id, kind, recipient, subject)
  values (p_order_id, p_kind, btrim(p_recipient), p_subject)
  returning id into v_notification_id;

  return v_notification_id;
end;
$$;

revoke all on function public.queue_order_notification(uuid, text, text, text) from public;
revoke all on function public.queue_order_notification(uuid, text, text, text) from anon;
grant execute on function public.queue_order_notification(uuid, text, text, text) to authenticated;

create or replace function public.mark_order_notification(
  p_notification_id uuid,
  p_status text,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Unauthorized. Please log in.';
  end if;
  if p_status not in ('queued', 'sent', 'failed') then
    raise exception 'Invalid notification status.';
  end if;

  update public.order_notifications n
  set status = p_status,
      error = left(p_error, 500),
      sent_at = case when p_status = 'sent' then now() else n.sent_at end
  from public.orders o
  where n.id = p_notification_id
    and n.status = 'queued'
    and o.id = n.order_id
    and (o.user_id = v_uid or public.is_admin());

  if not found then
    raise exception 'Notification not found.';
  end if;
end;
$$;

revoke all on function public.mark_order_notification(uuid, text, text) from public;
revoke all on function public.mark_order_notification(uuid, text, text) from anon;
grant execute on function public.mark_order_notification(uuid, text, text) to authenticated;

comment on function public.queue_order_notification(uuid, text, text, text) is
  'Logs an order notification (status queued) for the caller''s own order, or any order for admins. Returns the notification id.';
comment on function public.mark_order_notification(uuid, text, text) is
  'Records a notification delivery outcome (queued/sent/failed) for the caller''s own order, or any order for admins.';

-- ─────────────────────────────────────────────
-- 3. BYPASS LOCKDOWN: orders only via create_order.
-- Drop the Step 1 direct-insert policies and revoke the table
-- INSERT privilege from authenticated, so neither a customer nor
-- an admin session can insert orders/items directly (admins keep
-- select/update/delete for status management; the service role
-- is unaffected). decrement_product_stock becomes internal-only:
-- create_order decrements inline under the same replay guard.
-- ─────────────────────────────────────────────
drop policy if exists "Users create their own orders" on public.orders;
drop policy if exists "Users insert items into their own orders" on public.order_items;

revoke insert on table public.orders from public;
revoke insert on table public.orders from anon;
revoke insert on table public.orders from authenticated;
revoke insert on table public.order_items from public;
revoke insert on table public.order_items from anon;
revoke insert on table public.order_items from authenticated;

revoke all on function public.decrement_product_stock(text, integer) from public;
revoke all on function public.decrement_product_stock(text, integer) from anon;
revoke all on function public.decrement_product_stock(text, integer) from authenticated;

comment on function public.decrement_product_stock(text, integer) is
  'Internal-only since Step 3: create_order decrements stock inline with the same stock_decrements replay guard. Kept for rollback; no client role may execute it.';
