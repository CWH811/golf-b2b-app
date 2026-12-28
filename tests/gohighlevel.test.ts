import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import {
  syncContactToGoHighLevel,
  syncOrderToGoHighLevel,
  syncSignupToGoHighLevel,
  syncApprovalStatusToGoHighLevel,
  isGoHighLevelConfigured,
  goHighLevelStageIdForStatus,
  goHighLevelOpportunityStatus,
} from '@/lib/gohighlevel';

const ENV_KEYS = [
  'GOHIGHLEVEL_API_KEY',
  'GOHIGHLEVEL_LOCATION_ID',
  'GOHIGHLEVEL_API_BASE',
  'GOHIGHLEVEL_PIPELINE_ID',
  'GOHIGHLEVEL_STAGE_RECEIVED',
  'GOHIGHLEVEL_STAGE_CONFIRMED',
  'GOHIGHLEVEL_STAGE_SHIPPED',
  'GOHIGHLEVEL_STAGE_INVOICED',
  'GOHIGHLEVEL_STAGE_DELIVERED',
  'GOHIGHLEVEL_STAGE_CANCELLED',
  'GOHIGHLEVEL_TIMEOUT_MS',
  'GOHIGHLEVEL_RETRY_BASE_MS',
] as const;

const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: () => null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function configurePipeline() {
  process.env.GOHIGHLEVEL_PIPELINE_ID = 'pipe-1';
  process.env.GOHIGHLEVEL_STAGE_RECEIVED = 'stage-received';
  process.env.GOHIGHLEVEL_STAGE_CONFIRMED = 'stage-confirmed';
  process.env.GOHIGHLEVEL_STAGE_SHIPPED = 'stage-shipped';
  process.env.GOHIGHLEVEL_STAGE_INVOICED = 'stage-invoiced';
  process.env.GOHIGHLEVEL_STAGE_DELIVERED = 'stage-delivered';
  process.env.GOHIGHLEVEL_STAGE_CANCELLED = 'stage-cancelled';
}

type FetchCall = { url: string; method: string; body: Record<string, unknown> | null };

function callsOf(fetchMock: ReturnType<typeof vi.fn>): FetchCall[] {
  return fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url),
    method: (init as { method?: string })?.method ?? 'GET',
    body: (init as { body?: string })?.body
      ? (JSON.parse((init as { body: string }).body) as Record<string, unknown>)
      : null,
  }));
}

