import { describe, it, expect } from 'vitest';
import {
  MAX_SCAN_CANDIDATES,
  narrowScanCandidates,
  parseScanDescription,
  scanTokens,
  scanUiState,
  scoreScanCandidate,
  type ScanDescription,
  type ScanProduct,
} from '@/lib/scan';

// Step 5: candidate narrowing keeps the model prompt small at
// distributor-catalog scale, and result states route low
// confidence to review instead of one-tap ordering.

const product = (overrides: Partial<ScanProduct>): ScanProduct => ({
  sku: 'SKU-1',
  name: 'Widget',
  base_price: 10,
  category: null,
  supplier: null,
  description: null,
  ...overrides,
});

const description = (
  overrides: Partial<ScanDescription>
): ScanDescription => ({
  description: '',
  keywords: [],
  categoryHint: null,
  visibleText: null,
  lowLight: false,
  ...overrides,
});

describe('scanTokens', () => {
  it('normalizes, drops stopwords and short noise, dedupes', () => {
    expect(scanTokens('The Red FLAGSTICK, flagstick! 36-inch')).toEqual([
      'red',
      'flagstick',
      'inch',
    ]);
    expect(scanTokens(null)).toEqual([]);
    expect(scanTokens('')).toEqual([]);
  });
});

describe('scoreScanCandidate / narrowScanCandidates', () => {
  const catalog: ScanProduct[] = [
    product({ sku: 'SG-FLAG-36', name: 'Tournament Flagstick 36in Red', category: 'Flags & Poles', supplier: 'Standard Golf' }),
    product({ sku: 'SG-CUP-01', name: 'Aluminum Putting Cup', category: 'Cups', supplier: 'Standard Golf' }),
    product({ sku: 'PA-TEE-500', name: 'Wooden Tees Bulk Pack', category: 'Tees', supplier: 'Par Aide' }),
    product({ sku: 'PA-SPRK-9', name: 'Irrigation Sprinkler Head', category: 'Irrigation', supplier: 'Par Aide' }),
  ];

  it('ranks the described part first and drops unrelated products', () => {
    const { candidates, scores } = narrowScanCandidates(
      catalog,
      description({
        description: 'A red flagstick pole',
        keywords: ['flagstick', 'pole', 'red'],
        categoryHint: 'Flags & Poles',
      })
    );
    expect(candidates.map((c) => c.sku)).toEqual(['SG-FLAG-36']);
    expect(scores.get('SG-FLAG-36')).toBeGreaterThan(0);
  });

  it('returns no candidates when nothing resembles the description', () => {
    const { candidates } = narrowScanCandidates(
      catalog,
      description({ description: 'A sandwich', keywords: ['sandwich', 'turkey'] })
    );
    expect(candidates).toEqual([]);
  });

  it('caps candidates at the limit, best scores first', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      product({
        sku: `FLAG-${i}`,
        name: `Flagstick model ${i}${i === 199 ? ' tournament red' : ''}`,
        category: 'Flags & Poles',
      })
    );
    const { candidates } = narrowScanCandidates(
      many,
      description({ keywords: ['flagstick', 'tournament', 'red'] })
    );
    expect(candidates).toHaveLength(MAX_SCAN_CANDIDATES);
    expect(candidates[0].sku).toBe('FLAG-199');
  });

  it('scores visible part numbers in the SKU strongly', () => {
    const withSku = scoreScanCandidate(
      product({ sku: 'PA-SPRK-900', name: 'Sprinkler' }),
      description({ keywords: ['sprk'] })
    );
    const without = scoreScanCandidate(
      product({ sku: 'PA-OTHER-1', name: 'Sprinkler' }),
      description({ keywords: ['sprk'] })
    );
    expect(withSku).toBeGreaterThan(without);
  });
});

describe('parseScanDescription', () => {
  it('sanitizes stage-1 model output', () => {
    const parsed = parseScanDescription({
      description: '  Red flagstick  ',
      keywords: ['flagstick', 42, ' red ', ''],
      category_hint: 'Flags & Poles',
      visible_text: 'Standard Golf',
      low_light: false,
    });
    expect(parsed).toEqual({
      description: 'Red flagstick',
      keywords: ['flagstick', 'red'],
      categoryHint: 'Flags & Poles',
      visibleText: 'Standard Golf',
      lowLight: false,
    });
  });

  it('rejects garbage and empty descriptions', () => {
    expect(parseScanDescription(null)).toBeNull();
    expect(parseScanDescription('text')).toBeNull();
    expect(parseScanDescription({})).toBeNull();
    expect(parseScanDescription({ keywords: [] })).toBeNull();
  });
});

describe('scanUiState', () => {
  it('routes confident matches to match and <85% to review', () => {
    expect(
      scanUiState({ match_found: true, confidence: 95, product_details: { sku: 'A' } })
    ).toBe('match');
    expect(
      scanUiState({ match_found: true, confidence: 70, product_details: { sku: 'A' } })
    ).toBe('review');
    expect(
      scanUiState({
        match_found: true,
        confidence: 99,
        needs_review: true,
        product_details: { sku: 'A' },
      })
    ).toBe('review');
  });

  it('gives each failure its own clear state', () => {
    expect(scanUiState({ match_found: false, confidence: 0, timeout: true })).toBe('timeout');
    expect(scanUiState({ match_found: false, confidence: 0, error: 'x' })).toBe('error');
    expect(scanUiState({ match_found: false, confidence: 0, low_light: true })).toBe('low-light');
    expect(scanUiState({ match_found: false, confidence: 0 })).toBe('no-match');
  });
});
