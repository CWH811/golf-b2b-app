// Client side of the signup-request admin alert (the server
// route is app/api/notifications/signup-request; it verifies the
// profile is still pending, rate-limits, and dedupes).
//
// The per-account localStorage flag is only a repeat-visit
// throttle, and it must never permanently swallow the alert:
//   * It is written ONLY after the server reports the alert was
//     'sent' or 'deduped' (i.e. a previous alert definitely
//     landed). A 'failed' result — notably
//     provider_not_configured before Resend is set up — leaves
//     no flag, so the next sign-in retries.
//   * A stored flag expires after 24h regardless, so even a
//     flag written by an older build (which set it before the
//     request) cannot lock the alert out forever.

export const SIGNUP_ALERT_KEY_PREFIX = 'gcore-signup-alert:';
export const SIGNUP_ALERT_FLAG_TTL_MS = 24 * 60 * 60 * 1000;

export interface SignupAlertStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface NotifySignupRequestDeps {
  storage?: SignupAlertStorage | null;
  fetchFn?: typeof fetch;
  now?: () => number;
}

/** True when a stored flag is still within its 24h lifetime. */
export function isSignupAlertFlagFresh(
  stored: string | null,
  now: number
): boolean {
  if (!stored) return false;
  const writtenAt = Number(stored);
  if (!Number.isFinite(writtenAt)) return false;
  const age = now - writtenAt;
  // A future timestamp (clock skew / tampering) is not fresh:
  // treating it as fresh could lock the alert out indefinitely.
  return age >= 0 && age < SIGNUP_ALERT_FLAG_TTL_MS;
}

function defaultStorage(): SignupAlertStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Fire the signup-request alert. Never throws and never blocks
 * signup/navigation: keepalive lets the request outlive the
 * page transition, and every failure is swallowed (the server
 * rate limit + database dedupe bound any retries). Returns the
 * server-reported status, 'deduped-local' when a fresh flag
 * suppressed the call, or null when no status was obtained.
 */
export async function notifySignupRequest(
  userId: string | null | undefined,
  deps: NotifySignupRequestDeps = {}
): Promise<string | null> {
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage;
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now ?? Date.now;
  const key = userId ? `${SIGNUP_ALERT_KEY_PREFIX}${userId}` : null;

  if (key && storage) {
    try {
      if (isSignupAlertFlagFresh(storage.getItem(key), now())) {
        return 'deduped-local';
      }
    } catch {
      // Storage unavailable: server-side dedupe still applies.
    }
  }

  let status: string | null = null;
  try {
    const response = await fetchFn('/api/notifications/signup-request', {
      method: 'POST',
      keepalive: true,
    });
    const body: unknown = await response.json().catch(() => null);
    if (
      body &&
      typeof body === 'object' &&
      'status' in body &&
      typeof (body as { status: unknown }).status === 'string'
    ) {
      status = (body as { status: string }).status;
    }
  } catch {
    return null;
  }

  // Only a definitely-delivered (or definitely-already-delivered)
  // alert earns the throttle flag. 'failed' — e.g. email provider
  // not configured yet — must retry on a later sign-in.
  if (key && storage && (status === 'sent' || status === 'deduped')) {
    try {
      storage.setItem(key, String(now()));
    } catch {
      // Storage unavailable: server-side dedupe still applies.
    }
  }
  return status;
}
