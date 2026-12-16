// Step 2 catalog logic: shared by the customer catalog UI, the admin
// import preview, and the admin catalog API route (server-side
// re-validation — client validation is never trusted).
//
// Pricing model (Colin, final): NO markups and NO reseller cost
// prices in GCore. Distributors (Standard Golf and Par Aide) supply
// price lists; the customer-facing `sell_price` is set equal to the
// distributor LIST price and shown as an ESTIMATE (see lib/pricing).
// The final price is confirmed before fulfillment. The distributor
// `list_price` itself lives in the admin-only side table. Imported
// products load HIDDEN (`is_visible = false`, no sell price) and
// only become customer-visible once a sell price (= list price) is
// set and they are flipped visible. `base_price` is the legacy
// column kept as a mirror of `sell_price` by a database trigger
// (see the Step 2 migration) so older code paths (scanner, cart)
// keep working.

export const KNOWN_SUPPLIERS = ['Standard Golf', 'Par Aide'] as const;

export interface CatalogProduct {
  sku: string;
  name: string;
  description?: string | null;
  category?: string | null;
  supplier?: string | null;
  /** Legacy mirror of sell_price; do not use for display decisions. */
  base_price?: number | null;
  /** Distributor list price (admin-only side table). */
  list_price?: number | null;
  /** Customer-facing ESTIMATE (= list price). Null until priced. */
  sell_price?: number | null;
  image_url?: string | null;
  status?: string | null;
  quantity_on_hand?: number | null;
  is_visible?: boolean | null;
}

/**
 * A product is customer-visible only when an admin has explicitly
 * made it visible AND it has a real sell price AND it is not
 * archived. This mirrors the RLS policy in the Step 2 migration;
 * the database enforces it, this helper keeps the UI honest.
 */
export function isCustomerVisible(product: CatalogProduct): boolean {
  return (
    product.is_visible === true &&
    typeof product.sell_price === 'number' &&
    product.sell_price > 0 &&
    product.status !== 'archived'
  );
}

/**
 * PostgREST .or() filter for "not archived" that also keeps
 * NULL-status rows. Null status is legacy-active everywhere else
 * (RLS, create_order RPC, scanner, isCustomerVisible above all
 * coalesce/treat it as active), but a plain .neq('status',
 * 'archived') drops those rows because NULL comparisons are never
 * true. Customer-facing product queries must use this instead so
 * list, count, and filter chips describe the same set as the
 * detail page and ordering. Separate .or() calls are ANDed by
 * PostgREST, so this composes with the per-term search filters.
 */
export const CATALOG_NOT_ARCHIVED_OR_FILTER =
  'status.is.null,status.neq.archived';

/** Customer-facing estimated price, or null when not sellable. */
export function customerPrice(product: CatalogProduct): number | null {
  return isCustomerVisible(product) ? (product.sell_price as number) : null;
}

export interface CatalogFilter {
  query?: string;
  category?: string | null;
  supplier?: string | null;
}

export function filterCatalogProducts<T extends CatalogProduct>(
  products: T[],
  filter: CatalogFilter
): T[] {
  const query = (filter.query ?? '').trim().toLowerCase();
  return products.filter((product) => {
    if (filter.category && product.category !== filter.category) return false;
    if (filter.supplier && product.supplier !== filter.supplier) return false;
    if (!query) return true;
    const haystack = [product.sku, product.name, product.description ?? '', product.category ?? '', product.supplier ?? '']
      .join(' ')
      .toLowerCase();
    return query.split(/\s+/).every((term) => haystack.includes(term));
  });
}

export function catalogCategories(
  products: readonly { category?: string | null }[]
): string[] {
  const categories = new Set<string>();
  for (const product of products) {
    if (product.category?.trim()) categories.add(product.category.trim());
  }
  return [...categories].sort((a, b) => a.localeCompare(b));
}

export function catalogSuppliers(
  products: readonly { supplier?: string | null }[]
): string[] {
  const suppliers = new Set<string>();
  for (const product of products) {
    if (product.supplier?.trim()) suppliers.add(product.supplier.trim());
  }
  return [...suppliers].sort((a, b) => a.localeCompare(b));
}

