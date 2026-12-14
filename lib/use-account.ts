'use client';

// Step 4 client account state: who is signed in, whether they are
// an admin, and their approval status. This drives UI only (nav
// visibility, pending/disabled screens) — real enforcement is
// server-side (RLS, assert_can_order, scan-route is_approved), so
// a tampered client gains nothing. UI fails open on lookup errors
// (e.g. before the Step 4 migration is applied) so the app never
// locks out existing users over a display check; the server still
// fails closed where it matters.

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  approvalGate,
  parseProfile,
  type ApprovalGate,
  type Profile,
} from '@/lib/profile';

export interface AccountState {
  loading: boolean;
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
  profile: Profile | null;
  gate: ApprovalGate;
}

const LOADING_STATE: AccountState = {
  loading: true,
  userId: null,
  email: null,
  isAdmin: false,
  profile: null,
  gate: approvalGate('approved', false),
};

export async function loadAccountState(): Promise<AccountState> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      loading: false,
      userId: null,
      email: null,
      isAdmin: false,
      profile: null,
      gate: approvalGate(null, false),
    };
  }

  let isAdmin = false;
  let profile: Profile | null = null;
  let lookupFailed = false;
  try {
    const [adminResult, profileResult] = await Promise.all([
      supabase.rpc('is_admin'),
      supabase
        .from('profiles')
        .select(
          'user_id, email, full_name, phone, company_name, organization_id, approval_status, created_at, updated_at'
        )
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);
    if (adminResult.error) lookupFailed = true;
    else isAdmin = adminResult.data === true;
    if (profileResult.error) lookupFailed = true;
    else profile = parseProfile(profileResult.data);
  } catch {
    lookupFailed = true;
  }

  return {
    loading: false,
    userId: user.id,
    email: user.email ?? null,
    isAdmin,
    profile,
    // Fail open for display only when the lookup itself failed;
    // a successful lookup with no profile means pending (the
    // signup trigger creates one, so this is a pre-approval or
    // not-yet-backfilled account).
    gate: lookupFailed
      ? approvalGate('approved', isAdmin)
      : approvalGate(profile?.approvalStatus ?? null, isAdmin),
  };
}

export function useAccount(): AccountState {
  const [state, setState] = useState<AccountState>(LOADING_STATE);

  useEffect(() => {
    let cancelled = false;
    loadAccountState()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            ...LOADING_STATE,
            loading: false,
            gate: approvalGate('approved', false),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

/** Where a freshly signed-in user should land. */
export function postSignInPath(state: AccountState): string {
  if (state.isAdmin) return '/admin';
  if (state.gate.state !== 'approved') return '/account';
  return '/';
}
