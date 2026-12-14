import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../../auth';
import { logAdminAction } from '../../auditLog';
import { logger } from '@/lib/logger';
import type { CatalogStatus } from '@/src/lib/types/admin';

const VALID_CATALOG_STATUSES: CatalogStatus[] = ['active', 'archived'];

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ sku: string }> }
) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { sku } = await params;
    const body = (await request.json()) as {
      name?: string;
      base_price?: number;
      list_price?: number | null;
      sell_price?: number | null;
      supplier?: string | null;
      category?: string | null;
      is_visible?: boolean;
      quantity_on_hand?: number;
      status?: CatalogStatus;
    };

    const updates: Record<string, string | number | boolean | null> = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) {
        return NextResponse.json({ error: 'Name cannot be blank' }, { status: 400 });
      }
      updates.name = name;
    }
    // base_price is a trigger-maintained mirror of sell_price;
    // a legacy base_price-only patch is treated as a sell price.
    if (body.base_price !== undefined && body.sell_price === undefined) {
      body.sell_price = body.base_price;
    }
    // Step 2 pricing/visibility. The database trigger forces
    // is_visible back to false without a sell price and mirrors
    // sell_price into base_price; validate here for a clean 400.
    // list_price lives in the admin-only product_list_prices table.
    let listPriceUpdate: number | null | undefined;
    for (const field of ['list_price', 'sell_price'] as const) {
      if (body[field] !== undefined) {
        if (body[field] === null) {
          if (field === 'list_price') listPriceUpdate = null;
          else updates[field] = null;
        } else if (typeof body[field] !== 'number' && typeof body[field] !== 'string') {
          return NextResponse.json(
            { error: `Invalid ${field}: must be a non-negative number or null` },
            { status: 400 }
          );
        } else {
          const value = Number(body[field]);
          if (!Number.isFinite(value) || value < 0 || value > 999999.99) {
            return NextResponse.json(
              { error: `Invalid ${field}: must be a non-negative number or null` },
              { status: 400 }
            );
          }
          const rounded = Math.round(value * 100) / 100;
          if (field === 'list_price') listPriceUpdate = rounded;
          else updates[field] = rounded;
        }
      }
    }
    if (body.supplier !== undefined) {
      updates.supplier = body.supplier === null ? null : String(body.supplier).trim() || null;
    }
    if (body.category !== undefined) {
      updates.category = body.category === null ? null : String(body.category).trim() || null;
    }
    if (body.is_visible !== undefined) updates.is_visible = body.is_visible === true;
    if (body.quantity_on_hand !== undefined) {
      const quantity = Number(body.quantity_on_hand);
      if (!Number.isFinite(quantity) || quantity < 0) {
        return NextResponse.json({ error: 'Invalid quantity_on_hand' }, { status: 400 });
      }
      updates.quantity_on_hand = Math.floor(quantity);
    }
    if (body.status !== undefined) {
      if (!VALID_CATALOG_STATUSES.includes(body.status)) {
        return NextResponse.json(
          { error: `Invalid status. Must be one of: ${VALID_CATALOG_STATUSES.join(', ')}` },
          { status: 400 }
        );
      }
      updates.status = body.status;
    }

    if (Object.keys(updates).length === 0 && listPriceUpdate === undefined) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    let data: unknown = null;
    if (Object.keys(updates).length > 0) {
      const result = await supabase
        .from('products')
        .update(updates)
        .eq('sku', sku)
        .select()
        .single();
      if (result.error) throw result.error;
      data = result.data;
    }

    if (listPriceUpdate !== undefined) {
      if (listPriceUpdate === null) {
        const { error } = await supabase
          .from('product_list_prices')
          .delete()
          .eq('sku', sku);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('product_list_prices')
          .upsert({ sku, list_price: listPriceUpdate }, { onConflict: 'sku' })
          .select('sku');
        if (error) throw error;
      }
    }

    await logAdminAction(supabase, user, 'update_product', 'product', sku, {
      ...updates,
      ...(listPriceUpdate !== undefined ? { list_price: listPriceUpdate } : {}),
    });

    return NextResponse.json({ success: true, product: data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update product';
    logger.error('Failed to update product', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ sku: string }> }
) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { sku } = await params;

    // Soft-delete: set status to "archived" instead of hard delete
    const { data, error } = await supabase
      .from('products')
      .update({ status: 'archived' })
      .eq('sku', sku)
      .select()
      .single();

    if (error) {
      throw error;
    }

    await logAdminAction(supabase, user, 'archive_product', 'product', sku, { status: 'archived' });

    return NextResponse.json({ success: true, product: data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to archive product';
    logger.error('Failed to archive product', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}