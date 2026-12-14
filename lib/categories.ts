// Step 5 admin category cleanup logic.
//
// The distributor imports carry raw category strings (118 Standard
// Golf + 86 Par Aide variants, near-duplicates included). This
// tooling lets Colin list categories with product counts and
// rename one category into another — renaming into an existing
// category is the merge. Pure validation/summarizing lives here so
// it is unit-testable; the admin API route re-validates server-side
// and audit-logs every rename. No data changes happen until Colin
// runs a rename himself.

export interface CategoryCount {
  category: string;
  count: number;
}

export interface CategorySummary {
  categories: CategoryCount[];
  /** Products with no category at all (null/blank). */
  uncategorized: number;
  total: number;
}

export function summarizeCategories(
  rows: { category?: string | null }[]
): CategorySummary {
  const counts = new Map<string, number>();
  let uncategorized = 0;
  for (const row of rows) {
    // Keep the stored string exact (including stray whitespace):
    // the rename UPDATE matches on equality, so counting a trimmed
    // variant would promise a merge that moves only some products.
    // " Cups " and "Cups" are listed separately so each can be
    // renamed/merged explicitly.
    const category = row.category;
    if (!category || !category.trim()) {
      uncategorized += 1;
      continue;
    }
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const categories = [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  return { categories, uncategorized, total: rows.length };
}

export const MAX_CATEGORY_LENGTH = 120;

export type CategoryRenameValidation =
  | { ok: true; from: string; to: string }
  | { ok: false; error: string };

/**
 * Validate a rename/merge request. `from` must name an existing
 * category exactly as stored (the route 404s when nothing
 * matches); `to` is the new name — an existing category merges,
 * a new name renames. A case-only change ("flags" → "Flags") is
 * allowed because the strings differ.
 */
export function validateCategoryRename(input: unknown): CategoryRenameValidation {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Request body must be an object with "from" and "to".' };
  }
  const record = input as Record<string, unknown>;
  // `from` is matched exactly as stored (whitespace variants are
  // distinct categories until merged); only `to` is trimmed.
  const from = typeof record.from === 'string' ? record.from : '';
  const to = typeof record.to === 'string' ? record.to.trim() : '';

  if (!from.trim()) return { ok: false, error: 'Choose a category to rename.' };
  if (!to) return { ok: false, error: 'Enter the new category name.' };
  if (from.length > MAX_CATEGORY_LENGTH || to.length > MAX_CATEGORY_LENGTH) {
    return {
      ok: false,
      error: `Category names are limited to ${MAX_CATEGORY_LENGTH} characters.`,
    };
  }
  if (/[\u0000-\u001f\u007f]/.test(from) || /[\u0000-\u001f\u007f]/.test(to)) {
    return { ok: false, error: 'Category names cannot contain control characters.' };
  }
  if (from === to) {
    return { ok: false, error: 'The new name is the same as the current category.' };
  }
  return { ok: true, from, to };
}
