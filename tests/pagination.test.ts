import { describe, it, expect, vi } from 'vitest';
import { fetchAllPages } from '@/lib/pagination';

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
