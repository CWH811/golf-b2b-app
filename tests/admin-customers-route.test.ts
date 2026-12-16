import { describe, it, expect, vi, beforeEach } from 'vitest';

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
const mockRpc = vi.fn(
  async (name: string, args?: Record<string, unknown>) => {
    void args;
    return {
      data: name === 'queue_account_notification' ? 'acct-1' : null,
      error: null,
    };
  }
);

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import { GET, POST } from '@/app/api/admin/customers/route';

const ADMIN = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'arrowheadcolin@gmail.com',
};
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';

type Result = { data: unknown; error: { message: string } | null };

/** Chainable, thenable query-builder stub resolving to `result`. */
function chain(result: Result, calls: string[]) {
  const builder: Record<string, unknown> = {};
  for (const method of [
    'select',
    'insert',
    'update',
    'eq',
    'order',
    'limit',
    'range',
  ]) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push(`${method}:${JSON.stringify(args)}`);
      return builder;
    });
  }
  builder.maybeSingle = vi.fn(async () => result);
  builder.single = vi.fn(async () => result);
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

function signInAs(user: { id: string; email: string } | null) {
  mockGetUser.mockResolvedValue({
    data: { user },
    error: user ? null : { message: 'Auth error' },
  });
}

function postRequest(body: unknown) {
  return new Request('http://localhost/api/admin/customers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin customers route auth (Step 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects anonymous GET and POST', async () => {
    signInAs(null);
    expect((await GET()).status).toBe(401);
    expect(
      (await POST(postRequest({ action: 'approve', userId: CUSTOMER_ID })))
        .status
    ).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects signed-in non-admin customers', async () => {
    signInAs({ id: CUSTOMER_ID, email: 'customer@example.com' });
    expect((await GET()).status).toBe(401);
    expect(
      (await POST(postRequest({ action: 'approve', userId: CUSTOMER_ID })))
        .status
    ).toBe(401);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/customers (Step 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAs(ADMIN);
  });

  it('lists customers with status, org, and order rollups', async () => {
    mockTables({
      profiles: {
        data: [
          {
            user_id: CUSTOMER_ID,
            email: 'jane@example.com',
            full_name: 'Jane Smith',
            phone: '555-555-5555',
            company_name: 'Pine Valley',
            organization_id: ORG_ID,
            approval_status: 'pending',
            created_at: '2026-12-13T00:00:00Z',
            updated_at: '2026-12-13T00:00:00Z',
          },
        ],
        error: null,
      },
      organizations: {
        data: [{ id: ORG_ID, name: 'Pine Valley', created_at: null }],
        error: null,
      },
      orders: {
        data: [
          {
            id: 'order-1',
            order_number: 'GC-1001',
            user_id: CUSTOMER_ID,
            status: 'pending',
            total: 59.98,
            created_at: '2026-12-13T01:00:00Z',
          },
        ],
        error: null,
      },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.customers).toHaveLength(1);
    expect(body.customers[0]).toMatchObject({
      userId: CUSTOMER_ID,
      fullName: 'Jane Smith',
      companyName: 'Pine Valley',
      organizationName: 'Pine Valley',
      approvalStatus: 'pending',
    });
    expect(body.customers[0].orders.orderCount).toBe(1);
    expect(body.customers[0].orders.totalSpent).toBe(59.98);
    expect(body.organizations[0]).toMatchObject({
      id: ORG_ID,
      memberCount: 1,
    });
    expect(body.organizations[0].orders.orderCount).toBe(1);
  });
});

describe('POST /api/admin/customers (Step 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAs(ADMIN);
  });

  it('approves a customer and audit-logs it', async () => {
    const calls = mockTables({
      profiles: {
        data: { user_id: CUSTOMER_ID, approval_status: 'approved' },
        error: null,
      },
      admin_audit_log: { data: null, error: null },
    });

    const response = await POST(
      postRequest({ action: 'approve', userId: CUSTOMER_ID })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(calls.profiles.join(' ')).toContain('"approval_status":"approved"');
    expect(calls.admin_audit_log.join(' ')).toContain('customer_approved');
    expect(calls.admin_audit_log.join(' ')).toContain('"entity_type":"customer"');
  });

  it('refuses to disable the admin’s own account', async () => {
    mockTables({});
    const response = await POST(
      postRequest({ action: 'disable', userId: ADMIN.id })
    );
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects invalid actions before touching the database', async () => {
    mockTables({});
    const response = await POST(
      postRequest({ action: 'approve', userId: 'not-a-uuid' })
    );
    expect(response.status).toBe(400);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('creates an organization and assigns the customer', async () => {
    const calls = mockTables({
      organizations: {
        data: { id: ORG_ID, name: 'Pine Valley', created_at: null },
        error: null,
      },
      profiles: {
        data: { user_id: CUSTOMER_ID, organization_id: ORG_ID },
        error: null,
      },
      admin_audit_log: { data: null, error: null },
    });

    const response = await POST(
      postRequest({
        action: 'create_org',
        name: 'Pine Valley',
        assignUserId: CUSTOMER_ID,
      })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.organization.id).toBe(ORG_ID);
    expect(calls.organizations.join(' ')).toContain('"name":"Pine Valley"');
    expect(calls.profiles.join(' ')).toContain(ORG_ID);
    expect(calls.admin_audit_log.join(' ')).toContain('organization_create');
  });


  it('emails the customer only on a real transition into approved', async () => {
    // First profiles call = prior-state read (pending, with
    // email); second = the update. Audit log writes succeed.
    let profileCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        profileCalls += 1;
        return chain(
          profileCalls === 1
            ? {
                data: {
                  user_id: CUSTOMER_ID,
                  email: 'jane@example.com',
                  full_name: 'Jane Smith',
                  phone: null,
                  company_name: 'Pine Valley',
                  organization_id: null,
                  approval_status: 'pending',
                  created_at: null,
                  updated_at: null,
                },
                error: null,
              }
            : {
                data: { user_id: CUSTOMER_ID, approval_status: 'approved' },
                error: null,
              },
          []
        );
      }
      return chain({ data: null, error: null }, []);
    });

    const response = await POST(
      postRequest({ action: 'approve', userId: CUSTOMER_ID })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    // Resend unconfigured in tests: logged undelivered, approval stands.
    expect(body.notificationStatus).toBe('failed');
    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_account_notification'
    );
    expect(queueCalls).toHaveLength(1);
    expect(queueCalls[0][1]).toMatchObject({
      p_user_id: CUSTOMER_ID,
      p_kind: 'account_approved',
      p_recipient: 'jane@example.com',
    });
  });

  it('does not re-email when the approval email already sent', async () => {
    mockTables({
      profiles: {
        data: {
          user_id: CUSTOMER_ID,
          email: 'jane@example.com',
          full_name: 'Jane Smith',
          phone: null,
          company_name: 'Pine Valley',
          organization_id: null,
          approval_status: 'approved',
          created_at: null,
          updated_at: null,
        },
        error: null,
      },
      account_notifications: {
        data: { status: 'sent', error: null },
        error: null,
      },
      admin_audit_log: { data: null, error: null },
    });

    const response = await POST(
      postRequest({ action: 'approve', userId: CUSTOMER_ID })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.notificationStatus).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('re-sends on re-approve when the approval email failed provider_not_configured', async () => {
    // Approved before Resend was configured: the email is logged
    // failed/provider_not_configured and no later transition
    // would re-trigger it. An explicit re-approve must retry.
    mockTables({
      profiles: {
        data: {
          user_id: CUSTOMER_ID,
          email: 'jane@example.com',
          full_name: 'Jane Smith',
          phone: null,
          company_name: 'Pine Valley',
          organization_id: null,
          approval_status: 'approved',
          created_at: null,
          updated_at: null,
        },
        error: null,
      },
      account_notifications: {
        data: { status: 'failed', error: 'provider_not_configured' },
        error: null,
      },
      admin_audit_log: { data: null, error: null },
    });

    const response = await POST(
      postRequest({ action: 'approve', userId: CUSTOMER_ID })
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    // Resend unconfigured in tests: attempted again, logged
    // undelivered, approval stands.
    expect(body.notificationStatus).toBe('failed');
    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_account_notification'
    );
    expect(queueCalls).toHaveLength(1);
    expect(queueCalls[0][1]).toMatchObject({
      p_user_id: CUSTOMER_ID,
      p_kind: 'account_approved',
      p_recipient: 'jane@example.com',
    });
  });

  it('surfaces a clear 404 when the profile update matches nothing', async () => {
    mockTables({
      profiles: { data: null, error: null },
      admin_audit_log: { data: null, error: null },
    });

    const response = await POST(
      postRequest({ action: 'disable', userId: CUSTOMER_ID })
    );
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.error).toContain('admin_users');
  });
});
