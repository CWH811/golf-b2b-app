import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearAttemptKey,
  getOrCreateAttemptKey,
} from '@/lib/idempotency-client';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

describe('idempotency attempt keys', () => {
  it('reuses the same key for the same fingerprint across calls', () => {
    const first = getOrCreateAttemptKey('k', 'cart-a');
    const second = getOrCreateAttemptKey('k', 'cart-a');
    expect(second).toBe(first);
  });

  it('uses different keys for different fingerprints', () => {
    expect(getOrCreateAttemptKey('k', 'cart-a')).not.toBe(
      getOrCreateAttemptKey('k', 'cart-b')
    );
  });

  it('issues a fresh key after clear (successful order)', () => {
    const first = getOrCreateAttemptKey('k', 'cart-a');
    clearAttemptKey('k', 'cart-a');
    expect(getOrCreateAttemptKey('k', 'cart-a')).not.toBe(first);
  });

  it('expires attempts older than 24h', () => {
    const stale = '123e4567-e89b-12d3-a456-426614174000';
    store.set(
      'k',
      JSON.stringify([
        {
          fingerprint: 'cart-a',
          key: stale,
          createdAt: Date.now() - 25 * 60 * 60 * 1000,
        },
      ])
    );
    expect(getOrCreateAttemptKey('k', 'cart-a')).not.toBe(stale);
  });
});
