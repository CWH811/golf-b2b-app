import { describe, it, expect, vi } from 'vitest';
import {
  CATALOG_PAGE_SIZE,
  catalogPageRange,
  catalogTotalPages,
  clampCatalogPage,
  fetchAllPages,
} from '@/lib/pagination';
import {
  CATALOG_NOT_ARCHIVED_OR_FILTER,
  MAX_CATALOG_SEARCH_TERMS,
  catalogFilterOptionsFromFallback,
  catalogSearchOrFilter,
  catalogSearchTerms,
  filterCatalogProducts,
  isCustomerVisible,
  parseCatalogFilterOptions,
  type CatalogProduct,
} from '@/lib/catalog';

// Review fix: PostgREST silently truncates at max-rows (1000
// default), so whole-table reads must page. These tests pin the
// paging contract the scan/categories/customers routes rely on.

describe('fetchAllPages', () => {
  it('returns a single short page as-is', async () => {
    const fetchPage = vi.fn(async () => ({
      data: [1, 2, 3],
      error: null,
    }));
    const result = await fetchAllPages(fetchPage, 1000);
    expect(result).toEqual({ data: [1, 2, 3], error: null });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(0, 999);
  });

  it('pages until a short page, preserving order', async () => {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => i),
      Array.from({ length: 1000 }, (_, i) => 1000 + i),
      [2000, 2001],
    ];
    const fetchPage = vi.fn(async (from: number) => ({
      data: pages[from / 1000] ?? [],
      error: null,
    }));
    const result = await fetchAllPages(fetchPage, 1000);
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(2002);
    expect(result.data[0]).toBe(0);
    expect(result.data[2001]).toBe(2001);
    expect(fetchPage.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('stops on an exact page boundary with one empty fetch', async () => {
    const fetchPage = vi.fn(async (from: number) => ({
      data: from === 0 ? [1, 2] : [],
      error: null,
    }));
    const result = await fetchAllPages(fetchPage, 2);
    expect(result).toEqual({ data: [1, 2], error: null });
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('surfaces a page error instead of returning partial data as success', async () => {
    const fetchPage = vi.fn(async (from: number) =>
      from === 0
        ? { data: [1, 2], error: null }
        : { data: null, error: { message: 'db down' } }
    );
    const result = await fetchAllPages(fetchPage, 2);
    expect(result.error?.message).toBe('db down');
    expect(result.data).toEqual([1, 2]);
  });
});

// Estimate catalog: ~3,090 visible products page server-side at
// CATALOG_PAGE_SIZE with an exact count. These tests pin the page
// math and the filter+pagination interaction (filters run across
// the full visible set; pages partition the FILTERED set).

describe('catalog pagination math', () => {
  it('uses 48 products per page', () => {
    expect(CATALOG_PAGE_SIZE).toBe(48);
  });

  it('maps 1-based pages to inclusive ranges', () => {
    expect(catalogPageRange(1)).toEqual({ from: 0, to: 47 });
    expect(catalogPageRange(2)).toEqual({ from: 48, to: 95 });
    expect(catalogPageRange(65)).toEqual({ from: 3072, to: 3119 });
    expect(catalogPageRange(3, 60)).toEqual({ from: 120, to: 179 });
  });

  it('never produces a negative or fractional range', () => {
    expect(catalogPageRange(0)).toEqual({ from: 0, to: 47 });
    expect(catalogPageRange(-5)).toEqual({ from: 0, to: 47 });
    expect(catalogPageRange(1.9)).toEqual({ from: 0, to: 47 });
    expect(catalogPageRange(Number.NaN)).toEqual({ from: 0, to: 47 });
  });

  it('counts pages for the full visible catalog and edge totals', () => {
    expect(catalogTotalPages(3090)).toBe(65);
    expect(catalogTotalPages(48)).toBe(1);
    expect(catalogTotalPages(49)).toBe(2);
    expect(catalogTotalPages(1)).toBe(1);
    expect(catalogTotalPages(0)).toBe(0);
    expect(catalogTotalPages(-1)).toBe(0);
  });

  it('clamps pages left over from a wider filter', () => {
    expect(clampCatalogPage(65, 3090)).toBe(65);
    expect(clampCatalogPage(66, 3090)).toBe(65);
    expect(clampCatalogPage(10, 100)).toBe(3);
    expect(clampCatalogPage(5, 0)).toBe(1);
    expect(clampCatalogPage(0, 3090)).toBe(1);
  });
});

describe('filter + pagination interaction', () => {
  const catalog: CatalogProduct[] = Array.from({ length: 3090 }, (_, i) => ({
    sku: `SKU-${i}`,
    name: i % 3 === 0 ? `Flagstick ${i}` : `Cup ${i}`,
    category: i % 2 === 0 ? 'Flags' : 'Cups',
    supplier: i % 5 === 0 ? 'Par Aide' : 'Standard Golf',
    sell_price: 10,
    is_visible: true,
    status: 'active',
  }));

  it('pages partition the filtered set with no gaps or repeats', () => {
    const filtered = filterCatalogProducts(catalog, { category: 'Flags' });
    expect(filtered).toHaveLength(1545);
    const pages = catalogTotalPages(filtered.length);
    expect(pages).toBe(33);
    const seen: string[] = [];
    for (let page = 1; page <= pages; page += 1) {
      const { from, to } = catalogPageRange(page);
      seen.push(...filtered.slice(from, to + 1).map((p) => p.sku));
    }
    expect(seen).toEqual(filtered.map((p) => p.sku));
    expect(new Set(seen).size).toBe(filtered.length);
  });

  it('combined category + supplier + search filters shrink the page count', () => {
    const filtered = filterCatalogProducts(catalog, {
      category: 'Flags',
      supplier: 'Par Aide',
      query: 'flagstick',
    });
    // i divisible by 2 (Flags), 5 (Par Aide), and 3 (Flagstick): i % 30 === 0.
    expect(filtered).toHaveLength(103);
    expect(catalogTotalPages(filtered.length)).toBe(3);
    const { from, to } = catalogPageRange(3);
    expect(filtered.slice(from, to + 1)).toHaveLength(7);
  });

  it('sanitizes search terms for PostgREST or-filters', () => {
    expect(catalogSearchTerms('  ball washer  ')).toEqual(['ball', 'washer']);
    expect(catalogSearchTerms('cup, (white) 100%_x')).toEqual([
      'cup',
      'white',
      '100',
      'x',
    ]);
    expect(catalogSearchTerms('')).toEqual([]);
    expect(catalogSearchOrFilter('flag')).toBe(
      'name.ilike.%flag%,sku.ilike.%flag%,description.ilike.%flag%,category.ilike.%flag%,supplier.ilike.%flag%'
    );
  });

  it('includes null-status (legacy-active) rows in the catalog query shape', () => {
    // A plain .neq('status', 'archived') excludes NULL rows in SQL;
    // the or-filter must admit them, matching isCustomerVisible and
    // the RLS/RPC coalesce(status, 'active') semantics. The catalog
    // list+count query and the filter-chip fallback both use this
    // exact filter, so count, rows, and chips stay in sync.
    expect(CATALOG_NOT_ARCHIVED_OR_FILTER).toBe(
      'status.is.null,status.neq.archived'
    );
    const base = { sku: 'SKU-1', name: 'Cup', sell_price: 10, is_visible: true };
    expect(isCustomerVisible({ ...base, status: null })).toBe(true);
    expect(isCustomerVisible({ ...base, status: 'active' })).toBe(true);
    expect(isCustomerVisible({ ...base, status: 'archived' })).toBe(false);
  });

  it('strips * and " from search terms and caps the term count', () => {
    expect(catalogSearchTerms('flag* "white" cup*')).toEqual([
      'flag',
      'white',
      'cup',
    ]);
    expect(catalogSearchTerms('"flagstick"')).toEqual(['flagstick']);
    expect(catalogSearchTerms('*')).toEqual([]);
    expect(MAX_CATALOG_SEARCH_TERMS).toBe(8);
    const many = Array.from({ length: 12 }, (_, i) => `term${i}`).join(' ');
    expect(catalogSearchTerms(many)).toEqual([
      'term0',
      'term1',
      'term2',
      'term3',
      'term4',
      'term5',
      'term6',
      'term7',
    ]);
  });

  it('refuses to build filter chips from a failed fallback fetch', () => {
    // fetchAllPages returns partial rows alongside the error; chips
    // from those would be silently incomplete, so the helper must
    // signal failure (caller degrades to no chips + console error).
    expect(
      catalogFilterOptionsFromFallback({
        data: [{ category: 'Flags', supplier: 'Standard Golf' }],
        error: { message: 'db down' },
      })
    ).toBeNull();
    expect(
      catalogFilterOptionsFromFallback({
        data: [
          { category: 'Flags', supplier: 'Standard Golf' },
          { category: 'Cups', supplier: 'Par Aide' },
          { category: 'Flags', supplier: 'Standard Golf' },
          { category: null, supplier: null },
        ],
        error: null,
      })
    ).toEqual({
      categories: ['Cups', 'Flags'],
      suppliers: ['Par Aide', 'Standard Golf'],
    });
  });

  it('parses distinct filter options and rejects malformed payloads', () => {
    expect(
      parseCatalogFilterOptions({
        categories: ['Flags', ' Cups ', 'Flags', ''],
        suppliers: ['Standard Golf', 'Par Aide'],
      })
    ).toEqual({
      categories: ['Cups', 'Flags'],
      suppliers: ['Par Aide', 'Standard Golf'],
    });
    expect(parseCatalogFilterOptions({ categories: [], suppliers: [] })).toEqual({
      categories: [],
      suppliers: [],
    });
    expect(parseCatalogFilterOptions(null)).toBeNull();
    expect(parseCatalogFilterOptions({ categories: 'Flags' })).toBeNull();
    expect(
      parseCatalogFilterOptions({ categories: [42], suppliers: [] })
    ).toBeNull();
  });
});
