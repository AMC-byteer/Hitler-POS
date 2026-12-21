/**
 * Normalize a catalog label (product name or category) for duplicate checks.
 * Trims surrounding whitespace, collapses repeated internal spaces, and lowercases.
 */
export function normalizeCatalogLabel(value: string): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Clean extra leading/trailing/repeated internal whitespace while preserving casing.
 */
export function cleanCatalogLabel(value: string): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Deduplicate category names case- and whitespace-insensitively while preserving order.
 */
export function dedupeCategories(
  categories: (string | undefined | null)[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of categories) {
    const clean = cleanCatalogLabel(raw ?? '');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Return the existing category name if `input` matches one case-insensitively, else null.
 */
export function findDuplicateCategory(
  input: string,
  existingCategories: (string | undefined | null)[],
): string | null {
  const target = normalizeCatalogLabel(input);
  if (!target) return null;
  for (const raw of existingCategories) {
    const clean = cleanCatalogLabel(raw ?? '');
    if (!clean) continue;
    if (clean.toLowerCase() === target) {
      return clean;
    }
  }
  return null;
}

/**
 * Return the existing product name if creating/renaming `input` would duplicate
 * an existing product (case- and whitespace-insensitively).
 * Allows adding/duplicating sizes or editing variants within `allowedGroupName`.
 */
export function findDuplicateProductName(
  input: string,
  products: { id: string; name: string }[],
  options?: { editingId?: string; allowedGroupName?: string },
): string | null {
  const target = normalizeCatalogLabel(input);
  if (!target) return null;
  const allowedKey = options?.allowedGroupName
    ? normalizeCatalogLabel(options.allowedGroupName)
    : '';
  if (allowedKey && target === allowedKey) {
    return null;
  }
  for (const p of products) {
    if (options?.editingId && p.id === options.editingId) continue;
    const clean = cleanCatalogLabel(p.name);
    if (!clean) continue;
    if (clean.toLowerCase() === target) {
      return clean;
    }
  }
  return null;
}

export type SizeSystem = 'letter' | 'numeric';

const NUMERIC_SIZE_KEYWORD_RX =
  /\b(jean|jeans|pant|pants|trouser|trousers|chino|chinos|short|shorts|jogger|joggers|track|lower|cargo|denim|waist)\b/i;

/**
 * Determine whether a product/category uses letter sizes (S–XXL) or numeric/digit
 * sizes (28–42), checking existing product variants first, then category/name keywords.
 */
export function detectSizeSystem(
  category: string,
  productName: string,
  existingSizes: string[] = [],
): SizeSystem {
  const cleanSizes = existingSizes.map((s) => String(s ?? '').trim()).filter(Boolean);
  if (cleanSizes.some((s) => /^\d+(\.\d+)?$/.test(s))) {
    return 'numeric';
  }
  if (
    NUMERIC_SIZE_KEYWORD_RX.test(category || '') ||
    NUMERIC_SIZE_KEYWORD_RX.test(productName || '')
  ) {
    return 'numeric';
  }
  return 'letter';
}

export type MultiSizeRow = { size: string; enabled: boolean; stock: number };

export function buildSizeRowsForSystem(system: SizeSystem): MultiSizeRow[] {
  if (system === 'numeric') {
    return ['28', '30', '32', '34', '36', '38', '40', '42'].map((size) => ({
      size,
      enabled: true,
      stock: 5,
    }));
  }
  return [
    { size: 'S', enabled: true, stock: 5 },
    { size: 'M', enabled: true, stock: 10 },
    { size: 'L', enabled: true, stock: 10 },
    { size: 'XL', enabled: true, stock: 5 },
    { size: 'XXL', enabled: false, stock: 0 },
  ];
}

export type VariantLike = {
  id: string;
  name: string;
  size: string;
  color: string;
  sku: string;
  stock: number;
};

/**
 * Return the existing product variant if `name` + `size` + `color` matches
 * an existing row (case- and whitespace-insensitively), else null.
 */
export function findDuplicateProductVariant<T extends VariantLike>(
  name: string,
  size: string,
  color: string,
  products: T[],
  options?: { editingId?: string },
): T | null {
  const nameKey = normalizeCatalogLabel(name);
  const sizeKey = normalizeCatalogLabel(size);
  const colorKey = normalizeCatalogLabel(color);
  if (!nameKey || !sizeKey) return null;
  for (const p of products) {
    if (options?.editingId && p.id === options.editingId) continue;
    if (
      normalizeCatalogLabel(p.name) === nameKey &&
      normalizeCatalogLabel(p.size) === sizeKey &&
      normalizeCatalogLabel(p.color) === colorKey
    ) {
      return p;
    }
  }
  return null;
}

export type DuplicateVariantGroup<T extends VariantLike> = {
  size: string;
  color: string;
  keep: T;
  duplicates: T[];
  combinedStock: number;
};

/**
 * Find any (size, color) buckets inside a product group that appear more than once.
 * Keeps the row with highest stock (ties broken by earlier occurrence).
 */
export function findDuplicateVariantGroups<T extends VariantLike>(
  variants: T[],
): DuplicateVariantGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const v of variants) {
    const key = `${normalizeCatalogLabel(v.size)}::${normalizeCatalogLabel(v.color)}`;
    const list = buckets.get(key) ?? [];
    list.push(v);
    buckets.set(key, list);
  }
  const groups: DuplicateVariantGroup<T>[] = [];
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0));
    const [keep, ...duplicates] = sorted;
    const combinedStock = list.reduce((sum, item) => sum + Math.max(0, Number(item.stock) || 0), 0);
    groups.push({
      size: keep.size || duplicates[0]?.size || '',
      color: keep.color || '',
      keep,
      duplicates,
      combinedStock,
    });
  }
  return groups;
}

