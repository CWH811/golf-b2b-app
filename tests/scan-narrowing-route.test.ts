import { describe, it, expect, vi, beforeEach } from 'vitest';

// Step 5: with a distributor-scale visible catalog, the scan
// route must NOT stuff every SKU into one prompt. Stage 1
// describes the part, the server narrows by text match, stage 2
// picks from the short candidate list only.

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.GEMINI_API_KEY = 'test-gemini-key';

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
    get: () => undefined,
  })),
}));

const mockFrom = vi.fn();
const mockSelect = vi.fn();
const mockOrder = vi.fn();
const mockRange = vi.fn();
const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockProfileSelect = vi.fn();
const mockProfileEq = vi.fn();
const mockProfileMaybeSingle = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

const mockGenerateContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn(function MockGoogleGenAI(this: Record<string, unknown>) {
    this.models = { generateContent: mockGenerateContent };
    return this;
  }),
}));

import { POST } from '@/app/api/scan/route';

function largeCatalog() {
  const filler = Array.from({ length: 200 }, (_, i) => ({
    sku: `FILLER-${i}`,
    name: `Irrigation fitting number ${i}`,
    sell_price: 9.99,
    is_visible: true,
    category: 'Irrigation',
    supplier: 'Par Aide',
    description: null,
  }));
  return [
    ...filler,
    {
      sku: 'SG-FLAG-36',
      name: 'Tournament Flagstick 36in Red',
      sell_price: 42.5,
      is_visible: true,
      category: 'Flags & Poles',
      supplier: 'Standard Golf',
      description: null,
    },
  ];
}

function createMockRequest() {
  const formData = new FormData();
  formData.append(
    'image',
    new File([Uint8Array.from([1, 2, 3])], 'scan.png', { type: 'image/png' })
  );
  return new Request('http://localhost/api/scan', {
    method: 'POST',
    body: formData,
  });
}

function promptOf(callIndex: number): string {
  const call = mockGenerateContent.mock.calls[callIndex][0] as {
    contents: unknown[];
  };
  return String(call.contents[0]);
}

describe('POST /api/scan candidate narrowing (Step 5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    mockRange.mockResolvedValue({ data: largeCatalog(), error: null });
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'narrowing-user' } },
      error: null,
    });
  });

  it('describes first, then picks from narrowed candidates only', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({
        text: JSON.stringify({
          description: 'A red tournament flagstick',
          keywords: ['flagstick', 'tournament', 'red'],
          category_hint: 'Flags & Poles',
          visible_text: null,
          low_light: false,
        }),
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          match_found: true,
          matched_sku: 'SG-FLAG-36',
          confidence: 93,
          reasoning: 'Matches the flagstick.',
          low_light: false,
        }),
      });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.match_found).toBe(true);
    expect(body.matched_sku).toBe('SG-FLAG-36');
    expect(body.needs_review).toBe(false);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);

    // Stage 1 sees no catalog at all; stage 2 sees the flagstick
    // but not the 200 unrelated irrigation fillers.
    expect(promptOf(0)).not.toContain('FILLER-');
    expect(promptOf(0)).not.toContain('SG-FLAG-36');
    expect(promptOf(1)).toContain('SG-FLAG-36');
    expect(promptOf(1)).not.toContain('FILLER-');
  });

  it('reports no match without a second call when narrowing finds nothing', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'A turkey sandwich',
        keywords: ['sandwich', 'turkey'],
        category_hint: null,
        visible_text: null,
        low_light: false,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.reasoning).toContain("couldn't find anything");
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('rejects a stage-2 SKU outside the candidate list', async () => {
    mockGenerateContent
      .mockResolvedValueOnce({
        text: JSON.stringify({
          description: 'A red tournament flagstick',
          keywords: ['flagstick'],
          category_hint: null,
          visible_text: null,
          low_light: false,
        }),
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          match_found: true,
          // In the catalog, but NOT in the narrowed candidates the
          // model was shown — the guard must still reject it.
          matched_sku: 'FILLER-7',
          confidence: 97,
          reasoning: 'Trust me.',
          low_light: false,
        }),
      });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.matched_sku).toBeNull();
    expect(body.product_details).toBeUndefined();
  });

  it('short-circuits low-light photos after stage 1', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        description: 'Too dark to tell',
        keywords: ['dark'],
        category_hint: null,
        visible_text: null,
        low_light: true,
      }),
    });

    const response = await POST(createMockRequest());
    const body = await response.json();

    expect(body.match_found).toBe(false);
    expect(body.low_light).toBe(true);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });
});
