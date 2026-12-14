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
