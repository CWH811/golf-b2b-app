import { describe, it, expect, vi } from 'vitest';
import {
  csvEscape,
  exportTable,
  parseArgs,
  parseContentRangeTotal,
  toCsv,
  validateTableNames,
} from '../scripts/export-data.mjs';

// Review fixes for scripts/export-data.mjs: exact-count paging,
// CSV formula injection, --tables validation.
describe('csv formula injection', () => {
  it('prefixes formula-leading strings with a single quote', () => {
    expect(csvEscape('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvEscape('+1+1')).toBe("'+1+1");
    expect(csvEscape('-2+3')).toBe("'-2+3");
    expect(csvEscape('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvEscape('  =SUM(A1)')).toBe("'  =SUM(A1)");
    expect(csvEscape('\t=SUM(A1)')).toBe("'\t=SUM(A1)");
  });

  it('leaves ordinary strings and negative numbers alone', () => {
    expect(csvEscape('Pine Valley')).toBe('Pine Valley');
    expect(csvEscape(-5)).toBe('-5');
    expect(csvEscape(0)).toBe('0');
    expect(csvEscape(null)).toBe('');
  });

  it('still quotes cells containing commas/quotes/newlines', () => {
    expect(csvEscape('a,"b"')).toBe('"a,""b"""');
    expect(toCsv([{ name: '=cmd', total: -1 }])).toBe(
      "name,total\n'=cmd,-1\n"
    );
  });
});

describe('table name validation', () => {
  it('accepts plain identifiers and dedupes', () => {
    expect(validateTableNames(['orders', 'order_items', 'orders'])).toEqual([
      'orders',
      'order_items',
    ]);
    expect(parseArgs(['--tables', 'orders,profiles']).tables).toEqual([
      'orders',
      'profiles',
    ]);
  });

  it('rejects paths, injection, and uppercase', () => {
    for (const bad of ['../etc', 'orders;drop', 'Orders', 'a/b', 'a b', '']) {
      expect(() => validateTableNames([bad])).toThrow(/Invalid table name/);
    }
    expect(() => parseArgs(['--tables', '../secret'])).toThrow(
      /Invalid table name/
    );
  });
});

describe('parseContentRangeTotal', () => {
  it('parses totals and rejects missing/star totals', () => {
    expect(parseContentRangeTotal('0-999/3093')).toBe(3093);
    expect(parseContentRangeTotal('*/0')).toBe(0);
    expect(parseContentRangeTotal('0-999/*')).toBeNull();
    expect(parseContentRangeTotal(null)).toBeNull();
  });
});

function pageResponse(
  rows: unknown[],
  total: number,
  from: number,
  status = 200
) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'content-range'
          ? rows.length
            ? `${from}-${from + rows.length - 1}/${total}`
            : `*/${total}`
          : null,
    },
    json: async () => rows,
    text: async () => '',
  };
}

describe('exportTable exact-count paging', () => {
  it('pages in PK order with count=exact until the total is reached', async () => {
    const all = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
    const fetchFn = vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
      const [from] = init.headers.Range.split('-').map(Number);
      return pageResponse(all.slice(from, from + 1000), all.length, from);
    });

    const { rows, skipped } = await exportTable(
      'https://example.supabase.co',
      'key',
      'orders',
      fetchFn as unknown as typeof fetch
    );

    expect(skipped).toBeNull();
    expect(rows).toHaveLength(2500);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toContain('order=id.asc');
    expect(init.headers.Prefer).toBe('count=exact');
  });

  it('treats 416 as end-of-table and verifies the count', async () => {
    const all = Array.from({ length: 2000 }, (_, i) => ({ sku: `S${i}` }));
    const fetchFn = vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const [from] = init.headers.Range.split('-').map(Number);
      if (from >= all.length) return pageResponse([], all.length, from, 416);
      return pageResponse(all.slice(from, from + 1000), all.length, from);
    });

    const { rows } = await exportTable(
      'https://example.supabase.co',
      'key',
      'products',
      fetchFn as unknown as typeof fetch
    );
    expect(rows).toHaveLength(2000);
    const [url] = fetchFn.mock.calls[0] as unknown as [string];
    expect(url).toContain('order=sku.asc');
  });

  it('fails on a row-count mismatch instead of truncating silently', async () => {
    const fetchFn = vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const [from] = init.headers.Range.split('-').map(Number);
      // Reports 1500 total but the second page comes back empty.
      return pageResponse(from === 0 ? Array(1000).fill({ id: 1 }) : [], 1500, from);
    });

    await expect(
      exportTable('https://example.supabase.co', 'key', 'orders', fetchFn as unknown as typeof fetch)
    ).rejects.toThrow(/incomplete|mismatch/);
  });

  it('fails if the total changes mid-export', async () => {
    let call = 0;
    const fetchFn = vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const [from] = init.headers.Range.split('-').map(Number);
      call += 1;
      return pageResponse(Array(1000).fill({ id: 1 }), call === 1 ? 2000 : 2001, from);
    });

    await expect(
      exportTable('https://example.supabase.co', 'key', 'orders', fetchFn as unknown as typeof fetch)
    ).rejects.toThrow(/changed during export/);
  });
});
