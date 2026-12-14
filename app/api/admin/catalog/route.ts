import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { logAdminAction } from '../auditLog';
import { logger } from '@/lib/logger';
import { fetchAllPages } from '@/lib/pagination';
import {
  catalogRowsFromJson,
  parseCatalogCsv,
  validateCatalogRows,
  type CatalogImportRow,
} from '@/lib/catalog';

// Step 2: import rows are re-validated server-side with the same
// rules as the admin preview UI (lib/catalog). Distributor files
// carry list_price only, so imported products load hidden with no
// sell price until the estimate (= list price, no markup) is set.
// A row can only arrive
// visible when it explicitly requests it AND has a sell price;
// the database trigger enforces the same invariant.

// Build an upsert row containing only fields the source row
// actually specifies. Absent optional fields are omitted so a
// reimport can never null curated data or un-price/hide a product
// Colin already published; new rows get column defaults (hidden,
// no sell price). list_price is NOT a products column — it lives
// in the admin-only product_list_prices table.
function toUpsertRow(row: CatalogImportRow): Record<string, string | number | boolean> {
  const record: Record<string, string | number | boolean> = {
    sku: row.sku,
    name: row.name,
  };
  if (row.supplier !== null) record.supplier = row.supplier;
  if (row.category !== null) record.category = row.category;
  if (row.description !== null) record.description = row.description;
  if (row.image_url !== null) record.image_url = row.image_url;
  if (row.sell_price !== null) {
    record.sell_price = row.sell_price;
    record.base_price = row.sell_price; // legacy mirror; trigger enforces
  }
  if (row.is_visible !== null) record.is_visible = row.is_visible;
  return record;
}

function groupBySignature(rows: CatalogImportRow[]): Record<string, string | number | boolean>[][] {
  // PostgREST bulk upsert nulls columns missing from some rows in a
  // batch, so rows are grouped by their exact column set.
  const groups = new Map<string, Record<string, string | number | boolean>[]>();
  for (const row of rows) {
    const record = toUpsertRow(row);
    const signature = Object.keys(record).sort().join(',');
    const group = groups.get(signature) ?? [];
    group.push(record);
    groups.set(signature, group);
  }
  return [...groups.values()];
}

export async function GET() {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Admins see everything, including hidden and archived rows
    // (RLS admin override), so archived products can be reactivated
    // and hidden imports can be priced and published. Both reads
    // page through fetchAllPages: ~3,090 products would otherwise
    // silently truncate at PostgREST's 1000-row max-rows cap, and
    // the admin table (and its search) would miss most of the
    // catalog. Stable ORDER BY (name, then sku) keeps pages exact.
    const { data: products, error: productsError } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('products')
          .select(
            'sku, name, description, category, supplier, base_price, sell_price, image_url, quantity_on_hand, status, is_visible'
          )
          .order('name', { ascending: true })
          .order('sku', { ascending: true })
          .range(from, to)
    );

    if (productsError) {
      throw new Error(productsError.message);
    }

    // List prices are admin-only (product_list_prices RLS).
    const { data: listPrices, error: listPriceError } = await fetchAllPages(
      (from, to) =>
        supabase
          .from('product_list_prices')
          .select('sku, list_price')
          .order('sku', { ascending: true })
          .range(from, to)
    );
    if (listPriceError) {
      throw new Error(listPriceError.message);
    }
    const listPriceBySku = new Map(
      (listPrices ?? []).map((row) => [row.sku, row.list_price])
    );

    return NextResponse.json({
      catalog: (products ?? []).map((product) => ({
        sku: product.sku,
        name: product.name,
        description: product.description ?? null,
        category: product.category ?? null,
        supplier: product.supplier ?? null,
        base_price: product.base_price,
        list_price: listPriceBySku.get(product.sku) ?? null,
        sell_price: product.sell_price ?? null,
        image_url: product.image_url ?? null,
        quantity_on_hand: product.quantity_on_hand ?? 0,
        status: product.status ?? 'active',
        is_visible: product.is_visible ?? false,
      })),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load catalog';
    logger.error('Failed to load admin catalog', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const contentType = request.headers.get('content-type') || '';
    const body = await request.text();
    let rawRows: unknown[] = [];
    if (contentType.includes('application/json')) {
      try {
        rawRows = catalogRowsFromJson(JSON.parse(body));
      } catch {
        return NextResponse.json({ error: 'Request body is not valid JSON' }, { status: 400 });
      }
    } else {
      rawRows = parseCatalogCsv(body);
    }

    if (rawRows.length === 0) {
      return NextResponse.json({ error: 'No catalog rows were provided' }, { status: 400 });
    }

    const { valid, errors, warnings } = validateCatalogRows(rawRows);
    if (valid.length === 0) {
      return NextResponse.json(
        { error: 'No valid catalog rows to import', errors, warnings },
        { status: 400 }
      );
    }

    // Upsert in chunks so a full distributor catalog (thousands of
    // rows) doesn't produce one oversized request.
    const CHUNK_SIZE = 500;
    let imported = 0;
    try {
      for (const group of groupBySignature(valid)) {
        for (let index = 0; index < group.length; index += CHUNK_SIZE) {
          const chunk = group.slice(index, index + CHUNK_SIZE);
          const { error } = await supabase
            .from('products')
            .upsert(chunk, { onConflict: 'sku', ignoreDuplicates: false })
            .select('sku');
          if (error) throw error;
          imported += chunk.length;
        }
      }
      // Distributor list prices go to the admin-only side table.
      const listPriceRows = valid
        .filter((row) => row.list_price !== null)
        .map((row) => ({ sku: row.sku, list_price: row.list_price as number }));
      for (let index = 0; index < listPriceRows.length; index += CHUNK_SIZE) {
        const chunk = listPriceRows.slice(index, index + CHUNK_SIZE);
        const { error } = await supabase
          .from('product_list_prices')
          .upsert(chunk, { onConflict: 'sku', ignoreDuplicates: false })
          .select('sku');
        if (error) throw error;
      }
    } catch (importError) {
      // Partial import: earlier chunks are committed (upserts are
      // retry-safe). Report exactly how far it got and audit it.
      const message = importError instanceof Error ? importError.message : 'Catalog import failed';
      await logAdminAction(supabase, user, 'bulk_import_catalog_partial', 'product', 'bulk', {
        imported,
        rejected: errors.length,
        error: message,
      }).catch(() => {});
      logger.error('Catalog import partially failed', { error: message, imported });
      return NextResponse.json(
        { error: `Import stopped after ${imported} rows: ${message}`, imported, rejected: errors.length, errors, warnings },
        { status: 500 }
      );
    }

    await logAdminAction(supabase, user, 'bulk_import_catalog', 'product', 'bulk', {
      imported,
      rejected: errors.length,
      skus: valid.map((item) => item.sku),
    });

    return NextResponse.json({
      success: true,
      imported,
      rejected: errors.length,
      errors,
      warnings,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to import catalog';
    logger.error('Catalog import failed', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