export interface CatalogFilterOptions {
  categories: string[];
  suppliers: string[];
}

/**
 * Parse the catalog_filter_options RPC payload ({categories,
 * suppliers} distinct values for the visible catalog). Returns null
 * for anything malformed so the caller can fall back to the chunked
 * column-only fetch instead of rendering empty filter chips.
 */
export function parseCatalogFilterOptions(
  payload: unknown
): CatalogFilterOptions | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const clean = (value: unknown): string[] | null => {
    if (!Array.isArray(value)) return null;
    const values = new Set<string>();
    for (const entry of value) {
      if (typeof entry !== 'string') return null;
      if (entry.trim()) values.add(entry.trim());
    }
    return [...values].sort((a, b) => a.localeCompare(b));
  };
  const categories = clean(record.categories);
  const suppliers = clean(record.suppliers);
  if (categories === null || suppliers === null) return null;
  return { categories, suppliers };
}

/**
 * Build filter-chip options from the chunked fallback fetch used
 * when the catalog_filter_options RPC is unavailable. Returns null
 * on error — fetchAllPages returns the rows gathered before the
 * failure, and building chips from that partial set would silently
 * offer an incomplete filter list. The caller degrades to no chips
 * (search and pagination still work) and logs the error instead.
 */
export function catalogFilterOptionsFromFallback(result: {
  data: readonly { category?: string | null; supplier?: string | null }[];
  error: { message: string } | null;
}): CatalogFilterOptions | null {
  if (result.error) return null;
  return {
    categories: catalogCategories(result.data),
    suppliers: catalogSuppliers(result.data),
  };
}

/** Cap on search terms, bounding the .or() params one query sends. */
export const MAX_CATALOG_SEARCH_TERMS = 8;

/**
 * Split a catalog search into server-safe terms. PostgREST `or`
 * filter syntax reserves , ( ) and " (value quoting) and ilike
 * reserves % _ \ plus * (PostgREST's wildcard alias for %), so
 * those characters can never reach the query — they become term
 * breaks. At most MAX_CATALOG_SEARCH_TERMS terms are kept. Each
 * term is ANDed server-side (one .or() per term), which keeps
 * multi-term search correct under server-side pagination: the exact
 * count and the page rows come from the same filtered set, with no
 * client-side narrowing that would desync page math.
 */
export function catalogSearchTerms(query: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const term of query
    .replace(/[%_,()\\*"]/g, ' ')
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)) {
    // ilike is case-insensitive, so a repeated term (any case)
    // would only send a redundant .or() filter.
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= MAX_CATALOG_SEARCH_TERMS) break;
  }
  return terms;
}

/** One .or() filter per search term (AND semantics, see below). */
export function catalogSearchOrFilters(query: string): string[] {
  // One filter per term; PostgREST ANDs separate .or() calls, so
  // a two-term search ("ball washer") requires BOTH terms to
  // match somewhere (name/SKU/description/category/supplier) —
  // never either/or. Callers must apply every filter returned.
  return catalogSearchTerms(query).map(catalogSearchOrFilter);
}

/** PostgREST .or() filter matching one search term in any field. */
export function catalogSearchOrFilter(term: string): string {
  const pattern = `%${term}%`;
  return [
    `name.ilike.${pattern}`,
    `sku.ilike.${pattern}`,
    `description.ilike.${pattern}`,
    `category.ilike.${pattern}`,
    `supplier.ilike.${pattern}`,
  ].join(',');
}

// ── Import parsing + validation ─────────────────────────────────────

export interface CatalogImportRow {
  sku: string;
  name: string;
  supplier: string | null;
  category: string | null;
  description: string | null;
  list_price: number | null;
  sell_price: number | null;
  image_url: string | null;
  /**
   * Null when the source row doesn't mention visibility — reimport
   * then preserves the existing product's visibility instead of
   * hiding published products. Explicit true is forced false
   * unless sell_price > 0.
   */
  is_visible: boolean | null;
}

export interface CatalogRowIssue {
  /** 1-based row number in the submitted file (header excluded). */
  row: number;
  sku: string | null;
  message: string;
}

export interface CatalogValidationResult {
  valid: CatalogImportRow[];
  errors: CatalogRowIssue[];
  warnings: CatalogRowIssue[];
}

