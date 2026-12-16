-- ============================================================
-- Account notifications: signup-request admin alert +
-- account-approved customer email log.
--
-- DO NOT APPLY without Colin's approval. Built locally
-- 2026-12-16; production is unchanged until Colin/coordinator
-- applies this migration. The matching code degrades gracefully
-- before it is applied: the queue RPC errors, the failure is
-- logged, and delivery is still attempted via Resend when
-- configured (otherwise logged as failed/provider_not_configured
-- in server logs only).
--
-- Why a new table: public.order_notifications cannot hold these
-- rows (order_id is NOT NULL, kind check allows only the three
-- order kinds).
--
-- Prerequisites: Step 1 (public.is_admin()) and Step 4
-- (public.profiles with approval_status) applied.
--
-- Idempotent: safe to re-run.
--
-- Rollback (manual; back up the table first if rows matter):
--   drop function if exists public.queue_account_notification(uuid, text, text, text);
--   drop function if exists public.mark_account_notification(uuid, text, text);
--   drop table if exists public.account_notifications;
-- ============================================================

create table if not exists public.account_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('signup_request_admin', 'account_approved')),
  recipient text not null,
  subject text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists idx_account_notifications_user
  on public.account_notifications (user_id, kind, created_at desc);
create index if not exists idx_account_notifications_status_created
  on public.account_notifications (status, created_at desc);

alter table public.account_notifications enable row level security;

drop policy if exists "Admins read account notifications" on public.account_notifications;
create policy "Admins read account notifications"
  on public.account_notifications
  for select
  to authenticated
  using (public.is_admin());

-- No direct writes from any client role: the queue/mark RPCs
-- below (SECURITY DEFINER) are the only write path.
revoke all on table public.account_notifications from public;
revoke all on table public.account_notifications from anon;
revoke all on table public.account_notifications from authenticated;
grant select on table public.account_notifications to authenticated;

comment on table public.account_notifications is
  'Log of account emails (signup-request admin alert, account-approved customer email). Admin-read only; written via queue/mark_account_notification RPCs. Undelivered rows (status <> sent) surface in the admin panel.';

-- Queue one account notification, or return NULL when deduped:
--   * signup_request_admin: caller must be the account owner and
--     the profile must still be pending. Deduped forever once
--     sent, for 24h after a queued attempt, and for 1h after a
--     failed attempt — EXCEPT failed/provider_not_configured
--     rows, which never dedupe: before Resend is configured
--     every alert fails that way, and deduping on it would
--     permanently swallow the alert once the provider is set
--     up. Retries stay bounded by the route rate limiter, the
--     client flag (written only after sent/deduped), and the
--     flood cap below.
--   * account_approved: admins only. Deduped for 1h after a
--     sent/queued attempt (double-click / re-approve), 10
--     minutes after a failed attempt, and never deduped by a
--     failed/provider_not_configured row, so re-approving after
--     Resend is configured re-sends an approval email that
--     could not be delivered the first time.
-- A queued row alone never sends email; delivery happens only in
-- the API routes, which build the recipient server-side. A
-- direct RPC caller can therefore only pollute the log, which
-- the dedupe + flood caps bound.
create or replace function public.queue_account_notification(
  p_user_id uuid,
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
  if p_kind not in ('signup_request_admin', 'account_approved') then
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

  if p_kind = 'signup_request_admin' then
    if p_user_id <> v_uid and not public.is_admin() then
      raise exception 'Account not found.';
    end if;
    if not exists (
      select 1 from public.profiles p
      where p.user_id = p_user_id
        and p.approval_status = 'pending'
    ) then
      -- Already approved/disabled (or no profile): nothing to
      -- alert about. NULL = deduped/no-op for the caller.
      return null;
    end if;
  else
    if not public.is_admin() then
      raise exception 'Unauthorized.';
    end if;
    if not exists (
      select 1 from public.profiles p where p.user_id = p_user_id
    ) then
      raise exception 'Account not found.';
    end if;
  end if;

  -- Serialize concurrent queue calls for the same account+kind
  -- so the dedupe check below cannot race into duplicates.
  perform pg_advisory_xact_lock(
    hashtext('account_notification:' || p_user_id::text || ':' || p_kind)
  );

  if p_kind = 'signup_request_admin' and exists (
    select 1 from public.account_notifications n
    where n.user_id = p_user_id
      and n.kind = p_kind
      and (
        n.status = 'sent'
        or (n.status = 'queued'
          and n.created_at > now() - interval '24 hours')
        or (n.status = 'failed'
          and coalesce(n.error, '') <> 'provider_not_configured'
          and n.created_at > now() - interval '1 hour')
      )
  ) then
    return null;
  end if;

  if p_kind = 'account_approved' and exists (
    select 1 from public.account_notifications n
    where n.user_id = p_user_id
      and n.kind = p_kind
      and (
        (n.status in ('sent', 'queued')
          and n.created_at > now() - interval '1 hour')
        or (n.status = 'failed'
          and coalesce(n.error, '') <> 'provider_not_configured'
          and n.created_at > now() - interval '10 minutes')
      )
  ) then
    return null;
  end if;

  -- Flood guard per account, matching the order-notification cap.
  if (
    select count(*)
    from public.account_notifications
    where user_id = p_user_id
      and created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'Too many notifications for this account.';
  end if;

  insert into public.account_notifications (user_id, kind, recipient, subject)
  values (p_user_id, p_kind, btrim(p_recipient), p_subject)
  returning id into v_notification_id;

  return v_notification_id;
end;
$$;

revoke all on function public.queue_account_notification(uuid, text, text, text) from public;
revoke all on function public.queue_account_notification(uuid, text, text, text) from anon;
grant execute on function public.queue_account_notification(uuid, text, text, text) to authenticated;

create or replace function public.mark_account_notification(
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

  update public.account_notifications n
  set status = p_status,
      error = left(p_error, 500),
      sent_at = case when p_status = 'sent' then now() else n.sent_at end
  where n.id = p_notification_id
    and n.status = 'queued'
    and (n.user_id = v_uid or public.is_admin());

  if not found then
    raise exception 'Notification not found.';
  end if;
end;
$$;

revoke all on function public.mark_account_notification(uuid, text, text) from public;
revoke all on function public.mark_account_notification(uuid, text, text) from anon;
grant execute on function public.mark_account_notification(uuid, text, text) to authenticated;

comment on function public.queue_account_notification(uuid, text, text, text) is
  'Logs an account notification (status queued), or returns NULL when deduped/not applicable. Signup alerts: account owner (pending profile) or admin. Approval emails: admin only.';
comment on function public.mark_account_notification(uuid, text, text) is
  'Records an account notification delivery outcome (queued/sent/failed) for the account owner or an admin.';
