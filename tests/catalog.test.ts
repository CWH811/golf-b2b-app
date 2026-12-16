import { describe, it, expect } from 'vitest';
import {
  catalogCategories,
  catalogSearchOrFilters,
  catalogSearchTerms,
  catalogRowsFromJson,
  customerPrice,
  filterCatalogProducts,
  isCustomerVisible,
  parseCatalogCsv,
  priceOrderItems,
  validateCatalogRows,
  type CatalogProduct,
} from '@/lib/catalog';

const visibleProduct: CatalogProduct = {
  sku: '203-01',
  name: 'Deluxe Ball Washer',
  supplier: 'Par Aide',
  category: 'Ball Washers',
  list_price: 349,
  sell_price: 399,
  is_visible: true,
  status: 'active',
};

describe('customer visibility', () => {
  it('shows only visible products with a sell price', () => {
    expect(isCustomerVisible(visibleProduct)).toBe(true);
    expect(customerPrice(visibleProduct)).toBe(399);
  });

  it('hides imported products with only a list price', () => {
    const imported = { ...visibleProduct, sell_price: null, is_visible: false };
    expect(isCustomerVisible(imported)).toBe(false);
    expect(customerPrice(imported)).toBeNull();
  });

  it('hides visible-flagged products without a sell price', () => {
    expect(isCustomerVisible({ ...visibleProduct, sell_price: null })).toBe(false);
    expect(isCustomerVisible({ ...visibleProduct, sell_price: 0 })).toBe(false);
  });

  it('hides archived and unflagged products', () => {
    expect(isCustomerVisible({ ...visibleProduct, status: 'archived' })).toBe(false);
    expect(isCustomerVisible({ ...visibleProduct, is_visible: false })).toBe(false);
    expect(isCustomerVisible({ ...visibleProduct, is_visible: undefined })).toBe(false);
  });

  it('never falls back to list or base price for customers', () => {
    const noSell = { ...visibleProduct, sell_price: null, base_price: 349 };
    expect(customerPrice(noSell)).toBeNull();
  });
});

describe('catalog filtering', () => {
  const products: CatalogProduct[] = [
    visibleProduct,
    {
      sku: 'SG-100',
      name: 'Regulation Flagstick',
      supplier: 'Standard Golf',
      category: 'Flags',
      sell_price: 59,
      is_visible: true,
      status: 'active',
    },
  ];

  it('searches name, SKU, supplier, and category', () => {
    expect(filterCatalogProducts(products, { query: 'ball washer' })).toHaveLength(1);
    expect(filterCatalogProducts(products, { query: '203-01' })).toHaveLength(1);
    expect(filterCatalogProducts(products, { query: 'standard' })).toHaveLength(1);
    expect(filterCatalogProducts(products, { query: 'nonexistent' })).toHaveLength(0);
  });

  it('filters by category and supplier', () => {
    expect(filterCatalogProducts(products, { category: 'Flags' })).toHaveLength(1);
    expect(filterCatalogProducts(products, { supplier: 'Par Aide' })).toHaveLength(1);
    expect(
      filterCatalogProducts(products, { category: 'Flags', supplier: 'Par Aide' })
    ).toHaveLength(0);
  });

  it('lists sorted categories', () => {
    expect(catalogCategories(products)).toEqual(['Ball Washers', 'Flags']);
  });
});

describe('import validation', () => {
  it('loads distributor list-price rows hidden with no sell price', () => {
    const result = validateCatalogRows([
      { sku: '203-01', name: 'Deluxe Ball Washer', supplier: 'Par Aide', list_price: 349 },
    ]);
    expect(result.errors).toHaveLength(0);
    expect(result.valid[0]).toMatchObject({
      sku: '203-01',
      list_price: 349,
      sell_price: null,
      // Visibility unspecified: reimport preserves existing state.
      is_visible: null,
    });
    expect(result.warnings.some((w) => w.message.includes('loads hidden'))).toBe(true);
  });

  it('rejects rows missing SKU or name and duplicate SKUs', () => {
    const result = validateCatalogRows([
      { name: 'No SKU' },
      { sku: 'A-1' },
      { sku: 'A-1', name: 'First' },
      { sku: 'a-1', name: 'Duplicate, different case' },
    ]);
    expect(result.valid).toHaveLength(1);
    expect(result.errors).toHaveLength(3);
  });

  it('rejects invalid or negative prices', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Bad list', list_price: 'abc' },
      { sku: 'A-2', name: 'Negative sell', sell_price: -5 },
    ]);
    expect(result.valid).toHaveLength(0);
    expect(result.errors).toHaveLength(2);
  });

  it('forces hidden when visibility is requested without a sell price', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Sneaky', list_price: 10, is_visible: true },
    ]);
    expect(result.valid[0].is_visible).toBe(false);
    expect(result.warnings.some((w) => w.message.includes('forced hidden'))).toBe(true);
  });

  it('allows visible only with an explicit sell price', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Priced', sell_price: 25, is_visible: true },
      { sku: 'A-2', name: 'Priced but unflagged', sell_price: 25 },
    ]);
    expect(result.valid[0].is_visible).toBe(true);
    expect(result.valid[1].is_visible).toBeNull();
  });

  it('rejects unknown suppliers and canonicalizes case', () => {
    const rejected = validateCatalogRows([
      { sku: 'A-1', name: 'Other', supplier: 'Red Hawk', list_price: 10 },
    ]);
    expect(rejected.valid).toHaveLength(0);
    expect(rejected.errors.some((e) => e.message.includes('Unknown supplier'))).toBe(true);
    const ok = validateCatalogRows([
      { sku: 'A-2', name: 'Mine', supplier: 'par aide', list_price: 10 },
    ]);
    expect(ok.valid[0].supplier).toBe('Par Aide');
  });

  it('treats a generic price column as list price, never sell price', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Distributor row', supplier: 'Standard Golf', price: 49.99 },
    ]);
    expect(result.valid[0]).toMatchObject({ list_price: 49.99, sell_price: null, is_visible: null });
  });

  it('rejects boolean and absurd prices', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Bool', sell_price: true },
      { sku: 'A-2', name: 'Huge', list_price: 100000000 },
    ]);
    expect(result.valid).toHaveLength(0);
    expect(result.errors).toHaveLength(2);
  });

  it('parses currency-formatted prices and legacy price columns', () => {
    const result = validateCatalogRows([
      { sku: 'A-1', name: 'Legacy', base_price: '$1,299.00' },
    ]);
    expect(result.valid[0].sell_price).toBe(1299);
  });
});

