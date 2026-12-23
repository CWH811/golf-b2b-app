import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { GoogleGenAI } from '@google/genai';
import { logger } from '@/lib/logger';
import { requireApprovedAccount, type AccountGateClient } from '@/lib/account-server';
import { fetchAllPages } from '@/lib/pagination';
import {
  DIRECT_CATALOG_LIMIT,
  SCAN_CONFIDENCE_THRESHOLD,
  narrowScanCandidates,
  parseScanDescription,
  type ScanDescription,
  type ScanProduct,
} from '@/lib/scan';

// Step 5 scanner polish:
//  - Candidate narrowing (lib/scan): small visible catalogs keep
//    the single-pass prompt; large ones go two-stage — the model
//    describes the part, the server filters the catalog by text
//    match, and the model picks a SKU from the short candidate
//    list only. The whole catalog is never stuffed into a prompt.
//  - Low confidence (<85%) is flagged needs_review so the UI
//    routes the customer to verify/search before ordering.
//  - No raw error text reaches the customer: provider/DB/model
//    failures are logged server-side and answered with friendly,
//    actionable copy. The hallucinated-SKU guard, Step 4 approval
//    gate, and per-user rate limit are unchanged.

type ProductRecord = {
  sku: string;
  name: string;
  sell_price?: number | null;
  is_visible?: boolean | null;
  status?: string | null;
  category?: string | null;
  supplier?: string | null;
  description?: string | null;
  image_url?: string | null;
};

type AIResult = {
  match_found: boolean;
  matched_sku: string | null;
  confidence: number;
  reasoning: string;
  needs_review?: boolean;
  product_details?: { sku: string; name: string; base_price: number; image_url: string | null; supplier: string | null; category: string | null };
  error?: string;
  timeout?: boolean;
  low_light?: boolean;
};

// Overall budget across both AI stages, sized for poor field
// connectivity. Each call races whatever time is left.
const SCAN_TIMEOUT_MS = 25000;

// ── Best-effort per-user rate limit ──
// This is an in-memory map, so it only bounds abuse within a single
// serverless instance/process — it is NOT a distributed rate limiter.
// It still meaningfully reduces the blast radius of a single
// compromised/malicious account hammering the (paid) Gemini API from
// one warm instance. For real distributed limiting, back this with
// Upstash/Vercel KV keyed the same way.
// Note: a large-catalog scan now makes two model calls per request
// (describe + pick); the per-request limit still bounds that to at
// most 2x calls per user per window.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitBuckets = new Map<string, { count: number; windowStart: number }>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);

  if (!bucket || now - bucket.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitBuckets.set(key, { count: 1, windowStart: now });
    return false;
  }

  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX_REQUESTS;
}

const FRIENDLY = {
  unparseable:
    "We couldn't identify that photo. Try again with the part filling the frame, in good light.",
  noCandidates:
    "We couldn't find anything in the catalog that looks like that. Search the catalog by name, or email us a photo and we'll help.",
  hallucinated:
    "We couldn't confidently match that photo to a catalog product. Search the catalog by name instead.",
  emptyCatalog:
    'The catalog is still being stocked for the pilot, so there is nothing to match against yet. Browse the catalog, or email us what you need.',
  lowLight:
    'That photo is too dark or blurry to identify. Try again in better light with the part filling the frame.',
  generic:
    'Something went wrong while scanning. Please try again, or search the catalog by name.',
} as const;

function noMatch(reasoning: string, extra?: Partial<AIResult>): NextResponse {
  return NextResponse.json({
    match_found: false,
    matched_sku: null,
    confidence: 0,
    reasoning,
    needs_review: false,
    low_light: false,
    ...extra,
  } as AIResult);
}

function parseModelJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const deadline = Date.now() + SCAN_TIMEOUT_MS;
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
            } catch {
              // Safely ignore errors if the browser blocks setting cookies here
            }
          },
        },
      }
    );

    // Belt-and-suspenders: the app's proxy (middleware) already
    // redirects unauthenticated requests to /login, but check here
    // too so this route is self-evidently safe and so we have a
    // stable per-user key for rate limiting below.
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    // Step 4: scanning is an approved-account privilege (admins
    // included via is_approved()). Pending/disabled accounts get
    // a clear 403 and can browse the catalog meanwhile; ordering
    // is gated separately inside create_order.
    const gate = await requireApprovedAccount(
      supabase as unknown as AccountGateClient,
      user.id
    );
    if (!gate.ok) {
      return NextResponse.json(
        { error: gate.error, approval_status: gate.approvalStatus },
        { status: gate.status }
      );
    }

    if (isRateLimited(user.id)) {
      return NextResponse.json(
        { error: 'Too many scan requests. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('image') as File;
    if (!file) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 });
    }

    // Validate file type
    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    if (!validTypes.includes(file.type)) {
      return NextResponse.json(
        { error: 'Unsupported image format. Please use JPEG, PNG, or WebP.' },
        { status: 400 }
      );
    }

    // Validate file size (max 10MB)
    const MAX_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: 'Image too large. Maximum size is 10MB.' },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const base64Image = buffer.toString('base64');

    // Page through the whole catalog: PostgREST caps a response at
    // max-rows (1000 default), so one .range(0, 9999) would
    // silently hide every visible product past the first page
    // from the scanner once the distributor catalog is priced.
    const { data: products, error: dbError } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('products')
          .select('sku, name, sell_price, is_visible, status, category, supplier, description, image_url')
          .order('sku', { ascending: true })
          .range(from, to)
    );

    if (dbError) throw new Error(dbError.message);

    // Step 2: the scanner only ever matches customer-visible
    // products with a sell price. RLS already restricts customer
    // sessions to those rows; this filter also covers admin
    // sessions (which can read hidden rows) and pre-migration rows
    // that have no sell_price yet. base_price in the response is
    // the estimated (list) price, kept for scanner/cart compat.
    const productList: ScanProduct[] = ((products ?? []) as ProductRecord[])
      .filter(
        (product) =>
          product.is_visible === true &&
          // Null status is legacy-active (create_order coalesces
          // it the same way); a SQL .neq('archived') would drop
          // those rows because NULL comparisons are never true.
          product.status !== 'archived' &&
          typeof product.sell_price === 'number' &&
          product.sell_price > 0
      )
      .map((product) => ({
        sku: product.sku,
        name: product.name,
        base_price: product.sell_price as number,
        category: product.category ?? null,
        supplier: product.supplier ?? null,
        description: product.description ?? null,
        image_url: product.image_url ?? null,
      }));

    if (productList.length === 0) {
      // Pilot reality: catalog loaded but hidden pending pricing.
      // Say so plainly instead of burning an AI call to match
      // against nothing.
      return noMatch(FRIENDLY.emptyCatalog);
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

    const callModel = async (prompt: string): Promise<string> => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error('AI scan timed out');
      }
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AI scan timed out')), remaining)
      );
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: [
            prompt,
            {
              inlineData: {
                data: base64Image,
                mimeType: file.type,
              },
            },
          ],
        }),
        timeoutPromise,
      ]);
      return response.text ?? '';
    };

    // ── Candidate narrowing ──
    let candidates = productList;
    let description: ScanDescription | null = null;

    if (productList.length > DIRECT_CATALOG_LIMIT) {
      const describePrompt = `You are a product identification assistant for a golf course supply catalog.
Look at the uploaded image and describe the part or product shown. Do NOT guess a SKU.

Return ONLY a JSON object with these exact keys:
"description": string, one or two sentences describing the item (type of part, material, color, shape, size cues),
"keywords": array of 5-12 short search keywords a catalog might use for this item (product type, synonyms, material, color),
"category_hint": string or null, the supply category it likely belongs to (for example "Flags & Poles", "Irrigation", "Course Markers"),
"visible_text": string or null, any brand name, part number, or text readable in the image,
"low_light": boolean, true if the image is too dark, blurry, or poorly lit to identify the item`;

      const described = parseScanDescription(
        parseModelJson(await callModel(describePrompt))
      );
      if (!described) {
        return noMatch(FRIENDLY.unparseable);
      }
      if (described.lowLight) {
        return noMatch(FRIENDLY.lowLight, { low_light: true });
      }
      description = described;
      candidates = narrowScanCandidates(productList, described).candidates;
      if (candidates.length === 0) {
        logger.info('Scan narrowing found no candidates', {
          catalogSize: productList.length,
          keywords: described.keywords,
        });
        return noMatch(FRIENDLY.noCandidates);
      }
    }

    const catalogContext = candidates
      .map((product) =>
        `SKU: ${product.sku} | Name: ${product.name} | Estimated price: $${product.base_price}` +
        (product.category ? ` | Category: ${product.category}` : '')
      )
      .join('\n');

    const prompt = `You are a B2B product identification AI for a golf course operations platform.
Review the uploaded image carefully.
${description ? `\nA first pass described the item as: ${description.description}${description.visibleText ? ` Visible text: ${description.visibleText}.` : ''}\n` : ''}
Here ${candidates.length === productList.length ? 'is our current catalog' : 'are the catalog candidates that may match'}:
${catalogContext}

Determine if the item in the image matches exactly with any item in the list above.
Consider the following:
- Only choose a SKU from the list above. Never invent a SKU.
- If the image is too dark, blurry, or poorly lit, set "low_light": true and explain why.
- If no match is found, set "match_found": false and explain what was seen vs what's in the list.
- If a match is found, provide the exact SKU and confidence score.

Return ONLY a JSON object with these exact keys:
"match_found": boolean,
"matched_sku": string or null,
"confidence": number 0-100,
"reasoning": string explaining the match or why it failed,
"low_light": boolean (true if image quality is insufficient)`;

    const parsed = parseModelJson(await callModel(prompt));
    if (!parsed) {
      return noMatch(FRIENDLY.unparseable);
    }

    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.min(100, Math.max(0, Math.round(parsed.confidence)))
        : 0;
    const reasoning =
      typeof parsed.reasoning === 'string' && parsed.reasoning.trim()
        ? parsed.reasoning.trim().slice(0, 500)
        : '';
    const lowLight = parsed.low_light === true;

    if (parsed.match_found === true && typeof parsed.matched_sku === 'string') {
      // Hallucinated-SKU guard: the match must be one of the
      // candidates the model was actually shown (always a subset
      // of visible, sell-priced products).
      const matchedProduct = candidates.find(
        (product) => product.sku === parsed.matched_sku
      );
      if (!matchedProduct) {
        logger.info('Scan model returned SKU outside candidate list', {
          matchedSku: parsed.matched_sku,
          candidateCount: candidates.length,
        });
        return noMatch(FRIENDLY.hallucinated, { low_light: lowLight });
      }

      const needsReview = confidence < SCAN_CONFIDENCE_THRESHOLD;
      return NextResponse.json({
        match_found: true,
        matched_sku: matchedProduct.sku,
        confidence,
        reasoning: needsReview
          ? `Possible match (${confidence}% confidence) — please verify this is the right part before ordering.${reasoning ? ` ${reasoning}` : ''}`
          : reasoning,
        needs_review: needsReview,
        low_light: lowLight,
        product_details: {
          sku: matchedProduct.sku,
          name: matchedProduct.name,
          base_price: matchedProduct.base_price,
          image_url: matchedProduct.image_url ?? null,
          supplier: matchedProduct.supplier ?? null,
          category: matchedProduct.category ?? null,
        },
      } as AIResult);
    }

    if (lowLight) {
      return noMatch(reasoning || FRIENDLY.lowLight, { low_light: true });
    }
    return noMatch(reasoning || FRIENDLY.noCandidates);
  } catch (error: unknown) {
    const isTimeout = error instanceof Error && error.message.includes('timed out');
    logger.error('Vision pipeline error', {
      isTimeout,
      error: error instanceof Error ? error.message : String(error),
    });

    if (isTimeout) {
      return NextResponse.json({
        match_found: false,
        matched_sku: null,
        confidence: 0,
        reasoning: 'The scan timed out, likely due to a weak connection. Please try again where you have better signal, or search the catalog by name.',
        needs_review: false,
        timeout: true,
        low_light: false,
      } as AIResult);
    }

    // Raw provider/DB error text is logged above, never returned:
    // it can carry internal details and means nothing to a customer
    // standing on a fairway.
    return NextResponse.json({
      match_found: false,
      matched_sku: null,
      confidence: 0,
      reasoning: FRIENDLY.generic,
      error: FRIENDLY.generic,
      needs_review: false,
      low_light: false,
    } as AIResult);
  }
}