type RawRow = Record<string, unknown>;

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
}

const MAX_PRICE = 999999.99;
export const MAX_IMPORT_ROWS = 20000;

function parsePrice(value: unknown): { price: number | null; invalid: boolean } {
  if (value === null || value === undefined || value === '') {
    return { price: null, invalid: false };
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    return { price: null, invalid: true };
  }
  const cleaned = typeof value === 'string' ? value.replace(/[$,]/g, '').trim() : value;
  if (cleaned === '') return { price: null, invalid: false };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > MAX_PRICE) {
    return { price: null, invalid: true };
  }
  return { price: Math.round(num * 100) / 100, invalid: false };
}

function canonicalSupplier(value: string): string | null {
  const match = (KNOWN_SUPPLIERS as readonly string[]).find(
    (known) => known.toLowerCase() === value.toLowerCase()
  );
  return match ?? null;
}

function parseBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return ['true', 'yes', '1'].includes(value.trim().toLowerCase());
  return value === 1;
}

/**
 * Validate raw import rows (from CSV or JSON). Rows with errors are
 * excluded from `valid`; warnings keep the row but flag it for the
 * admin. Nothing here fabricates data: missing prices stay null and
 * the product loads hidden.
 */
export function validateCatalogRows(rawRows: unknown[]): CatalogValidationResult {
  if (rawRows.length > MAX_IMPORT_ROWS) {
    return {
      valid: [],
      errors: [{ row: 0, sku: null, message: `Too many rows (${rawRows.length}); limit is ${MAX_IMPORT_ROWS} per import` }],
      warnings: [],
    };
  }
  const valid: CatalogImportRow[] = [];
  const errors: CatalogRowIssue[] = [];
  const warnings: CatalogRowIssue[] = [];
  const seenSkus = new Map<string, number>();

  rawRows.forEach((raw, index) => {
    const rowNumber = index + 1;
    if (!raw || typeof raw !== 'object') {
      errors.push({ row: rowNumber, sku: null, message: 'Row is not an object' });
      return;
    }
    const item = raw as RawRow;
    const sku = asTrimmedString(item.sku ?? item.id ?? item.part_number);
    const name = asTrimmedString(item.name ?? item.product_name);

    if (!sku) {
      errors.push({ row: rowNumber, sku: null, message: 'Missing SKU' });
      return;
    }
    if (sku.length > 64 || name.length > 500) {
      errors.push({ row: rowNumber, sku, message: 'SKU or name too long' });
      return;
    }
    if (!name) {
      errors.push({ row: rowNumber, sku, message: 'Missing product name' });
      return;
    }
    const firstSeen = seenSkus.get(sku.toLowerCase());
    if (firstSeen !== undefined) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Duplicate SKU in file (first seen on row ${firstSeen})`,
      });
      return;
    }
    seenSkus.set(sku.toLowerCase(), rowNumber);

    // A generic `price` column is ambiguous — distributor files use
    // it for list price — so it is treated as list price, never as
    // sell price. Only explicit sell_price / legacy base_price set
    // the sell price.
    const genericPrice = parsePrice(item.price);
    if (genericPrice.invalid) {
      errors.push({ row: rowNumber, sku, message: 'Invalid price' });
      return;
    }
    const list = parsePrice(item.list_price);
    if (list.invalid) {
      errors.push({ row: rowNumber, sku, message: 'Invalid list_price' });
      return;
    }
    const listPrice = list.price ?? genericPrice.price;
    if (list.price === null && genericPrice.price !== null) {
      warnings.push({
        row: rowNumber,
        sku,
        message: 'Generic "price" column treated as list price (not sell price)',
      });
    }
    const sell = parsePrice(item.sell_price ?? item.base_price);
    if (sell.invalid) {
      errors.push({ row: rowNumber, sku, message: 'Invalid sell_price' });
      return;
    }

    const supplierRaw = asTrimmedString(item.supplier);
    const supplier = supplierRaw ? canonicalSupplier(supplierRaw) : null;
    if (supplierRaw && !supplier) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Unknown supplier "${supplierRaw}" (distributors are Standard Golf and Par Aide only)`,
      });
      return;
    }
    if (listPrice === null && sell.price === null) {
      warnings.push({ row: rowNumber, sku, message: 'No list or sell price; loads hidden' });
    } else if (sell.price === null || sell.price === 0) {
      warnings.push({ row: rowNumber, sku, message: 'No sell price yet; loads hidden until the estimate (list) price is set' });
    }

    const visibilitySpecified = item.is_visible !== undefined && item.is_visible !== null && item.is_visible !== '';
    const requestedVisible = visibilitySpecified && parseBoolean(item.is_visible);
    let isVisible: boolean | null = visibilitySpecified ? requestedVisible : null;
    if (requestedVisible && !(sell.price !== null && sell.price > 0)) {
      isVisible = false;
      warnings.push({
        row: rowNumber,
        sku,
        message: 'is_visible requested without a sell price; forced hidden',
      });
    }

    let imageUrl = asTrimmedString(item.image_url) || null;
    if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
      warnings.push({ row: rowNumber, sku, message: 'image_url is not http(s); dropped' });
      imageUrl = null;
    }

    valid.push({
      sku,
      name,
      supplier,
      category: asTrimmedString(item.category) || null,
      description: asTrimmedString(item.description) || null,
      list_price: listPrice,
      sell_price: sell.price !== null && sell.price > 0 ? sell.price : null,
      image_url: imageUrl,
      is_visible: isVisible,
    });
  });

  return { valid, errors, warnings };
}

