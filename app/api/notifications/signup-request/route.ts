import { NextResponse } from 'next/server';
import { createSessionSupabaseClient } from '@/lib/supabase-server';
import { logger } from '@/lib/logger';
import { parseProfile } from '@/lib/profile';
import { createRateLimiter } from '@/lib/rate-limit';
import { syncSignupToGoHighLevel } from '@/lib/gohighlevel';
import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';
import {
  buildSignupRequestNotification,
  sendAccountNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';

// Signup-request admin alert. The login page calls this right
// after a successful sign-up (immediate session, or return from
// the email-confirmation link) so Colin hears about a pending
// account without polling the admin panel.
//
// Trust model: authenticated only; the profile is read with the
// caller's own session (RLS-scoped to their row), the alert
// recipient and content are built server-side from that profile,
// and nothing in the request body is read. Only a still-pending
// profile alerts. Dedupe is layered: an in-memory per-user set
// here (bounds repeats within one serverless instance, including
// before the account_notifications migration is applied) plus
// the queue_account_notification RPC's durable dedupe once it is.
// Email failure never fails signup: this route reports the
// delivery status but the account already exists either way.

const limiter = createRateLimiter({
  maxRequests: 3,
  windowMs: 60 * 60 * 1000,
});

// Users whose signup alert this instance has already attempted.
// Bounded: cleared wholesale if it ever grows past the cap
// (durable dedupe in the database is the real guard).
const alertedUserIds = new Set<string>();
const MAX_ALERTED_TRACKED = 4096;

export async function POST() {
  try {
    const supabase = await createSessionSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in.' },
        { status: 401 }
      );
    }

    if (limiter.isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait and try again.' },
        { status: 429 }
      );
    }

    const { data: profileRow, error: profileError } = await supabase
      .from('profiles')
      .select(
        'user_id, email, full_name, phone, company_name, organization_id, approval_status, created_at, updated_at'
      )
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const profile = parseProfile(profileRow);
    if (!profile) {
      return NextResponse.json(
        { success: true, status: 'skipped', reason: 'no_profile' },
        { status: 200 }
      );
    }
    if (profile.approvalStatus !== 'pending') {
      return NextResponse.json(
        { success: true, status: 'skipped', reason: 'not_pending' },
        { status: 200 }
      );
    }
    // CRM: pending-approval contact (tag + approval_status field).
    // Before the alert dedupe so a repeat call can heal a missed
    // sync; the upsert/tag calls are idempotent, rate-limited
    // above, non-blocking, and no-op when GoHighLevel is unset.
    const signupEmail = profile.email ?? user.email ?? null;
    if (signupEmail) {
      scheduleGoHighLevelSync(() =>
        syncSignupToGoHighLevel({
          email: signupEmail,
          name: profile.fullName,
          phone: profile.phone,
          companyName: profile.companyName,
        })
      );
    }
    if (alertedUserIds.has(user.id)) {
      return NextResponse.json(
        { success: true, status: 'deduped' },
        { status: 200 }
      );
    }

    const [result] = await sendAccountNotifications(
      supabase as unknown as NotificationRpcClient,
      user.id,
      [
        buildSignupRequestNotification({
          userId: user.id,
          email: profile.email ?? user.email ?? null,
          fullName: profile.fullName,
          companyName: profile.companyName,
          phone: profile.phone,
        }),
      ]
    );

    // Remember only attempts that definitely landed (sent) or
    // were already landed (deduped). A failed attempt — notably
    // provider_not_configured before Resend is set up — is NOT
    // remembered: env vars can be added without this instance
    // being recycled, and remembering it would permanently
    // swallow the alert for this account. Retries are bounded
    // by the rate limiter above and the database dedupe (which
    // likewise exempts failed/provider_not_configured rows).
    if (result && result.status !== 'failed') {
      if (alertedUserIds.size >= MAX_ALERTED_TRACKED) {
        alertedUserIds.clear();
      }
      alertedUserIds.add(user.id);
    }

    return NextResponse.json({
      success: true,
      status: result?.status ?? 'failed',
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Failed to send signup alert';
    logger.error('Signup-request alert failed', { error: message });
    // Never surface as a signup failure; the account exists and
    // the pending queue in admin is the source of truth.
    return NextResponse.json(
      { success: false, status: 'failed' },
      { status: 200 }
    );
  }
}