describe('GoHighLevel CRM sync', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    for (const key of ENV_KEYS) delete process.env[key];
    process.env.GOHIGHLEVEL_RETRY_BASE_MS = '1';
  });

  afterAll(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('no-ops with no network call when unconfigured (all entry points)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(isGoHighLevelConfigured()).toBe(false);

    const expected = { synced: false, reason: 'GoHighLevel is not configured' };
    await expect(
      syncContactToGoHighLevel({ email: 'golfer@example.com' })
    ).resolves.toEqual(expected);
    await expect(
      syncSignupToGoHighLevel({ email: 'golfer@example.com' })
    ).resolves.toEqual(expected);
    await expect(
      syncApprovalStatusToGoHighLevel({
        email: 'golfer@example.com',
        approvalStatus: 'approved',
      })
    ).resolves.toEqual(expected);
    await expect(
      syncOrderToGoHighLevel({
        email: 'golfer@example.com',
        orderNumber: 'GC-1002',
        status: 'pending',
        estimateTotal: 100,
      })
    ).resolves.toEqual(expected);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('upserts contact WITHOUT tags (upsert replaces tags), then adds/removes tags via tag endpoints', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { contact: { id: 'contact-1' } }))
      .mockResolvedValue(jsonResponse(200, {}));
    vi.stubGlobal('fetch', fetchMock);
    expect(isGoHighLevelConfigured()).toBe(true);

    const result = await syncContactToGoHighLevel({
      email: 'golfer@example.com',
      name: 'Pat Golfer',
      companyName: 'Granite Falls',
      tags: ['GCore Order'],
      removeTags: ['GCore Dormant'],
      customFields: [{ key: 'approval_status', value: 'approved' }],
      source: 'GCore Order',
    });

    expect(result).toEqual({ synced: true, contactId: 'contact-1' });
    const calls = callsOf(fetchMock);
    expect(calls).toHaveLength(3);
    expect(calls[0].url).toBe('https://services.leadconnectorhq.com/contacts/upsert');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toMatchObject({
      locationId: 'test-location',
      email: 'golfer@example.com',
      firstName: 'Pat',
      lastName: 'Golfer',
      companyName: 'Granite Falls',
      source: 'GCore Order',
      customFields: [{ key: 'contact.approval_status', field_value: 'approved' }],
    });
    expect(calls[0].body).not.toHaveProperty('tags');
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers).toMatchObject({
      Authorization: 'Bearer test-api-key',
      Version: '2021-07-28',
    });
    expect(calls[1]).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/contact-1/tags',
      method: 'POST',
      body: { tags: ['GCore Order'] },
    });
    expect(calls[2]).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/contact-1/tags',
      method: 'DELETE',
      body: { tags: ['GCore Dormant'] },
    });
  });

  it('retries contact upsert without custom fields when GoHighLevel rejects them (422)', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(422, 'unknown custom field'))
      .mockResolvedValueOnce(jsonResponse(200, { contact: { id: 'contact-2' } }))
      .mockResolvedValue(jsonResponse(200, {}));
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncSignupToGoHighLevel({
      email: 'golfer@example.com',
      name: 'Pat Golfer',
      companyName: 'Granite Falls',
    });

    expect(result.synced).toBe(true);
    const calls = callsOf(fetchMock);
    // upsert(422) -> upsert without customFields -> add tags
    expect(calls).toHaveLength(3);
    expect(calls[0].body).toHaveProperty('customFields');
    expect(calls[1].body).not.toHaveProperty('customFields');
    expect(calls[2].body).toEqual({
      tags: ['GCore Signup', 'GCore Pending Approval'],
    });
  });

  it('approval sync leaves exactly one status tag and sets approval_status', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { contact: { id: 'contact-3' } }))
      .mockResolvedValue(jsonResponse(200, {}));
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncApprovalStatusToGoHighLevel({
      email: 'golfer@example.com',
      approvalStatus: 'approved',
    });

    expect(result.synced).toBe(true);
    const calls = callsOf(fetchMock);
    expect(calls[0].body?.customFields).toContainEqual({
      key: 'contact.approval_status',
      field_value: 'approved',
    });
    expect(calls[1].body).toEqual({ tags: ['GCore Approved'] });
    expect(calls[2].method).toBe('DELETE');
    expect(calls[2].body).toEqual({
      tags: ['GCore Pending Approval', 'GCore Disabled'],
    });
  });

  it('returns a failure reason on non-ok status and does not throw', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(401, 'Unauthorized'))
    );

    const result = await syncContactToGoHighLevel({ email: 'golfer@example.com' });
    // Raw upstream body is never echoed back/logged — status only
    // when there is no structured code/message to sanitize.
    expect(result).toEqual({
      synced: false,
      reason: 'GoHighLevel sync failed (401)',
    });
  });

  it('retries bounded times on network failure, then returns the reason', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncContactToGoHighLevel({ email: 'golfer@example.com' });
    expect(result).toEqual({ synced: false, reason: 'network down' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('retries on 429 and succeeds', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(429, 'slow down'))
      .mockResolvedValueOnce(jsonResponse(200, { contact: { id: 'contact-4' } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncContactToGoHighLevel({ email: 'golfer@example.com' });
    expect(result).toEqual({ synced: true, contactId: 'contact-4' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('maps every order status to its env stage and opportunity status', () => {
    configurePipeline();
    expect(goHighLevelStageIdForStatus('pending')).toBe('stage-received');
    expect(goHighLevelStageIdForStatus('confirmed')).toBe('stage-confirmed');
    expect(goHighLevelStageIdForStatus('fulfilled')).toBe('stage-confirmed');
    expect(goHighLevelStageIdForStatus('shipped')).toBe('stage-shipped');
    expect(goHighLevelStageIdForStatus('invoiced')).toBe('stage-invoiced');
    expect(goHighLevelStageIdForStatus('delivered')).toBe('stage-delivered');
    expect(goHighLevelStageIdForStatus('cancelled')).toBe('stage-cancelled');
    expect(goHighLevelOpportunityStatus('pending')).toBe('open');
    expect(goHighLevelOpportunityStatus('invoiced')).toBe('open');
    expect(goHighLevelOpportunityStatus('delivered')).toBe('won');
    expect(goHighLevelOpportunityStatus('cancelled')).toBe('lost');
    delete process.env.GOHIGHLEVEL_STAGE_SHIPPED;
    expect(goHighLevelStageIdForStatus('shipped')).toBeNull();
  });

  it('order placed: contact + opportunity created at Received with estimate total and PO', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, { opportunities: [] });
      }
      if (url.endsWith('/opportunities/') && init?.method === 'POST') {
        return jsonResponse(201, { opportunity: { id: 'opp-1' } });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      name: 'Pat Golfer',
      companyName: 'Granite Falls',
      orderNumber: 'GC-1002',
      status: 'pending',
      estimateTotal: 1234.5,
      poNumber: 'PO-77',
    });

    expect(result).toEqual({
      synced: true,
      contactId: 'contact-5',
      opportunityId: 'opp-1',
    });
    const calls = callsOf(fetchMock as never);
    const search = calls.find((c) => c.url.includes('/opportunities/search'));
    expect(search?.url).toContain('location_id=test-location');
    expect(search?.url).toContain('pipeline_id=pipe-1');
    expect(search?.url).toContain('contact_id=contact-5');
    // Contact+pipeline list matched locally — no free-text q.
    expect(search?.url).toContain('limit=100');
    expect(search?.url).not.toContain('q=');
    const create = calls.find((c) => c.method === 'POST' && c.url.endsWith('/opportunities/'));
    expect(create?.body).toMatchObject({
      pipelineId: 'pipe-1',
      locationId: 'test-location',
      name: 'GCore Order GC-1002',
      pipelineStageId: 'stage-received',
      status: 'open',
      contactId: 'contact-5',
      monetaryValue: 1234.5,
    });
    expect(create?.body?.customFields).toContainEqual({
      key: 'gcore_order_number',
      field_value: 'GC-1002',
    });
    expect(create?.body?.customFields).toContainEqual({
      key: 'po_number',
      field_value: 'PO-77',
    });
    expect(create?.body?.customFields).toContainEqual({
      key: 'estimate_total',
      field_value: 1234.5,
    });
    // Contact carries order tags and clears dormant.
    const addTags = calls.find(
      (c) => c.method === 'POST' && c.url.endsWith('/tags')
    );
    expect(addTags?.body?.tags).toContain('GCore Order');
    const removeTags = calls.find((c) => c.method === 'DELETE');
    expect(removeTags?.body?.tags).toContain('GCore Dormant');
    expect(removeTags?.body?.tags).toContain('GCore Order: shipped');
    expect(removeTags?.body?.tags).not.toContain('GCore Order: pending');
    // Placement stamps last-order fields; last_order_at is
    // date-only (YYYY-MM-DD) for a GHL date custom field.
    const upsert = calls.find((c) => c.url.includes('/contacts/upsert'));
    const contactFields = upsert?.body?.customFields as {
      key: string;
      field_value: unknown;
    }[];
    expect(contactFields).toContainEqual({
      key: 'contact.last_order_number',
      field_value: 'GC-1002',
    });
    const lastOrderAt = contactFields.find(
      (f) => f.key === 'contact.last_order_at'
    );
    expect(lastOrderAt?.field_value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('fulfillment transition updates the existing opportunity (idempotent, no duplicate create)', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, {
          opportunities: [
            { id: 'opp-other', name: 'GCore Order GC-9999' },
            { id: 'opp-1', name: 'GCore Order GC-1002' },
          ],
        });
      }
      return jsonResponse(200, { opportunity: { id: 'opp-1' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'shipped',
      estimateTotal: 1234.5,
      finalTotal: 1200,
      carrier: 'UPS',
      trackingNumber: '1Z999',
    });

    expect(result).toMatchObject({ synced: true, opportunityId: 'opp-1' });
    const calls = callsOf(fetchMock as never);
    expect(
      calls.some((c) => c.method === 'POST' && c.url.endsWith('/opportunities/'))
    ).toBe(false);
    const update = calls.find((c) => c.method === 'PUT');
    expect(update?.url).toBe(
      'https://services.leadconnectorhq.com/opportunities/opp-1'
    );
    expect(update?.body).toMatchObject({
      pipelineId: 'pipe-1',
      pipelineStageId: 'stage-shipped',
      status: 'open',
      monetaryValue: 1200, // final total replaces estimate
    });
    expect(update?.body?.customFields).toContainEqual({
      key: 'tracking_number',
      field_value: '1Z999',
    });
    expect(update?.body?.customFields).toContainEqual({
      key: 'final_total',
      field_value: 1200,
    });
  });

  it('matches an existing opportunity by order-number custom field even if renamed', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, {
          opportunities: [
            {
              id: 'opp-9',
              name: 'Renamed by hand',
              customFields: [
                { key: 'gcore_order_number', field_value: 'GC-1002' },
              ],
            },
          ],
        });
      }
      return jsonResponse(200, { opportunity: { id: 'opp-9' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'delivered',
      finalTotal: 1200,
      invoiceNumber: 'INV-1',
      invoiceAmount: 1200,
    });

    expect(result).toMatchObject({ synced: true, opportunityId: 'opp-9' });
    const calls = callsOf(fetchMock as never);
    const update = calls.find((c) => c.method === 'PUT');
    expect(update?.body).toMatchObject({
      pipelineStageId: 'stage-delivered',
      status: 'won',
    });
  });

  it('failed opportunity search returns failure and never creates (duplicate guard)', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(403, 'missing scope');
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'pending',
      estimateTotal: 100,
    });

    expect(result.synced).toBe(false);
    const calls = callsOf(fetchMock as never);
    expect(
      calls.some((c) => c.method === 'POST' && c.url.endsWith('/opportunities/'))
    ).toBe(false);
  });

  it('keys without pipeline: contact syncs, opportunity skipped, no opportunity calls', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'pending',
      estimateTotal: 100,
    });

    expect(result).toEqual({
      synced: true,
      contactId: 'contact-5',
      skipped: 'pipeline_not_configured',
    });
    const calls = callsOf(fetchMock as never);
    expect(calls.some((c) => c.url.includes('/opportunities'))).toBe(false);
  });

  it('pipeline without stage id: opportunity created without pipelineStageId', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    process.env.GOHIGHLEVEL_PIPELINE_ID = 'pipe-1';
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, { opportunities: [] });
      }
      if (init?.method === 'POST' && url.endsWith('/opportunities/')) {
        return jsonResponse(201, { opportunity: { id: 'opp-2' } });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1003',
      status: 'pending',
      estimateTotal: 50,
    });

    expect(result).toMatchObject({
      synced: true,
      opportunityId: 'opp-2',
      skipped: 'stage_not_configured',
    });
    const calls = callsOf(fetchMock as never);
    const create = calls.find((c) => c.method === 'POST' && c.url.endsWith('/opportunities/'));
    expect(create?.body).not.toHaveProperty('pipelineStageId');
  });

  it('opportunity create is not blind-retried on ambiguous 5xx/network (duplicate guard), but 429 retries', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();

    const runScenario = async (
      createImpl: () => Promise<unknown>
    ): Promise<{ result: unknown; createCalls: number }> => {
      let createCalls = 0;
      const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
        if (url.includes('/contacts/upsert')) {
          return jsonResponse(200, { contact: { id: 'contact-5' } });
        }
        if (url.includes('/opportunities/search')) {
          return jsonResponse(200, { opportunities: [] });
        }
        if (init?.method === 'POST' && url.endsWith('/opportunities/')) {
          createCalls += 1;
          return createImpl();
        }
        return jsonResponse(200, {});
      });
      vi.stubGlobal('fetch', fetchMock);
      const result = await syncOrderToGoHighLevel({
        email: 'golfer@example.com',
        orderNumber: 'GC-1002',
        status: 'pending',
        estimateTotal: 100,
      });
      return { result, createCalls };
    };

    // 500: the record may already exist — exactly one attempt.
    const fivexx = await runScenario(async () => jsonResponse(500, 'boom'));
    expect(fivexx.createCalls).toBe(1);
    expect(fivexx.result).toMatchObject({ synced: false });

    // Network failure: same, exactly one attempt.
    const network = await runScenario(async () => {
      throw new Error('socket hang up');
    });
    expect(network.createCalls).toBe(1);
    expect(network.result).toMatchObject({ synced: false });

    // 429: rejected before processing, safe to retry.
    let attempts = 0;
    const rateLimited = await runScenario(async () => {
      attempts += 1;
      return attempts === 1
        ? jsonResponse(429, 'slow down')
        : jsonResponse(201, { opportunity: { id: 'opp-7' } });
    });
    expect(rateLimited.createCalls).toBe(2);
    expect(rateLimited.result).toMatchObject({
      synced: true,
      opportunityId: 'opp-7',
    });
  });

  it('matchOpportunity ignores value-only hits on other/id-only fields, accepts name-identified field', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();

    const runWithSearch = async (opportunities: unknown[]) => {
      const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
        if (url.includes('/contacts/upsert')) {
          return jsonResponse(200, { contact: { id: 'contact-5' } });
        }
        if (url.includes('/opportunities/search')) {
          return jsonResponse(200, { opportunities });
        }
        if (init?.method === 'POST' && url.endsWith('/opportunities/')) {
          return jsonResponse(201, { opportunity: { id: 'opp-new' } });
        }
        return jsonResponse(200, { opportunity: { id: 'opp-existing' } });
      });
      vi.stubGlobal('fetch', fetchMock);
      const result = await syncOrderToGoHighLevel({
        email: 'golfer@example.com',
        orderNumber: 'GC-1002',
        status: 'pending',
        estimateTotal: 100,
      });
      return { result, calls: callsOf(fetchMock as never) };
    };

    // PO number equal to the order number, plus an id-only field
    // with the same value: neither may match — a create happens.
    const noMatch = await runWithSearch([
      {
        id: 'opp-po',
        name: 'Some other deal',
        customFields: [
          { key: 'po_number', field_value: 'GC-1002' },
          { id: 'field-abc', field_value: 'GC-1002' },
        ],
      },
    ]);
    expect(noMatch.result).toMatchObject({ opportunityId: 'opp-new' });
    expect(noMatch.calls.some((c) => c.method === 'PUT')).toBe(false);

    // Key absent but field name identifies it: match + update.
    const nameMatch = await runWithSearch([
      {
        id: 'opp-existing',
        name: 'Renamed by hand',
        customFields: [
          { id: 'field-abc', name: 'GCore Order Number', field_value: 'GC-1002' },
        ],
      },
    ]);
    expect(nameMatch.result).toMatchObject({ opportunityId: 'opp-existing' });
    expect(nameMatch.calls.some((c) => c.method === 'PUT')).toBe(true);
    expect(
      nameMatch.calls.some(
        (c) => c.method === 'POST' && c.url.endsWith('/opportunities/')
      )
    ).toBe(false);
  });

  it('admin transition: opportunity + status tag only, cleared fields sent as explicit clears', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, {
          opportunities: [{ id: 'opp-1', name: 'GCore Order GC-1002' }],
        });
      }
      return jsonResponse(200, { opportunity: { id: 'opp-1' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'confirmed',
      estimateTotal: 1234.5,
      // Admin cleared final total / tracking / invoice:
      finalTotal: null,
      carrier: null,
      trackingNumber: null,
      invoiceNumber: null,
      invoiceAmount: null,
      invoiceTerms: null,
      kind: 'admin_transition',
      source: 'GCore Order Status Update',
    });

    expect(result).toMatchObject({ synced: true, opportunityId: 'opp-1' });
    const calls = callsOf(fetchMock as never);

    // Contact: no last-order fields stamped on an admin sync.
    const upsert = calls.find((c) => c.url.includes('/contacts/upsert'));
    expect(upsert?.body).not.toHaveProperty('customFields');
    // Tags: status tag only; dormant is NOT cleared.
    const addTags = calls.find((c) => c.method === 'POST' && c.url.endsWith('/tags'));
    expect(addTags?.body?.tags).toEqual(['GCore Order: confirmed']);
    const removeTags = calls.find((c) => c.method === 'DELETE');
    expect(removeTags?.body?.tags).not.toContain('GCore Dormant');
    expect(removeTags?.body?.tags).toContain('GCore Order: pending');

    // Opportunity: explicit '' clears + monetaryValue back to estimate.
    const update = calls.find((c) => c.method === 'PUT');
    expect(update?.body).toMatchObject({
      pipelineStageId: 'stage-confirmed',
      monetaryValue: 1234.5,
    });
    for (const key of [
      'final_total',
      'carrier',
      'tracking_number',
      'invoice_number',
      'invoice_amount',
      'invoice_terms',
    ]) {
      expect(update?.body?.customFields).toContainEqual({
        key,
        field_value: '',
      });
    }
  });

  it('rejected explicit clears (422) retry once without them so the stage still moves', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    let putCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, {
          opportunities: [{ id: 'opp-1', name: 'GCore Order GC-1002' }],
        });
      }
      if (init?.method === 'PUT') {
        putCalls += 1;
        return putCalls === 1
          ? jsonResponse(422, { message: 'empty value not allowed' })
          : jsonResponse(200, { opportunity: { id: 'opp-1' } });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'shipped',
      estimateTotal: 100,
      finalTotal: null,
      trackingNumber: null,
      invoiceNumber: null,
      kind: 'admin_transition',
    });

    expect(result).toMatchObject({ synced: true, opportunityId: 'opp-1' });
    const puts = callsOf(fetchMock as never).filter((c) => c.method === 'PUT');
    expect(puts).toHaveLength(2);
    const firstFields = puts[0].body?.customFields as { field_value: unknown }[];
    expect(firstFields.some((f) => f.field_value === '')).toBe(true);
    const secondFields = puts[1].body?.customFields as { field_value: unknown }[];
    expect(secondFields.some((f) => f.field_value === '')).toBe(false);
    expect(puts[1].body).toMatchObject({ pipelineStageId: 'stage-shipped' });
  });

  it('error logging sanitizes upstream code/message: no raw body, emails, phones, or long tokens', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(400, {
          code: 'INVALID_CONTACT',
          message:
            'Contact golfer@example.com / +1 (555) 123-4567 rejected, ref abcdef0123456789abcdef0123456789',
          contact: { email: 'golfer@example.com', phone: '5551234567' },
        })
      )
    );

    const result = await syncContactToGoHighLevel({
      email: 'golfer@example.com',
    });

    expect(result.synced).toBe(false);
    if (!result.synced) {
      expect(result.reason).toContain('(400)');
      expect(result.reason).toContain('INVALID_CONTACT');
      expect(result.reason).not.toContain('golfer@example.com');
      expect(result.reason).not.toContain('555');
      expect(result.reason).not.toContain('abcdef0123456789');
    }
    const logged = errorSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('ghl.contact_sync_failed');
    expect(logged).not.toContain('golfer@example.com');
    expect(logged).not.toContain('555');
    expect(logged).not.toContain('abcdef0123456789');
    errorSpy.mockRestore();
  });

  it('tag failure does not block opportunity sync when contactId is known', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    const fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
      if (url.includes('/contacts/upsert')) {
        return jsonResponse(200, { contact: { id: 'contact-5' } });
      }
      if (url.endsWith('/tags')) {
        return jsonResponse(500, 'tag service down');
      }
      if (url.includes('/opportunities/search')) {
        return jsonResponse(200, { opportunities: [] });
      }
      if (init?.method === 'POST' && url.endsWith('/opportunities/')) {
        return jsonResponse(201, { opportunity: { id: 'opp-8' } });
      }
      return jsonResponse(200, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncOrderToGoHighLevel({
      email: 'golfer@example.com',
      orderNumber: 'GC-1002',
      status: 'pending',
      estimateTotal: 100,
    });

    expect(result).toEqual({
      synced: true,
      contactId: 'contact-5',
      opportunityId: 'opp-8',
      skipped: 'contact_tags_failed',
    });
  });

  it('failure isolation: CRM 500s return synced:false, never throw into order path', async () => {
    process.env.GOHIGHLEVEL_API_KEY = 'test-api-key';
    process.env.GOHIGHLEVEL_LOCATION_ID = 'test-location';
    configurePipeline();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, 'boom')));

    await expect(
      syncOrderToGoHighLevel({
        email: 'golfer@example.com',
        orderNumber: 'GC-1002',
        status: 'pending',
        estimateTotal: 100,
      })
    ).resolves.toMatchObject({ synced: false });
  });
});
