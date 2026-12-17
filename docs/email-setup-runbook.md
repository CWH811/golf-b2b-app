# GCore email setup runbook (Resend + info@ forwarding)

Goal: order alerts, customer confirmations, signup-request
alerts, and account-approved emails actually send from
`GCore <info@gcoregolf.com>`, replies land in Colin's inbox,
and mail sent **to** info@gcoregolf.com forwards to Colin too.

The code is already built and ready to fire
(`lib/notifications.ts`). Until the env vars below are set,
every email is logged as `failed / provider_not_configured`
(order emails in `order_notifications`, account emails in
`account_notifications` once migration
`20261217000000_account_notifications.sql` is applied) and
shows in the admin panel's Undelivered Notifications section.
Nothing breaks; emails just do not send yet.

No spend without Colin's approval: Resend's free tier and
free forwarding tiers below are enough for pilot volume.
Do not upgrade anything or buy a mailbox without asking.

## 1. Resend account + domain (Colin, ~10 minutes)

1. Sign up at resend.com (free tier).
2. Domains → Add Domain → `gcoregolf.com`.
3. Resend shows DNS records to add at the DNS host. The
   pattern (exact values come from Resend's screen — copy
   those, not these placeholders):

   | Type | Host/Name | Value | Purpose |
   | --- | --- | --- | --- |
   | TXT | `resend._domainkey` | `p=<long DKIM public key>` | DKIM signing |
   | MX | `send` | `feedback-smtp.<region>.amazonses.com` (priority 10) | Bounce/feedback handling for the sending subdomain |
   | TXT | `send` | `v=spf1 include:amazonses.com ~all` | SPF for the sending subdomain |
   | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:info@gcoregolf.com` | DMARC monitoring (start at `p=none`; tighten later) |

   Notes:
   - These records live on subdomains (`send.`, `resend._domainkey.`)
     and do not disturb existing records on the root domain,
     except DMARC which is new. Screenshot/export current DNS
     first (see `docs/backup-runbook.md`).
   - If a root SPF TXT already exists, do not add a second one;
     merge `include:` mechanisms into the single record.
   - Wait for Resend to show the domain as **Verified**
     (minutes to a few hours depending on DNS TTL).
4. API Keys → Create API Key (sending access is enough).
   Copy it once; it is shown only at creation.

## 2. Vercel env vars

Vercel project → Settings → Environment Variables (Production,
and Preview if wanted), then redeploy:

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | The Resend API key from step 1 |
| `NOTIFY_FROM_EMAIL` | `GCore <info@gcoregolf.com>` |
| `NOTIFY_REPLY_TO_EMAIL` | `arrowheadcolin@gmail.com` (this is also the code default; set it explicitly so it is visible) |
| `ORDER_NOTIFY_EMAIL` | Optional override for where admin alerts go; leave unset to use the default inbox |

Never commit the API key to git or paste it into chat.

## 3. Apply the account-notifications migration

Order emails log without this; signup/approval emails need it
for the admin-panel log and durable dedupe (they still attempt
delivery without it).

1. Run a data export first (`docs/backup-runbook.md`).
2. Supabase dashboard → SQL Editor → paste
   `supabase/migrations/20261217000000_account_notifications.sql`
   → Run. It is idempotent and includes rollback SQL in its
   header comment.

## 4. info@gcoregolf.com inbound forwarding

info@ is the public contact address and the email From, but
has no mailbox. Replies to order/account emails already go to
Colin's inbox via `reply_to`. Forwarding covers people who
write to info@ directly. Free options (pick one; no spend
without approval):

- **ImprovMX** (free tier): add domain, create alias
  `info@gcoregolf.com` → Colin's inbox, add the MX records it
  shows (`mx1.improvmx.com` priority 10, `mx2.improvmx.com`
  priority 20) plus its SPF TXT (`v=spf1 include:spf.improvmx.com ~all`)
  merged into the root SPF if one exists.
- **Forward Email** (free tier): similar MX + TXT verification.
- **Cloudflare Email Routing** (free, if DNS moves to
  Cloudflare): routing rule info@ → Colin's inbox; adds its
  own MX/SPF records automatically.

Watch for MX conflicts: only one provider's MX records should
be on the root domain. The Resend MX is on the `send.`
subdomain and does not conflict.

## 5. Test end to end

1. **Order email:** sign in as an approved test account, place
   a small order. Expect: admin alert in Colin's inbox,
   confirmation in the customer inbox, From
   `GCore <info@gcoregolf.com>`, Reply goes to Colin.
2. **Signup alert:** create a new test account. Expect the
   `[GCore] New account awaiting approval` alert.
3. **Approval email:** approve that account in Admin →
   Customers. Expect `Your GCore account is approved` in the
   test inbox.
4. **Admin panel:** Undelivered Notifications should be empty
   for these (status `sent` rows clear from the panel). Old
   `provider_not_configured` rows from before setup stay
   listed — they are history, not new failures; check dates.
5. **Inbound:** send a test message to info@gcoregolf.com from
   an outside address; confirm it lands in Colin's inbox.
6. If anything fails, the admin panel row shows the provider
   error (e.g. `provider_error_422` usually means the From
   domain is not verified yet).

## What sends what (reference)

| Email | Trigger | To |
| --- | --- | --- |
| New-order alert | Order placed / reordered | Admin inbox |
| Order confirmation | Order placed / reordered | Customer |
| Order status | Admin changes order status | Customer |
| Signup-request alert | New account created (pending) | Admin inbox |
| Account approved | Admin approves a pending/disabled account | Customer |

<!-- Resend connected 2026-12-17 -->
