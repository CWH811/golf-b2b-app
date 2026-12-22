// Persisted idempotency attempts for checkout and reorder.
//
// One UUID per attempt, stored in localStorage so a refresh-and-
// resubmit (or navigate-away-and-back) reuses the same key and the
// server replays the original order instead of duplicating it.
// Attempts expire after 24h so a stale key can never replay an
// old order weeks later. Storage failures degrade to in-session
// keys held by the caller.

const ATTEMPT_TTL_MS = 24 * 60 * 60 * 1000;

export const CHECKOUT_ATTEMPT_KEY = 'gcore-checkout-attempt';
export const REORDER_ATTEMPTS_KEY = 'gcore-reorder-attempts';

interface StoredAttempt {
  fingerprint: string;
  key: string;
  createdAt: number;
}

function readAttempts(storageKey: string): StoredAttempt[] {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredAttempt =>
        entry &&
        typeof entry.fingerprint === 'string' &&
        typeof entry.key === 'string' &&
        Date.now() - Number(entry.createdAt) < ATTEMPT_TTL_MS
    );
  } catch {
    return [];
  }
}

function writeAttempts(storageKey: string, attempts: StoredAttempt[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(attempts));
  } catch {
    // Storage unavailable: caller's in-session key still applies.
  }
}

/**
 * Return the persisted key for this fingerprint, or create and
 * persist a fresh one. `fingerprint` identifies the attempt
 * (cart contents for checkout, source order id for reorder).
 */
export function getOrCreateAttemptKey(
  storageKey: string,
  fingerprint: string
): string {
  const attempts = readAttempts(storageKey);
  const existing = attempts.find((a) => a.fingerprint === fingerprint);
  if (existing) return existing.key;
  const key = crypto.randomUUID();
  writeAttempts(storageKey, [
    ...attempts.filter((a) => a.fingerprint !== fingerprint),
    { fingerprint, key, createdAt: Date.now() },
  ]);
  return key;
}

/** Clear a completed attempt so the next one gets a fresh key. */
export function clearAttemptKey(storageKey: string, fingerprint: string): void {
  writeAttempts(
    storageKey,
    readAttempts(storageKey).filter((a) => a.fingerprint !== fingerprint)
  );
}