const HEADER_ALIASES: Record<string, string> = {
  sku: 'sku', id: 'sku', part_number: 'sku', partnumber: 'sku', part_no: 'sku',
  item: 'sku', item_number: 'sku', item_no: 'sku', product_id: 'sku',
  name: 'name', product_name: 'name', product: 'name', title: 'name',
  supplier: 'supplier', manufacturer: 'supplier', brand: 'supplier', vendor: 'supplier',
  category: 'category', department: 'category', section: 'category',
  description: 'description', details: 'description',
  list_price: 'list_price', listprice: 'list_price', retail: 'list_price',
  retail_price: 'list_price', msrp: 'list_price',
  sell_price: 'sell_price', sellprice: 'sell_price', your_price: 'sell_price',
  base_price: 'base_price', price: 'price',
  image_url: 'image_url', image: 'image_url', photo: 'image_url',
  is_visible: 'is_visible', visible: 'is_visible',
};

function normalizeHeader(header: string): string {
  const key = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return HEADER_ALIASES[key] ?? key;
}

/** Parse CSV text (quoted fields may contain commas and newlines). */
export function parseCatalogCsv(text: string): RawRow[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += char;
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field.trim()); field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim()); field = '';
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map(normalizeHeader);
  return rows.slice(1).map((values) =>
    Object.fromEntries(headers.map((header, i) => [header, values[i] ?? '']))
  );
}

/** Extract raw rows from a parsed JSON payload (array, or {items}/{catalog}). */
export function catalogRowsFromJson(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.items)) return record.items;
    if (Array.isArray(record.catalog)) return record.catalog;
    if (Array.isArray(record.products)) return record.products;
  }
  return [];
}

// ── Server-side order pricing ───────────────────────────────────────
// The browser cart price is never trusted. Orders are repriced from
// the database sell_price, and hidden/unpriced/archived products
// cannot be ordered even if a customer knows the SKU.

export interface RequestedOrderItem {
  sku: string;
  quantity: number;
}

export interface PricedOrderItem {
  sku: string;
  quantity: number;
  price_at_purchase: number;
}

export function priceOrderItems(
  requested: RequestedOrderItem[],
  products: CatalogProduct[]
): { items: PricedOrderItem[]; unavailableSkus: string[] } {
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const items: PricedOrderItem[] = [];
  const unavailableSkus: string[] = [];
  for (const item of requested) {
    const product = bySku.get(item.sku);
    const price = product ? customerPrice(product) : null;
    const quantity = Math.floor(Number(item.quantity));
    if (price === null || !Number.isFinite(quantity) || quantity < 1 || quantity > 999) {
      unavailableSkus.push(item.sku);
      continue;
    }
    items.push({ sku: item.sku, quantity, price_at_purchase: price });
  }
  return { items, unavailableSkus };
}