/**
 * Merge duplicate (size, color) variants within a product group, transferring stock and
 * productId references into the kept variant and removing duplicate rows.
 */
export function mergeDuplicateProductVariants<
  TProduct extends VariantLike,
  TState extends {
    products: TProduct[];
    purchases?: { productId?: string; [k: string]: any }[];
    movements?: { productId?: string; [k: string]: any }[];
    returns?: { productId?: string; [k: string]: any }[];
  },
>(state: TState, groupName: string): {
  nextState: TState;
  removedIds: string[];
  mergedGroups: DuplicateVariantGroup<TProduct>[];
} {
  const nameKey = normalizeCatalogLabel(groupName);
  const groupVariants = state.products.filter((p) => normalizeCatalogLabel(p.name) === nameKey);
  const mergedGroups = findDuplicateVariantGroups(groupVariants);
  if (!mergedGroups.length) {
    return { nextState: state, removedIds: [], mergedGroups: [] };
  }
  const replaceMap = new Map<string, string>();
  const keepStockById = new Map<string, number>();
  const removedSet = new Set<string>();
  for (const g of mergedGroups) {
    keepStockById.set(g.keep.id, g.combinedStock);
    for (const dup of g.duplicates) {
      removedSet.add(dup.id);
      replaceMap.set(dup.id, g.keep.id);
    }
  }
  const remapRef = <TRow extends { productId?: string }>(rows?: TRow[]): TRow[] | undefined =>
    rows?.map((r) =>
      r.productId && replaceMap.has(r.productId)
        ? { ...r, productId: replaceMap.get(r.productId) }
        : r,
    );

  const nextProducts = state.products
    .filter((p) => !removedSet.has(p.id))
    .map((p) => (keepStockById.has(p.id) ? { ...p, stock: keepStockById.get(p.id)! } : p));

  return {
    nextState: {
      ...state,
      products: nextProducts,
      purchases: remapRef(state.purchases),
      movements: remapRef(state.movements),
      returns: remapRef(state.returns),
    },
    removedIds: [...removedSet],
    mergedGroups,
  };
}
