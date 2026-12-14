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
