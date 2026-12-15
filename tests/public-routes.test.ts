import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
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
  });
});

describe('banned-reference guard (repo-wide, Colin 2026-12-15)', () => {
  // No reference to the unconfirmed partner or to Colin's employer
  // anywhere in the repo text —
  // customer-facing copy, in-app copy, comments, docs, or tests —
  // until/unless confirmed. Colin's personal email address is the
  // one allowed exception. Patterns are built via join so this
  // file stays clean, and this file is excluded from its own scan.
  const TEXT_EXTENSIONS = new Set([
    '',
    '.ts',
    '.tsx',
    '.js',
    '.jsx',
    '.mjs',
    '.cjs',
    '.json',
    '.md',
    '.txt',
    '.css',
    '.html',
    '.svg',
    '.webmanifest',
    '.yml',
    '.yaml',
    '.toml',
    '.xml',
    '.csv',
  ]);
  const SKIP_DIRS = new Set(['node_modules', '.next', '.git']);
  const SELF = 'tests/public-routes.test.ts';

  function collectTextFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(join(process.cwd(), dir), {
      withFileTypes: true,
    })) {
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) collectTextFiles(rel, out);
      } else if (
        entry.isFile() &&
        TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())
      ) {
        out.push(rel);
      }
    }
    return out;
  }

  it('has zero banned references across app/, lib/, components/, public/, tests/, README', () => {
    const banned = [
      new RegExp(['south', 'ern'].join(''), 'i'),
      new RegExp(['fulfill', 'ment\\s+part', 'ner'].join(''), 'i'),
      new RegExp(['arrow', 'head'].join(''), 'i'),
    ];
    const allowedEmail = new RegExp(
      ['arrow', 'head', 'colin@gmail\\.com'].join(''),
      'gi'
    );
    const files = [
      ...['app', 'lib', 'components', 'public', 'tests'].flatMap((dir) =>
        collectTextFiles(dir)
      ),
      'README.md',
    ];
    // Sanity: the scan really covers the tree, not an empty list.
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain('app/LandingPage.tsx');
    expect(files).toContain('public/manifest.webmanifest');

    const violations: string[] = [];
    for (const file of files) {
      if (file === SELF) continue;
      const content = readFileSync(join(process.cwd(), file), 'utf8');
      if (content.includes('\0')) continue; // binary, not text
      const cleaned = content.replace(allowedEmail, '');
      for (const pattern of banned) {
        if (pattern.test(cleaned)) violations.push(`${file}: ${pattern}`);
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('landing polish guards (Colin, 2026-12-15)', () => {
  it('landing carries headline A, stats, and pilot microcopy', () => {
    const landing = readFileSync(
      join(process.cwd(), 'app/LandingPage.tsx'),
      'utf8'
    );
    expect(landing).toContain(
      'Every flagstick, cup, and fitting your course needs'
    );
    expect(landing).toContain('3,093 products');
    expect(landing).toContain('17 categories');
    expect(landing).toContain('Standard Golf & Par Aide');
    expect(landing).toContain('Photo part ID');
    expect(landing).toContain(
      'Free for pilot courses · No app to install · Approval per course'
    );
    expect(SITE_DESCRIPTION).toContain('3,093');
  });
});
