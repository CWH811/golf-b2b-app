import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Set required env vars before importing the route
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.GEMINI_API_KEY = 'test-gemini-key';

// Mock next/headers cookies
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

// Mock Supabase before importing the route
const mockFrom = vi.fn();
const mockSelect = vi.fn();
const mockOrder = vi.fn();
const mockRange = vi.fn();
const mockGetUser = vi.fn();
// Step 4 approval gate: is_approved RPC + own-profile status read.
const mockRpc = vi.fn();
const mockProfileSelect = vi.fn();
const mockProfileEq = vi.fn();
const mockProfileMaybeSingle = vi.fn();

// The route pages: from('products').select(...).order('sku').range(from, to)
mockFrom.mockReturnValue({ select: mockSelect });
mockSelect.mockReturnValue({ order: mockOrder });
mockOrder.mockReturnValue({ range: mockRange });
mockRange.mockResolvedValue({
  data: [
    { sku: 'GB-12', name: 'Golf Balls (Pack of 12)', base_price: 29.99, sell_price: 29.99, is_visible: true },
    { sku: 'TEE-01', name: 'Pro Tees', base_price: 5.99, sell_price: 5.99, is_visible: true },
  ],
  error: null,
});

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

// Mock Google GenAI
const mockGenerateContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(function MockGoogleGenAI(this: Record<string, unknown>) {
    this.models = {
      generateContent: mockGenerateContent,
    };
    return this;
  }),
}));

// Import the route after mocks are set up
import { POST } from '@/app/api/scan/route';

function createMockRequest(imageData?: string, contentType = 'image/png') {
  const formData = new FormData();
  const bytes = Uint8Array.from(
    imageData ? Array.from(imageData).map((c) => c.charCodeAt(0)) : [1, 2, 3, 4, 5]
  );
  const file = new File([bytes], 'scan.png', { type: contentType });
  formData.append('image', file);
  return new Request('http://localhost/api/scan', {
    method: 'POST',
    body: formData,
  });
}

