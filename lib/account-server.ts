// Step 4 server-side approval check for API routes.
//
// The scan route is the one privilege that is not already gated by
// the database (ordering is gated inside create_order via
// assert_can_order). It calls public.is_approved() — true for
// admins and approved profiles — with the caller's own session, so
// the check cannot be spoofed from the browser. Fail closed: if
// the check itself errors (e.g. Step 4 migration not applied yet),
// scanning is refused rather than silently allowed.

import {
  ACCOUNT_DISABLED_MESSAGE,
  ACCOUNT_PENDING_MESSAGE,
  isApprovalStatus,
  type ApprovalStatus,
} from '@/lib/profile';
import { logger } from '@/lib/logger';

export interface AccountGateClient {
  rpc: (
    fn: string
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => {
        maybeSingle: () => PromiseLike<{
          data: { approval_status?: unknown } | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

export type AccountGateResult =
  | { ok: true }
  | { ok: false; status: 403 | 500; error: string; approvalStatus: ApprovalStatus | null };

export async function requireApprovedAccount(
  supabase: AccountGateClient,
  userId: string
): Promise<AccountGateResult> {
  const { data, error } = await supabase.rpc('is_approved');
  if (error) {
    logger.error('is_approved check failed', { error: error.message });
    return {
      ok: false,
      status: 500,
      error: 'Could not verify your account status. Please try again.',
      approvalStatus: null,
    };
  }
  if (data === true) {
    return { ok: true };
  }

  // Not approved: read the caller's own profile (RLS-scoped) only
  // to pick the right message. A missing profile reads as pending.
  let approvalStatus: ApprovalStatus = 'pending';
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('approval_status')
      .eq('user_id', userId)
      .maybeSingle();
    if (profile && isApprovalStatus(profile.approval_status)) {
      approvalStatus = profile.approval_status;
    }
  } catch {
    // Message selection only; the gate decision already failed closed.
  }

  return {
    ok: false,
    status: 403,
    error:
      approvalStatus === 'disabled'
        ? ACCOUNT_DISABLED_MESSAGE
        : ACCOUNT_PENDING_MESSAGE,
    approvalStatus,
  };
}
