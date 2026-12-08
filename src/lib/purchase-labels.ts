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