describe('POST /api/scan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    // Approved by default so existing scan-behavior tests are
    // unaffected; approval-gate tests below override per-case.
    mockRpc.mockResolvedValue({ data: true, error: null });
    mockProfileSelect.mockReturnValue({ eq: mockProfileEq });
    mockProfileEq.mockReturnValue({ maybeSingle: mockProfileMaybeSingle });
    mockProfileMaybeSingle.mockResolvedValue({
      data: { approval_status: 'approved' },
      error: null,
    });
    mockFrom.mockImplementation((table: string) =>
      table === 'profiles'
        ? { select: mockProfileSelect }
        : { select: mockSelect }
    );
    mockSelect.mockReturnValue({ order: mockOrder });
    mockOrder.mockReturnValue({ range: mockRange });
    mockRange.mockResolvedValue({
      data: [
        { sku: 'GB-12', name: 'Golf Balls (Pack of 12)', base_price: 29.99, sell_price: 29.99, is_visible: true },
        { sku: 'TEE-01', name: 'Pro Tees', base_price: 5.99, sell_price: 5.99, is_visible: true },
      ],
      error: null,
    });
    // Authenticated by default so existing scan-behavior tests are unaffected;
    // auth/rate-limit-specific tests below override this per-case.
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 401 when the user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'Auth error' } });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe('Unauthorized. Please log in.');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('returns 429 after exceeding the per-user rate limit', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: false,
        matched_sku: null,
        confidence: 0,
        reasoning: 'No match.',
        low_light: false,
      }),
    });

    // Use a dedicated user id so this test's bucket doesn't collide
    // with other tests sharing the module-level rate limit map.
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'rate-limit-test-user' } },
      error: null,
    });

    let lastResponse;
    for (let i = 0; i < 21; i += 1) {
      lastResponse = await POST(createMockRequest());
    }

    expect(lastResponse!.status).toBe(429);
    const body = await lastResponse!.json();
    expect(body.error).toContain('Too many scan requests');
  });

  it('returns 400 when no image is provided', async () => {
    const formData = new FormData();
    const request = new Request('http://localhost/api/scan', {
      method: 'POST',
      body: formData,
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('No image provided');
  });

  it('returns 400 for unsupported image types', async () => {
    const request = createMockRequest('test', 'image/gif');
    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('Unsupported image format');
  });

  it('returns 400 for files larger than 10MB', async () => {
    // Create a fake large file directly in formData
    const formData = new FormData();
    const largeBytes = new Uint8Array(11 * 1024 * 1024); // 11MB
    const file = new File([largeBytes], 'large.png', { type: 'image/png' });
    formData.append('image', file);

    const request = new Request('http://localhost/api/scan', {
      method: 'POST',
      body: formData,
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toContain('Image too large');
  });

  it('returns a successful match when AI finds a high-confidence match', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: true,
        matched_sku: 'GB-12',
        confidence: 95,
        reasoning: 'Clear match on the golf ball packaging.',
        low_light: false,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.match_found).toBe(true);
    expect(body.matched_sku).toBe('GB-12');
    expect(body.confidence).toBe(95);
    expect(body.product_details).toEqual({
      sku: 'GB-12',
      name: 'Golf Balls (Pack of 12)',
      base_price: 29.99,
      image_url: null,
      supplier: null,
      category: null,
    });
  });

  it('triggers manual review flag for confidence below 85%', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: true,
        matched_sku: 'GB-12',
        confidence: 70,
        reasoning: 'Possible match but packaging is unclear.',
        low_light: false,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.match_found).toBe(true);
    expect(body.confidence).toBe(70);
    // Step 5: <85% is flagged for review routing in the UI.
    expect(body.needs_review).toBe(true);
    expect(body.reasoning).toContain('Possible match');
    expect(body.reasoning).toContain('verify');
    expect(body.product_details).toEqual({
      sku: 'GB-12',
      name: 'Golf Balls (Pack of 12)',
      base_price: 29.99,
      image_url: null,
      supplier: null,
      category: null,
    });
  });

  it('handles AI hallucinating a SKU not in the catalog', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: true,
        matched_sku: 'FAKE-SKU',
        confidence: 92,
        reasoning: 'Matched to a product.',
        low_light: false,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.matched_sku).toBeNull();
    // Friendly copy only — no internal "hallucinated SKU" wording.
    expect(body.reasoning).toContain("couldn't confidently match");
    expect(body.reasoning).not.toContain('hallucinated');
  });

  it('returns no match when AI does not find a match', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: false,
        matched_sku: null,
        confidence: 0,
        reasoning: 'No catalog item matches the image.',
        low_light: false,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.matched_sku).toBeNull();
    expect(body.reasoning).toBe('No catalog item matches the image.');
  });

  it('returns low_light flag for poorly lit images', async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: false,
        matched_sku: null,
        confidence: 0,
        reasoning: 'Image is too dark to identify the product.',
        low_light: true,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.low_light).toBe(true);
    expect(body.match_found).toBe(false);
  });

  it('handles malformed JSON from the AI', async () => {
    mockGenerateContent.mockResolvedValue({
      text: 'This is not JSON at all',
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.match_found).toBe(false);
    expect(body.reasoning).toContain("couldn't identify");
    expect(body.reasoning).not.toContain('unparseable');
  });

  it('never returns raw provider error text', async () => {
    mockGenerateContent.mockRejectedValue(
      new Error('Gemini API key invalid: projects/123/locations/us-central1')
    );

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.reasoning).not.toContain('Gemini');
    expect(body.error).not.toContain('projects/123');
    expect(body.reasoning).toContain('Something went wrong');
  });

  it('says the catalog is being stocked when nothing is visible yet', async () => {
    mockRange.mockResolvedValue({
      data: [
        { sku: 'HIDDEN-1', name: 'Hidden Distributor Item', sell_price: null, is_visible: false },
      ],
      error: null,
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.reasoning).toContain('still being stocked');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('returns a timeout error when AI takes too long', async () => {
    // Simulate the route's 15s timeout being exceeded by having
    // generateContent reject with a timeout-style error.
    // The route's catch block checks for "timed out" in the message.
    mockGenerateContent.mockRejectedValue(
      new Error('AI scan timed out after 15 seconds')
    );

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.timeout).toBe(true);
    expect(body.reasoning).toContain('timed out');
  });
});
describe('POST /api/scan hidden products', () => {
  it('never matches a hidden product even if the AI names it', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    mockFrom.mockImplementation((table: string) =>
      table === 'profiles'
        ? { select: mockProfileSelect }
        : { select: mockSelect }
    );
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    mockRange.mockResolvedValue({
      data: [
        { sku: 'GB-12', name: 'Golf Balls (Pack of 12)', base_price: 29.99, sell_price: 29.99, is_visible: true },
        { sku: 'HIDDEN-1', name: 'Hidden Distributor Item', base_price: 0, sell_price: null, is_visible: false },
      ],
      error: null,
    });
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        match_found: true,
        matched_sku: 'HIDDEN-1',
        confidence: 97,
        reasoning: 'Looks like the hidden item.',
        low_light: false,
      }),
    });
    const response = await POST(createMockRequest());
    const body = await response.json();
    expect(body.match_found).toBe(false);
    expect(body.product_details).toBeUndefined();
  });
});

describe('POST /api/scan approval gate (Step 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProfileSelect.mockReturnValue({ eq: mockProfileEq });
    mockProfileEq.mockReturnValue({ maybeSingle: mockProfileMaybeSingle });
    mockFrom.mockImplementation((table: string) =>
      table === 'profiles'
        ? { select: mockProfileSelect }
        : { select: mockSelect }
    );
    mockSelect.mockReturnValue({ order: mockOrder });
    mockOrder.mockReturnValue({ range: mockRange });
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'pending-user' } },
      error: null,
    });
  });

  it('returns 403 for a pending account without calling the AI', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    mockProfileMaybeSingle.mockResolvedValue({
      data: { approval_status: 'pending' },
      error: null,
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('awaiting approval');
    expect(body.approval_status).toBe('pending');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('returns 403 with the disabled message for a disabled account', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    mockProfileMaybeSingle.mockResolvedValue({
      data: { approval_status: 'disabled' },
      error: null,
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('disabled');
    expect(body.approval_status).toBe('disabled');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('treats a missing profile as pending', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    mockProfileMaybeSingle.mockResolvedValue({ data: null, error: null });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.approval_status).toBe('pending');
  });

  it('fails closed with 500 when the approval check errors', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'function is_approved does not exist' },
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).not.toContain('is_approved');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});
