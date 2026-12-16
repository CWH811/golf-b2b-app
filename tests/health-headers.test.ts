import { describe, it, expect } from 'vitest';
import { buildHealthPayload } from '@/lib/health';
import { GET } from '@/app/api/health/route';
import { isPublicPath } from '@/lib/public-routes';
import {
  CONTENT_SECURITY_POLICY_REPORT_ONLY,
  SECURITY_HEADERS,
} from '@/lib/security-headers';
import nextConfig from '../next.config';

describe('GET /api/health', () => {
  it('returns ok + timestamp, no-store, and no secrets', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body.status).toBe('ok');
    expect(Number.isFinite(Date.parse(body.timestamp))).toBe(true);
    expect(Object.keys(body).sort()).toEqual([
      'commit',
      'status',
      'timestamp',
      'version',
    ]);
  });

  it('includes a truncated commit only when the env provides one', () => {
    const withCommit = buildHealthPayload(
      { VERCEL_GIT_COMMIT_SHA: '921c116abcdef0123456789' },
      new Date('2026-12-16T00:00:00Z')
    );
    expect(withCommit.commit).toBe('921c116abcde');
    expect(withCommit.timestamp).toBe('2026-12-16T00:00:00.000Z');
    expect(buildHealthPayload({}, new Date()).commit).toBeNull();
  });

  it('is public exact-only; children and other API routes stay gated', () => {
    expect(isPublicPath('/api/health')).toBe(true);
    expect(isPublicPath('/api/health/extra')).toBe(false);
    expect(isPublicPath('/api/healthx')).toBe(false);
    expect(isPublicPath('/api/order')).toBe(false);
  });
});

describe('security headers', () => {
  const byKey = new Map(SECURITY_HEADERS.map((h) => [h.key, h.value]));

  it('sets the baseline hardening headers', () => {
    expect(byKey.get('X-Content-Type-Options')).toBe('nosniff');
    expect(byKey.get('Referrer-Policy')).toBe(
      'strict-origin-when-cross-origin'
    );
    expect(byKey.get('X-Frame-Options')).toBe('DENY');
    expect(byKey.get('Strict-Transport-Security')).toContain(
      'max-age=63072000'
    );
    expect(byKey.get('Strict-Transport-Security')).not.toContain('preload');
  });

  it('allows camera for self (scanner) and disables unused features', () => {
    const policy = byKey.get('Permissions-Policy') ?? '';
    expect(policy).toContain('camera=(self)');
    expect(policy).toContain('microphone=()');
    expect(policy).toContain('geolocation=()');
  });

  it('ships CSP report-only covering Supabase, analytics, and blob media', () => {
    expect(byKey.has('Content-Security-Policy')).toBe(false);
    expect(byKey.get('Content-Security-Policy-Report-Only')).toBe(
      CONTENT_SECURITY_POLICY_REPORT_ONLY
    );
    for (const directive of [
      "default-src 'self'",
      'https://*.supabase.co',
      'wss://*.supabase.co',
      'https://va.vercel-scripts.com',
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
    ]) {
      expect(CONTENT_SECURITY_POLICY_REPORT_ONLY).toContain(directive);
    }
  });

  it('is wired into next.config for every route', async () => {
    const rules = await nextConfig.headers?.();
    expect(rules).toHaveLength(1);
    expect(rules?.[0].source).toBe('/:path*');
    expect(rules?.[0].headers).toEqual(SECURITY_HEADERS);
  });
});
