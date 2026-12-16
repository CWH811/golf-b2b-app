import { describe, it, expect, vi, beforeEach } from 'vitest';

// POST /api/notifications/signup-request: authenticated, pending
// profile only, server-built recipient, deduped, never fails
// signup. The session client is mocked; Resend is unconfigured
// in tests, so delivery logs as provider_not_configured.
const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase-server', () => ({
  createSessionSupabaseClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import { POST } from '@/app/api/notifications/signup-request/route';

const USER = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'jane@example.com',
};

function profileResult(approvalStatus: string | null) {
  return {
    data:
      approvalStatus === null
        ? null
        : {
            user_id: USER.id,
            email: USER.email,
            full_name: 'Jane Smith',
            phone: '555-555-5555',
            company_name: 'Pine Valley Golf Club',
            organization_id: null,
            approval_status: approvalStatus,
            created_at: '2026-12-16T00:00:00Z',
            updated_at: '2026-12-16T00:00:00Z',
          },
    error: null,
  };
}

function mockProfile(approvalStatus: string | null) {
  mockFrom.mockImplementation(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        maybeSingle: vi.fn(async () => profileResult(approvalStatus)),
      })),
    })),
  }));
}

describe('POST /api/notifications/signup-request', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockImplementation(async (name: string) => ({
      data: name === 'queue_account_notification' ? 'acct-1' : null,
      error: null,
    }));
  });

  it('rejects anonymous callers', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Auth error' },
    });
    const response = await POST();
    expect(response.status).toBe(401);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('alerts for a pending profile (logged undelivered without Resend)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: USER }, error: null });
    mockProfile('pending');

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, status: 'failed' });
    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_account_notification'
    );
    expect(queueCalls).toHaveLength(1);
    expect(queueCalls[0][1]).toMatchObject({
      p_user_id: USER.id,
      p_kind: 'signup_request_admin',
      p_recipient: 'arrowheadcolin@gmail.com',
    });
  });

  it('does not remember provider_not_configured failures (retry allowed)', async () => {
    // Review fix (triple-lock): with Resend unconfigured the
    // alert fails provider_not_configured; remembering that in
    // the in-memory set would permanently swallow the alert.
    // A repeat call must attempt again (bounded by the rate
    // limiter and the database dedupe).
    const repeatUser = {
      id: '55555555-5555-4555-8555-555555555555',
      email: 'repeat@example.com',
    };
    mockGetUser.mockResolvedValue({ data: { user: repeatUser }, error: null });
    mockFrom.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: {
              user_id: repeatUser.id,
              email: repeatUser.email,
              full_name: 'Repeat User',
              phone: null,
              company_name: 'Course',
              organization_id: null,
              approval_status: 'pending',
              created_at: null,
              updated_at: null,
            },
            error: null,
          })),
        })),
      })),
    }));

    const first = await (await POST()).json();
    const second = await (await POST()).json();

    expect(first).toMatchObject({ success: true, status: 'failed' });
    expect(second).toMatchObject({ success: true, status: 'failed' });
    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_account_notification'
    );
    expect(queueCalls).toHaveLength(2);
  });

  it('dedupes repeat calls after a sent alert', async () => {
    // Distinct user: the in-memory dedupe set is module state and
    // persists across tests in this file. Resend is configured
    // here so the first alert is 'sent' and earns the dedupe.
    const repeatUser = {
      id: '66666666-6666-4666-8666-666666666666',
      email: 'sent@example.com',
    };
    mockGetUser.mockResolvedValue({ data: { user: repeatUser }, error: null });
    mockFrom.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: {
              user_id: repeatUser.id,
              email: repeatUser.email,
              full_name: 'Repeat User',
              phone: null,
              company_name: 'Course',
              organization_id: null,
              approval_status: 'pending',
              created_at: null,
              updated_at: null,
            },
            error: null,
          })),
        })),
      })),
    }));

    const prevKey = process.env.RESEND_API_KEY;
    const prevFrom = process.env.NOTIFY_FROM_EMAIL;
    process.env.RESEND_API_KEY = 'test-key';
    process.env.NOTIFY_FROM_EMAIL = 'GCore <info@gcoregolf.com>';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, text: async () => '' }))
    );
    try {
      const first = await (await POST()).json();
      expect(first).toMatchObject({ success: true, status: 'sent' });
      const response = await POST();
      const body = await response.json();
      expect(body).toMatchObject({ success: true, status: 'deduped' });
    } finally {
      vi.unstubAllGlobals();
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
      if (prevFrom === undefined) delete process.env.NOTIFY_FROM_EMAIL;
      else process.env.NOTIFY_FROM_EMAIL = prevFrom;
    }
    const queueCalls = mockRpc.mock.calls.filter(
      ([name]) => name === 'queue_account_notification'
    );
    expect(queueCalls).toHaveLength(1);
  });

  it('skips accounts that are not pending', async () => {
    const approvedUser = {
      id: '44444444-4444-4444-8444-444444444444',
      email: 'approved@example.com',
    };
    mockGetUser.mockResolvedValue({
      data: { user: approvedUser },
      error: null,
    });
    mockFrom.mockImplementation(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({
            data: {
              user_id: approvedUser.id,
              email: approvedUser.email,
              full_name: 'Approved User',
              phone: null,
              company_name: 'Course',
              organization_id: null,
              approval_status: 'approved',
              created_at: null,
              updated_at: null,
            },
            error: null,
          })),
        })),
      })),
    }));

    const response = await POST();
    const body = await response.json();

    expect(body).toMatchObject({
      success: true,
      status: 'skipped',
      reason: 'not_pending',
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
