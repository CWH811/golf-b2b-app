// Step 5 scanner logic: candidate narrowing + result states.
//
// The scan route used to stuff every visible SKU into the Gemini
// prompt. That was fine for a handful of products and breaks down
// at distributor-catalog scale (thousands of visible SKUs once
// estimate pricing is set): huge prompts, slower and pricier calls, and a
// model picking from a list it cannot really read. Now:
//
//   - Small visible catalog (<= DIRECT_CATALOG_LIMIT): single pass,
//     exactly as before.
//   - Large catalog: two stages. Stage 1 asks the model only to
//     describe the part (type, keywords, visible text, category
//     hint). The server then filters the catalog by text match and
//     caps the candidates; stage 2 asks the model to pick a SKU
//     from that short list only.
//
// The hallucinated-SKU guard is unchanged and now stricter: a
// matched SKU must be inside the candidate list the model was
// actually shown, which is always a subset of visible, sell-priced
// products. Approval gating and rate limits live in the route.

export const SCAN_CONFIDENCE_THRESHOLD = 85;
export const MAX_SCAN_CANDIDATES = 60;
/** At or below this many visible products, one prompt pass is fine. */
export const DIRECT_CATALOG_LIMIT = MAX_SCAN_CANDIDATES;

export interface ScanProduct {
  sku: string;
  name: string;
  /** Estimated (list) price, legacy name for scanner/cart compat. */
  base_price: number;
  category?: string | null;
  supplier?: string | null;
  description?: string | null;
  image_url?: string | null;
}

/** Stage-1 model output: what the photo shows, no SKU picking yet. */
export interface ScanDescription {
  description: string;
  keywords: string[];
  categoryHint: string | null;
  visibleText: string | null;
  lowLight: boolean;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'golf', 'course', 'product', 'item',
  'part', 'parts', 'unknown', 'image', 'photo', 'picture', 'shows',
  'showing', 'visible', 'object', 'this', 'that', 'from', 'into',
]);

/**
 * Normalize free text into comparable tokens: lowercase, split on
 * non-alphanumerics, drop stopwords and 1-2 character noise (but
 * keep short alphanumeric codes like "5x" out — SKU matching uses
 * whole-SKU comparison separately).
 */
export function scanTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
  return [...new Set(tokens)];
}

function tokenSet(text: string | null | undefined): Set<string> {
  return new Set(scanTokens(text));
}

/**
 * Score one product against the stage-1 description. Name matches
 * weigh most (that is what the model describes), then category,
 * then supplier/description. A keyword that appears in the SKU
 * itself is a strong signal (visible part numbers).
 */
export function scoreScanCandidate(
  product: ScanProduct,
  description: ScanDescription
): number {
  const keywords = new Set<string>();
  for (const keyword of description.keywords) {
    for (const token of scanTokens(keyword)) keywords.add(token);
  }
  for (const token of scanTokens(description.description)) keywords.add(token);
  for (const token of scanTokens(description.visibleText)) keywords.add(token);
  if (keywords.size === 0) return 0;

  const nameTokens = tokenSet(product.name);
  const categoryTokens = tokenSet(product.category);
  const hintTokens = tokenSet(description.categoryHint);
  const supplierTokens = tokenSet(product.supplier);
  const descriptionTokens = tokenSet(product.description);
  const skuLower = product.sku.toLowerCase();

  let score = 0;
  for (const keyword of keywords) {
    if (nameTokens.has(keyword)) score += 3;
    if (categoryTokens.has(keyword)) score += 2;
    if (supplierTokens.has(keyword)) score += 1;
    if (descriptionTokens.has(keyword)) score += 1;
    if (skuLower.includes(keyword)) score += 4;
  }
  // Category hint agreeing with the product's category is worth a
  // nudge even when the hint words are not in the keyword list.
  for (const token of hintTokens) {
    if (categoryTokens.has(token)) score += 2;
  }
  return score;
}

export interface NarrowedCandidates {
  candidates: ScanProduct[];
  /** Score per candidate SKU, for logging/tests. */
  scores: Map<string, number>;
}

/**
 * Filter the visible catalog down to plausible candidates for the
 * described part: positive text-match score only, best first,
 * capped. An empty result means nothing in the catalog resembles
 * the description — the route reports no match instead of falling
 * back to stuffing the whole catalog into a prompt.
 */
export function narrowScanCandidates(
  products: ScanProduct[],
  description: ScanDescription,
  limit: number = MAX_SCAN_CANDIDATES
): NarrowedCandidates {
  const scored = products
    .map((product) => ({ product, score: scoreScanCandidate(product, description) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.sku.localeCompare(b.product.sku))
    .slice(0, Math.max(1, limit));
  return {
    candidates: scored.map((entry) => entry.product),
    scores: new Map(scored.map((entry) => [entry.product.sku, entry.score])),
  };
}

/** Parse + sanitize stage-1 model JSON. Returns null on garbage. */
export function parseScanDescription(raw: unknown): ScanDescription | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const description =
    typeof record.description === 'string' ? record.description.trim() : '';
  const rawKeywords = Array.isArray(record.keywords) ? record.keywords : [];
  const keywords = rawKeywords
    .filter((keyword): keyword is string => typeof keyword === 'string')
    .map((keyword) => keyword.trim().slice(0, 60))
    .filter((keyword) => keyword.length > 0)
    .slice(0, 16);
  if (!description && keywords.length === 0) return null;
  return {
    description: description.slice(0, 500),
    keywords,
    categoryHint:
      typeof record.category_hint === 'string' && record.category_hint.trim()
        ? record.category_hint.trim().slice(0, 120)
        : null,
    visibleText:
      typeof record.visible_text === 'string' && record.visible_text.trim()
        ? record.visible_text.trim().slice(0, 200)
        : null,
    lowLight: record.low_light === true,
  };
}

// ── Result states for the scanner UI ────────────────────────────────

export interface ScanResultLike {
  match_found: boolean;
  confidence: number;
  error?: string;
  timeout?: boolean;
  low_light?: boolean;
  needs_review?: boolean;
  product_details?: { sku: string } | undefined;
}

export type ScanUiState =
  | 'match'
  | 'review'
  | 'no-match'
  | 'low-light'
  | 'timeout'
  | 'error';

/**
 * One place decides what the scanner shows: a confident match, a
 * low-confidence match routed to verify/search first, or a clear
 * failure state. Raw server/model error text is never a state —
 * the UI renders its own friendly copy per state.
 */
export function scanUiState(result: ScanResultLike): ScanUiState {
  if (result.timeout) return 'timeout';
  if (result.error) return 'error';
  if (result.low_light && !result.match_found) return 'low-light';
  if (result.match_found && result.product_details) {
    return result.needs_review === true ||
      result.confidence < SCAN_CONFIDENCE_THRESHOLD
      ? 'review'
      : 'match';
  }
  return 'no-match';
}
