import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPublicPath } from '@/lib/public-routes';
import { OPERATOR_NAME, SITE_DESCRIPTION, SUPPORT_EMAIL } from '@/lib/site';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';

// Step 5: signed-out visitors get the landing page and legal
// pages; every app route stays behind sign-in. The proxy uses
// isPublicPath for exactly this decision.
describe('isPublicPath (Step 5 public gating)', () => {
  it('allows the landing, legal, and auth paths', () => {
    for (const path of ['/', '/terms', '/privacy', '/login', '/reset-password', '/auth/callback']) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it('keeps app routes gated', () => {
    for (const path of [
      '/catalog',
      '/catalog/SKU-1',
      '/cart',
      '/history',
      '/account',
      '/admin',
      '/api/scan',
      '/api/admin/catalog/categories',
      '/api/order',
    ]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });

  it('does not let lookalike prefixes through', () => {
    for (const path of ['/loginx', '/terms-and-conditions', '/privacy-policy', '/authx', '/reset-passwords']) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });

  it('treats / as exact-only', () => {
    expect(isPublicPath('/')).toBe(true);
    expect(isPublicPath('/anything')).toBe(false);
  });
});

describe('sitemap/robots (Step 5)', () => {
  it('sitemap lists only public pages', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith('/terms'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/privacy'))).toBe(true);
    expect(urls.some((url) => url.includes('/admin'))).toBe(false);
    expect(urls.some((url) => url.includes('/catalog'))).toBe(false);
  });

  it('robots allows public pages and disallows app routes', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules.allow).toContain('/terms');
    expect(rules.allow).toContain('/privacy');
    expect(rules.disallow).toContain('/admin');
    expect(rules.disallow).toContain('/api');
  });
});

describe('public contact email', () => {
  it('displays info@gcoregolf.com (footer, landing, terms, privacy)', () => {
    expect(SUPPORT_EMAIL).toBe('info@gcoregolf.com');
  });
});

describe('operator identity', () => {
  it('is GCore only — no employer/company references (Colin, 2026-12-15)', () => {
    expect(OPERATOR_NAME).toBe('GCore');
    expect(SITE_DESCRIPTION.startsWith('GCore is an ordering portal')).toBe(true);
    // The spots fixed by hand in 2026-12-15 must stay clean too.
    const banned = new RegExp(['arrow', 'head'].join(''), 'i');
    for (const file of [
      'lib/site.ts',
      'public/manifest.webmanifest',
      'app/terms/page.tsx',
      'app/privacy/page.tsx',
      'app/LandingPage.tsx',
      'app/PublicChrome.tsx',
    ]) {
      expect(readFileSync(join(process.cwd(), file), 'utf8'), file).not.toMatch(banned);
    }
  });
});
