export type PurchaseLabelQuantity = { productId: string; quantity: number };

/** Copies represent newly purchased pieces, never the product's existing stock. */
export function purchaseLabelQuantities(items: PurchaseLabelQuantity[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const quantity = Number(item.quantity);
    if (!item.productId || !Number.isFinite(quantity) || quantity <= 0) continue;
    const whole = Math.floor(quantity);
    if (whole) counts[item.productId] = (counts[item.productId] ?? 0) + whole;
  }
  return counts;
}

export function labelCopyCount(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

export function expandLabelCopies<T extends { id: string }>(products: T[], counts: Record<string, number>) {
  return products.flatMap(product => Array.from({ length: counts[product.id] ?? 0 }, (_, copy) => ({ product, copy })));
}

export function clampLabelQuantity(quantity: number, max = 500): number {
  const num = Number(quantity);
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(max, Math.floor(num));
}

export function defaultLabelQuantities(
  selectedIds: string[],
  overrides?: Record<string, number> | null,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of selectedIds) {
    if (!id) continue;
    counts[id] = clampLabelQuantity(overrides?.[id] ?? 1);
  }
  return counts;
}

export function updateLabelQuantity(
  counts: Record<string, number>,
  productId: string,
  quantity: number,
): Record<string, number> {
  if (!productId) return counts;
  return { ...counts, [productId]: clampLabelQuantity(quantity) };
}

export function applyQuantityToAllLabels(
  selectedIds: string[],
  quantity: number,
): Record<string, number> {
  const q = clampLabelQuantity(quantity);
  const counts: Record<string, number> = {};
  for (const id of selectedIds) {
    if (id) counts[id] = q;
  }
  return counts;
}
