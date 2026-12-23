// Variant families: many distributor products are one base product in
// several colors, each color its own SKU (e.g. flags). Grouping is
// deliberately conservative — exact base-name match, same supplier
// and category, option suffix from a known color list — so unrelated
// products never merge. Each variant keeps its own SKU and price.

export const VARIANT_COLORS = [
  "Black", "Green", "Red", "Brown", "Yellow", "Hunter Green", "White",
  "Blue", "Redwood", "Bright White", "Bright Yellow", "Gold", "Orange",
  "Black/White", "Green/White", "Red & White", "Black & White",
  "Blue & White", "Green & White", "Black/Yellow", "Black & Yellow",
  "Red/White", "Blue/White", "Yellow/White", "Grey", "Gray", "Silver",
  "Tan", "Beige", "Pink", "Purple", "Maroon", "Navy", "Teal", "Lime",
  "Par Aide Red", "Wood Grain", "Natural", "Clear",
  "Green Panel/Black Trim", "Black Panel/Brown Trim",
  "Green Panel/Brown Trim", "Black Panel/Black Trim",
] as const;

const COLOR_SET = new Set(VARIANT_COLORS.map((c) => c.toLowerCase()));

export interface VariantProduct {
  sku: string;
  name: string;
  supplier?: string | null;
  category?: string | null;
  price: number;
  image_url?: string | null;
}

export interface ParsedVariant {
  base: string;
  option: string;
}

/** Split "Base Name - Color" into base + option, or null. */
export function parseVariant(name: string): ParsedVariant | null {
  const idx = name.lastIndexOf(" - ");
  if (idx < 4) return null;
  const base = name.slice(0, idx).trim();
  const option = name.slice(idx + 3).trim();
  if (base.length < 4 || !COLOR_SET.has(option.toLowerCase())) return null;
  return { base, option };
}

/**
 * Siblings of `current` in the same variant family, including
 * current. Returns [] when current has no color suffix or no
 * sibling with a distinct option exists. Duplicate option labels
 * (same color, different SKU/price) disqualify the family — that
 * signals a different dimension (size/length) we can't label.
 */
export function variantFamily<T extends VariantProduct>(
  products: T[],
  current: T
): (T & { option: string })[] {
  const parsed = parseVariant(current.name);
  if (!parsed || !current.supplier || !current.category) return [];
  const family: (T & { option: string })[] = [];
  const seenOptions = new Set<string>();
  for (const p of products) {
    if ((p.supplier ?? null) !== (current.supplier ?? null)) continue;
    if ((p.category ?? null) !== (current.category ?? null)) continue;
    const pp = parseVariant(p.name);
    if (!pp || pp.base.toLowerCase() !== parsed.base.toLowerCase()) continue;
    const key = pp.option.toLowerCase();
    if (seenOptions.has(key)) return []; // ambiguous dimension
    seenOptions.add(key);
    family.push({ ...p, option: pp.option });
  }
  if (family.length < 2 || !family.some((f) => f.sku === current.sku)) return [];
  return family.sort((a, b) => a.option.localeCompare(b.option));
}
