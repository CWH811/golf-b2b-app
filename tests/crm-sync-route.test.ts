import { describe, it, expect, vi, beforeEach } from 'vitest';

// Set required env vars before importing the route
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

// Mock next/headers cookies
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

// Mock Supabase SSR
const mockGetUser = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

// Mock the GoHighLevel sync so no network call is made
const mockSync = vi.fn().mockResolvedValue({ synced: true });

vi.mock('@/lib/gohighlevel', () => ({
  syncContactToGoHighLevel: (...args: unknown[]) => mockSync(...args),
}));

// Import the route after mocks are set up
import { POST } from '@/app/api/crm/sync-contact/route';

function createSyncRequest(body: unknown) {
  return new Request('http://localhost/api/crm/sync-contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/crm/sync-contact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSync.mockResolvedValue({ synced: true });
  });

  it('returns 401 and does not sync when the user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Auth error' },
    });

    const response = await POST(
      createSyncRequest({ email: 'victim@example.com', tags: ['GCore Signup'] })
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe('Unauthorized. Please log in.');
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('returns 401 when getUser returns an error', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Session expired' },
    });

    const response = await POST(createSyncRequest({}));

    expect(response.status).toBe(401);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('only ever syncs the authenticated user’s own email, ignoring the payload email', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-1', email: 'customer@example.com' } },
      error: null,
    });

    const response = await POST(
      createSyncRequest({
        email: 'someone-else@example.com',
        tags: ['GCore Login'],
        source: 'GCore Login',
      })
    );

    expect(response.status).toBe(200);
    expect(mockSync).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'customer@example.com' })
    );
  });

  it('ignores caller-supplied tags/source so order/signup tags cannot be spoofed', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-2', email: 'customer@example.com' } },
      error: null,
    });

    const response = await POST(
      createSyncRequest({
        tags: ['VIP', 'GCore Order', 'GCore Signup', 'admin', 42],
        source: 'GCore Order Status Update',
        firstName: '  Ada  ',
        phone: '+1 (602) 555-0100 x9; DROP',
      })
    );

    expect(response.status).toBe(200);
    expect(mockSync).toHaveBeenCalledWith({
      email: 'customer@example.com',
      firstName: 'Ada',
      lastName: undefined,
      phone: '+1 (602) 555-0100 9',
      tags: ['GCore Login'],
      source: 'GCore Login',
    });
  });

  it('always uses the login tag/source when the payload has none', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-3', email: 'customer@example.com' } },
      error: null,
    });

    const response = await POST(createSyncRequest({}));

    expect(response.status).toBe(200);
    expect(mockSync).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ['GCore Login'], source: 'GCore Login' })
    );
  });

  it('returns 400 when the authenticated user has no email', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-4', email: undefined } },
      error: null,
    });

    const response = await POST(createSyncRequest({}));

    expect(response.status).toBe(400);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('rate-limits a single user after 10 requests in the window', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-rate-limit', email: 'customer@example.com' } },
      error: null,
    });

    for (let i = 0; i < 10; i += 1) {
      const response = await POST(createSyncRequest({}));
      expect(response.status).toBe(200);
    }

    const blocked = await POST(createSyncRequest({}));
    expect(blocked.status).toBe(429);
    expect(mockSync).toHaveBeenCalledTimes(10);
  });

  it('rejects oversized bodies with 413 and does not sync', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-oversized', email: 'customer@example.com' } },
      error: null,
    });

    const response = await POST(
      createSyncRequest({ firstName: 'x'.repeat(20 * 1024) })
    );

    expect(response.status).toBe(413);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('does not leak upstream GoHighLevel error detail to the client', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-upstream', email: 'customer@example.com' } },
      error: null,
    });
    mockSync.mockResolvedValue({
      synced: false,
      reason: 'GoHighLevel sync failed (401): upstream secret detail',
    });

    const response = await POST(createSyncRequest({}));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ synced: false });
    expect(JSON.stringify(body)).not.toContain('upstream secret detail');
  });

  it('returns a generic 500 without the raw error message when sync throws', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'crm-user-throws', email: 'customer@example.com' } },
      error: null,
    });
    mockSync.mockRejectedValue(new Error('internal detail with credentials'));

    const response = await POST(createSyncRequest({}));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({ synced: false, error: 'CRM sync failed.' });
    expect(JSON.stringify(body)).not.toContain('internal detail');
  });
});
