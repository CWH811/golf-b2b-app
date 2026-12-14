import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../../auth';
import { logAdminAction } from '../../auditLog';
import { logger } from '@/lib/logger';
import { summarizeCategories, validateCategoryRename } from '@/lib/categories';
import { fetchAllPages } from '@/lib/pagination';

// Step 5 admin category cleanup. The distributor imports brought
// 200+ raw category strings (near-duplicates across Standard Golf
// and Par Aide). GET lists every category with its product count;
// POST renames one category into another — into an existing
// category, that is a merge. Admin-gated like every admin route,
// validated server-side (lib/categories), and audit-logged with
// the from/to and the number of products moved. Nothing changes
// until an admin explicitly runs a rename.

export async function GET() {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Page through all products (PostgREST max-rows cap would
    // otherwise truncate the counts at 1000 of ~3,100 products).
    const { data, error } = await fetchAllPages((from, to) =>
      supabase
        .from('products')
        .select('category')
        .order('sku', { ascending: true })
        .range(from, to)
    );
    if (error) throw new Error(error.message);

    return NextResponse.json(summarizeCategories(data));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load categories';
    logger.error('Failed to load admin categories', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Request body is not valid JSON' }, { status: 400 });
    }

    const validation = validateCategoryRename(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { from, to } = validation;

    // One UPDATE moves every product in the source category.
    // Renaming into an existing category merges the two; the
    // source name disappears because no product carries it after.
    const { data, error } = await supabase
      .from('products')
      .update({ category: to })
      .eq('category', from)
      .select('sku');
    if (error) throw error;

    const updated = data?.length ?? 0;
    if (updated === 0) {
      return NextResponse.json(
        { error: `No products have the category "${from}". Refresh the list and try again.` },
        { status: 404 }
      );
    }

    await logAdminAction(supabase, user, 'rename_category', 'product', from, {
      from,
      to,
      updated,
    });

    return NextResponse.json({ success: true, from, to, updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to rename category';
    logger.error('Category rename failed', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
