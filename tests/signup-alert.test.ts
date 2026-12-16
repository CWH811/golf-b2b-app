import { describe, it, expect, vi } from 'vitest';
import {
  isSignupAlertFlagFresh,
  notifySignupRequest,
  SIGNUP_ALERT_FLAG_TTL_MS,
  SIGNUP_ALERT_KEY_PREFIX,
} from '@/lib/signup-alert';

// Review fix (triple-lock): the localStorage throttle flag must
// never permanently swallow the signup alert. It is written
// only after sent/deduped, and expires after 24h.
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function fetchReturning(status: string) {
  return vi.fn(async () => ({
    json: async () => ({ success: true, status }),
  }));
}

const NOW = 1_800_000_000_000;
const KEY = `${SIGNUP_ALERT_KEY_PREFIX}user-1`;

describe('notifySignupRequest flag handling', () => {
  it('does not write the flag when delivery failed (provider not configured)', async () => {
    const storage = fakeStorage();
    const fetchFn = fetchReturning('failed');

    const status = await notifySignupRequest('user-1', {
      storage,
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => NOW,
    });

    expect(status).toBe('failed');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    // No flag: the next sign-in must retry once Resend is set up.
    expect(storage.map.has(KEY)).toBe(false);
  });

  it('writes the flag only after sent or deduped', async () => {
    for (const serverStatus of ['sent', 'deduped']) {
      const storage = fakeStorage();
      const status = await notifySignupRequest('user-1', {
        storage,
        fetchFn: fetchReturning(serverStatus) as unknown as typeof fetch,
        now: () => NOW,
      });
      expect(status).toBe(serverStatus);
      expect(storage.map.get(KEY)).toBe(String(NOW));
    }
  });

  it('suppresses the call while a fresh flag exists', async () => {
    const storage = fakeStorage({ [KEY]: String(NOW - 60_000) });
    const fetchFn = fetchReturning('sent');

    const status = await notifySignupRequest('user-1', {
      storage,
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => NOW,
    });

    expect(status).toBe('deduped-local');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('retries after the flag expires at 24h (incl. legacy flags)', async () => {
    const storage = fakeStorage({
      [KEY]: String(NOW - SIGNUP_ALERT_FLAG_TTL_MS),
    });
    const fetchFn = fetchReturning('sent');

    const status = await notifySignupRequest('user-1', {
      storage,
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => NOW,
    });

    expect(status).toBe('sent');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(storage.map.get(KEY)).toBe(String(NOW));
  });

  it('never throws and writes no flag when the request fails', async () => {
    const storage = fakeStorage();
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });

    const status = await notifySignupRequest('user-1', {
      storage,
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => NOW,
    });

    expect(status).toBeNull();
    expect(storage.map.has(KEY)).toBe(false);
  });
});

describe('isSignupAlertFlagFresh', () => {
  it('rejects missing, malformed, expired, and future flags', () => {
    expect(isSignupAlertFlagFresh(null, NOW)).toBe(false);
    expect(isSignupAlertFlagFresh('not-a-number', NOW)).toBe(false);
    expect(
      isSignupAlertFlagFresh(String(NOW - SIGNUP_ALERT_FLAG_TTL_MS), NOW)
    ).toBe(false);
    expect(isSignupAlertFlagFresh(String(NOW + 60_000), NOW)).toBe(false);
    expect(isSignupAlertFlagFresh(String(NOW - 1), NOW)).toBe(true);
  });
});
