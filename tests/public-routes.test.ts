import { describe, it, expect } from 'vitest';
import { isPublicPath } from '@/lib/public-routes';
import { SUPPORT_EMAIL } from '@/lib/site';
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
