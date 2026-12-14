// PostgREST caps every response at the project's max-rows setting
// (1000 by default on Supabase), silently truncating larger result
// sets even when .range(0, 9999) asks for more. Anything that must
// see the whole table (scan catalog, category counts, customer
// list) pages through in max-rows-sized chunks with a stable
// ORDER BY supplied by the caller's query factory.

export const SUPABASE_PAGE_SIZE = 1000;

/** Hard stop so a runaway table cannot loop forever (100k rows). */
export const MAX_PAGES = 100;

export interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = SUPABASE_PAGE_SIZE
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * pageSize;
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) {
      return { data: rows, error };
    }
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) {
      return { data: rows, error: null };
    }
  }
  return {
    data: rows,
    error: {
      message: `Result set exceeds ${MAX_PAGES * pageSize} rows; refusing to return a truncated list.`,
    },
  };
}

// ── Customer catalog pagination ─────────────────────────────────────
// The visible catalog is ~3,090 products, so the catalog page must
// never fetch it in one response (PostgREST truncates at max-rows).
// It pages server-side with an exact total count; search/category/
// supplier filters are applied in the same query, so they always run
// across the full visible set, not just the loaded page.

export const CATALOG_PAGE_SIZE = 48;

/** 1-based page -> inclusive PostgREST .range(from, to) bounds. */
export function catalogPageRange(
  page: number,
  pageSize: number = CATALOG_PAGE_SIZE
): { from: number; to: number } {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const safeSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.floor(pageSize))
    : CATALOG_PAGE_SIZE;
  const from = (safePage - 1) * safeSize;
  return { from, to: from + safeSize - 1 };
}

/** Number of pages for a total; 0 when there is nothing to show. */
export function catalogTotalPages(
  total: number,
  pageSize: number = CATALOG_PAGE_SIZE
): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const safeSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.floor(pageSize))
    : CATALOG_PAGE_SIZE;
  return Math.ceil(total / safeSize);
}

/**
 * Clamp a requested page into [1, totalPages]. With no results the
 * only sensible page is 1 (the empty state), never page 0 or a
 * page past the end left over from a previous, wider filter.
 */
export function clampCatalogPage(
  page: number,
  total: number,
  pageSize: number = CATALOG_PAGE_SIZE
): number {
  const pages = catalogTotalPages(total, pageSize);
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  return pages === 0 ? 1 : Math.min(safePage, pages);
}
