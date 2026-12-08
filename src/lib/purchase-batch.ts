import type { Product } from '../data';

export type PurchaseDraft = {
  groupKey: string;
  quantities: Record<string, number>;
  price: number;
  tax: number;
};

/** Editing an existing product replaces its draft, never adds its quantities a second time. */
export function updatePurchaseDraft(drafts: PurchaseDraft[], current: PurchaseDraft | null): PurchaseDraft[] {
  if (!current) return drafts;
  const hasPieces = Object.values(current.quantities).some(q => Number.isFinite(q) && q >= 1);
  const index = drafts.findIndex(draft => draft.groupKey === current.groupKey);
  if (!hasPieces) return drafts.filter(draft => draft.groupKey !== current.groupKey);
  if (index < 0) return [...drafts, current];
  return drafts.map((draft, i) => i === index ? current : draft);
}

export function purchaseBatchItems(
  drafts: PurchaseDraft[], products: Product[],
  metadata: { supplier: string; unpaid: boolean; date: string },
) {
  const byId = new Map(products.map(product => [product.id, product]));
  return drafts.flatMap(draft => Object.entries(draft.quantities).flatMap(([id, value]) => {
    if (!Number.isFinite(value) || value < 1) return [];
    const product = byId.get(id);
    if (!product) throw new Error('A product in this purchase is no longer available. Remove it and try again.');
    return [{
      productId: product.id, productName: product.name, size: product.size,
      color: product.color, sku: product.sku, quantity: Math.floor(value),
      price: draft.price, tax: draft.tax, ...metadata,
    }];
  }));
}