describe('import parsing', () => {
  it('parses CSV with quoted newlines and human headers', () => {
    const rows = parseCatalogCsv(
      'Part Number,Product Name,Supplier,List Price,Description\n203-01,Deluxe Ball Washer,Par Aide,349.00,"Line one\nLine two, with comma"\n'
    );
    expect(rows).toHaveLength(1);
    const result = validateCatalogRows(rows);
    expect(result.valid[0]).toMatchObject({ sku: '203-01', list_price: 349, sell_price: null });
    expect(result.valid[0].description).toContain('Line two, with comma');
  });

  it('parses CSV with quoted fields', () => {
    const rows = parseCatalogCsv(
      'sku,name,supplier,list_price\n203-01,"Ball Washer, Deluxe",Par Aide,349.00\n'
    );
    expect(rows).toHaveLength(1);
    const result = validateCatalogRows(rows);
    expect(result.valid[0]).toMatchObject({ sku: '203-01', list_price: 349, sell_price: null });
  });

  it('extracts rows from JSON array and wrapper shapes', () => {
    expect(catalogRowsFromJson([{ sku: 'A' }])).toHaveLength(1);
    expect(catalogRowsFromJson({ items: [{ sku: 'A' }] })).toHaveLength(1);
    expect(catalogRowsFromJson({ catalog: [{ sku: 'A' }] })).toHaveLength(1);
    expect(catalogRowsFromJson({ nope: true })).toHaveLength(0);
  });
});

describe('server-side order pricing', () => {
  it('reprices from sell_price and rejects hidden items', () => {
    const { items, unavailableSkus } = priceOrderItems(
      [
        { sku: '203-01', quantity: 2 },
        { sku: 'HIDDEN', quantity: 1 },
        { sku: '203-01', quantity: 0 },
      ],
      [visibleProduct, { ...visibleProduct, sku: 'HIDDEN', is_visible: false }]
    );
    expect(items).toEqual([{ sku: '203-01', quantity: 2, price_at_purchase: 399 }]);
    expect(unavailableSkus).toEqual(['HIDDEN', '203-01']);
  });
});

describe('two-term catalog search (AND semantics)', () => {
  const products: CatalogProduct[] = [
    {
      sku: '203-01',
      name: 'Deluxe Ball Washer',
      supplier: 'Par Aide',
      category: 'Ball Washers',
      sell_price: 349,
      is_visible: true,
      status: 'active',
    },
    {
      sku: 'SG-100',
      name: 'Regulation Flagstick',
      supplier: 'Standard Golf',
      category: 'Flags',
      description: 'Ball marker included',
      sell_price: 59,
      is_visible: true,
      status: 'active',
    },
  ];

  it('requires both terms to match (client-side mirror)', () => {
    // "ball" alone matches both; adding "washer" narrows to one.
    expect(filterCatalogProducts(products, { query: 'ball' })).toHaveLength(2);
    expect(
      filterCatalogProducts(products, { query: 'ball washer' })
    ).toHaveLength(1);
    // Terms may match in different fields.
    expect(
      filterCatalogProducts(products, { query: 'par washer' })
    ).toHaveLength(1);
    // One unmatched term excludes everything (AND, never OR).
    expect(
      filterCatalogProducts(products, { query: 'ball nonexistent' })
    ).toHaveLength(0);
  });

  it('builds one .or() filter per term for PostgREST ANDing', () => {
    const filters = catalogSearchOrFilters('ball washer');
    expect(filters).toHaveLength(2);
    expect(filters[0]).toContain('name.ilike.%ball%');
    expect(filters[0]).toContain('sku.ilike.%ball%');
    expect(filters[1]).toContain('name.ilike.%washer%');
    expect(filters[1]).not.toContain('ball');
    expect(catalogSearchOrFilters('')).toEqual([]);
  });

  it('dedupes repeated terms case-insensitively', () => {
    expect(catalogSearchTerms('Ball ball BALL washer')).toEqual([
      'Ball',
      'washer',
    ]);
    expect(catalogSearchOrFilters('cup cup')).toHaveLength(1);
  });
});
