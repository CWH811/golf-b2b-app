import { describe, it, expect, vi, beforeEach } from 'vitest';
import { summarizeCategories, validateCategoryRename } from '@/lib/categories';

// Step 5 admin category cleanup: validation rules + route auth.
// Admin gate is env-based (ADMIN_EMAIL) like the other admin routes.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.ADMIN_EMAIL = 'arrowheadcolin@gmail.com';
delete process.env.ADMIN_USER_ID;

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}));

import { GET, POST } from '@/app/api/admin/catalog/categories/route';

const ADMIN = { id: 'admin-id', email: 'arrowheadcolin@gmail.com' };
const CUSTOMER = { id: 'customer-id', email: 'someone@example.com' };

type Result = { data: unknown; error: { message: string } | null };

function chain(result: Result, calls: string[]) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'update', 'insert', 'eq', 'range', 'order']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push(`${method}:${JSON.stringify(args)}`);
      return builder;
    });
  }
  builder.then = (
    resolve: (value: Result) => unknown,
    reject?: (reason: unknown) => unknown
  ) => Promise.resolve(result).then(resolve, reject);
  return builder;
}

function mockTables(results: Record<string, Result>) {
  const calls: Record<string, string[]> = {};
  mockFrom.mockImplementation((table: string) => {
    calls[table] = calls[table] ?? [];
    return chain(results[table] ?? { data: null, error: null }, calls[table]);
  });
  return calls;
}

function postRequest(body: unknown) {
  return new Request('http://localhost/api/admin/catalog/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('summarizeCategories', () => {
  it('counts, sorts by count, and separates uncategorized', () => {
    const summary = summarizeCategories([
      { category: 'Flags & Poles' },
      { category: 'Cups' },
      { category: 'Flags & Poles' },
      { category: null },
      { category: '  ' },
      { category: ' Cups ' },
    ]);
    // Whitespace variants stay distinct: the rename UPDATE matches
    // the stored string exactly, so counts must not merge them.
    expect(summary.categories).toEqual([
      { category: 'Flags & Poles', count: 2 },
      { category: ' Cups ', count: 1 },
      { category: 'Cups', count: 1 },
    ]);
    expect(summary.uncategorized).toBe(2);
    expect(summary.total).toBe(6);
  });
});

describe('validateCategoryRename', () => {
  it('accepts rename, merge, and case-only fixes', () => {
    expect(validateCategoryRename({ from: 'Flag Poles', to: 'Flags & Poles' })).toEqual({
      ok: true,
      from: 'Flag Poles',
      to: 'Flags & Poles',
    });
    expect(validateCategoryRename({ from: 'flags', to: 'Flags' }).ok).toBe(true);
    // `from` is preserved exactly as stored; only `to` is trimmed.
    expect(validateCategoryRename({ from: '  Cups ', to: ' Putting Cups ' })).toEqual({
      ok: true,
      from: '  Cups ',
      to: 'Putting Cups',
    });
    expect(validateCategoryRename({ from: ' Cups ', to: 'Cups' }).ok).toBe(true);
  });

  it('rejects empty, identical, overlong, and control-character names', () => {
    expect(validateCategoryRename({ from: '', to: 'X' }).ok).toBe(false);
    expect(validateCategoryRename({ from: 'Cups', to: '  ' }).ok).toBe(false);
    expect(validateCategoryRename({ from: 'Cups', to: 'Cups' }).ok).toBe(false);
    expect(validateCategoryRename({ from: 'Cups', to: 'x'.repeat(121) }).ok).toBe(false);
    expect(validateCategoryRename({ from: 'Cups', to: 'Bad\nName' }).ok).toBe(false);
    expect(validateCategoryRename(null).ok).toBe(false);
    expect(validateCategoryRename({ from: 42, to: 'X' }).ok).toBe(false);
  });
});

describe('admin categories route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects signed-out and non-admin callers on GET and POST', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'no' } });
    expect((await GET()).status).toBe(401);
    expect((await POST(postRequest({ from: 'A', to: 'B' }))).status).toBe(401);

    mockGetUser.mockResolvedValue({ data: { user: CUSTOMER }, error: null });
    expect((await GET()).status).toBe(401);
    expect((await POST(postRequest({ from: 'A', to: 'B' }))).status).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('GET returns category counts for the admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    mockTables({
      products: {
        data: [{ category: 'Cups' }, { category: 'Cups' }, { category: null }],
        error: null,
      },
    });
    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.categories).toEqual([{ category: 'Cups', count: 2 }]);
    expect(body.uncategorized).toBe(1);
    expect(body.total).toBe(3);
  });

  it('POST validates before touching the database', async () => {
    mockGetUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    const response = await POST(postRequest({ from: 'Cups', to: 'Cups' }));
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('POST renames/merges and audit-logs the move', async () => {
    mockGetUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    const calls = mockTables({
      products: { data: [{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }], error: null },
      admin_audit_log: { data: null, error: null },
    });
    const response = await POST(
      postRequest({ from: 'Flag Poles', to: 'Flags & Poles' })
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({
      success: true,
      from: 'Flag Poles',
      to: 'Flags & Poles',
      updated: 3,
    });
    expect(calls.products.join(' ')).toContain('"category":"Flags & Poles"');
    expect(calls.products.join(' ')).toContain('Flag Poles');
    expect(calls.admin_audit_log.join(' ')).toContain('rename_category');
  });

  it('POST 404s when the source category has no products', async () => {
    mockGetUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    mockTables({ products: { data: [], error: null } });
    const response = await POST(postRequest({ from: 'Nope', to: 'Flags & Poles' }));
    expect(response.status).toBe(404);
  });
});
