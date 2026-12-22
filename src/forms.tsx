import { useState } from 'react';
import { Check, Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from './ui';
import { PurchaseQrPreview } from './PurchaseQrPreview';
import { purchaseLabelQuantities, labelCopyCount } from './lib/purchase-labels';
import { updatePurchaseDraft, purchaseBatchItems, type PurchaseDraft } from './lib/purchase-batch';
import {
  buildSizeRowsForSystem,
  cleanCatalogLabel,
  dedupeCategories,
  detectSizeSystem,
  findDuplicateCategory,
  findDuplicateProductName,
  findDuplicateProductVariant,
  normalizeCatalogLabel,
  type MultiSizeRow,
  type SizeSystem,
} from './lib/catalog-validation';
import {
  DEFAULT_PRODUCT_IMAGE,
  LETTER_SIZE_PRESETS,
  NUMERIC_SIZE_PRESETS,
  groupProductsByName,
  money,
  type State,
  type Line,
} from './data';

const DEFAULT_CATEGORIES = [
  'Formal shirts',
  'Linen shirts',
  'T-shirts',
  'Jeans',
  'Jackets',
  'Hoodies',
  'Chinos',
  'Polos',
  'Casual shirts',
  'Cargo pants',
  'Trousers',
  'Shorts',
  'Innerwear',
  'Belts',
  'Accessories',
];

export function RecordForm({
  kind,
  value,
  db,
  onSave,
}: {
  kind: string;
  value: any;
  db: State;
  onSave: (d: any) => void;
}) {
  const [image, setImage] = useState(value?.image || '');
  const [exchange, setExchange] = useState('');
  const returnableLines = (() => {
    if (kind !== 'return' || !Array.isArray(value?.items)) return [];
    const grouped = new Map<
      string,
      {
        product: Line['product'];
        billedQty: number;
        alreadyReturned: number;
        returnable: number;
      }
    >();
    for (const l of value.items as Line[]) {
      const pid = l.product.id;
      const cur = grouped.get(pid);
      if (cur) {
        cur.billedQty += l.qty;
      } else {
        const already = Number(value.returned?.[pid] || 0);
        grouped.set(pid, {
          product: l.product,
          billedQty: l.qty,
          alreadyReturned: already,
          returnable: 0,
        });
      }
    }
    return [...grouped.values()].map((g) => ({
      ...g,
      returnable: Math.max(0, g.billedQty - g.alreadyReturned),
    }));
  })();
  const [returnQtyById, setReturnQtyById] = useState<Record<string, number>>(
    () => {
      if (kind !== 'return' || !Array.isArray(value?.items)) return {};
      const firstItem = (value.items as Line[]).find(
        (l) => l.qty - Number(value.returned?.[l.product.id] || 0) > 0,
      );
      return firstItem ? { [firstItem.product.id]: 1 } : {};
    },
  );
  const [returnError, setReturnError] = useState('');
  const categoryOptions = dedupeCategories([
    ...DEFAULT_CATEGORIES,
    ...(db.categories ?? []),
    ...db.products.map((p) => p.category),
  ]);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    (value?.category && findDuplicateCategory(value.category, categoryOptions)) ||
      value?.category ||
      categoryOptions[0],
  );
  const [customCategory, setCustomCategory] = useState('');
  const [productName, setProductName] = useState<string>(value?.name || '');
  const groupVariantSeeds: Array<{
    id: string;
    size: string;
    color: string;
    sku: string;
    cost: number;
    mrp: number;
    maxDiscount?: number;
    stock: number;
  }> =
    kind === 'product-group' && Array.isArray(value?.variants)
      ? value.variants.map((v: any) => ({
          id: String(v.id),
          size: String(v.size ?? ''),
          color: String(v.color ?? ''),
          sku: String(v.sku ?? ''),
          cost: Number(v.cost ?? 0),
          mrp: Number(v.mrp ?? v.price ?? 0),
          maxDiscount: v.maxDiscount,
          stock: Number(v.stock ?? 0),
        }))
      : [];
  const [groupRows, setGroupRows] = useState(groupVariantSeeds);
  const [bulkCost, setBulkCost] = useState(() =>
    String(groupVariantSeeds[0]?.cost ?? 0),
  );
  const [bulkMrp, setBulkMrp] = useState(() =>
    String(groupVariantSeeds[0]?.mrp ?? 0),
  );
  const [bulkMaxDisc, setBulkMaxDisc] = useState(() =>
    groupVariantSeeds[0]?.maxDiscount !== undefined
      ? String(groupVariantSeeds[0].maxDiscount)
      : '',
  );
  const existingSizesForGroup =
    kind === 'product'
      ? db.products
          .filter(
            (p) =>
              normalizeCatalogLabel(p.name) ===
              normalizeCatalogLabel(value?.name || productName),
          )
          .map((p) => p.size)
      : [];
  const initialSizeSystem: SizeSystem =
    kind === 'product'
      ? value?.size && /^\d+(\.\d+)?$/.test(String(value.size).trim())
        ? 'numeric'
        : detectSizeSystem(
            value?.category || selectedCategory,
            value?.name || '',
            existingSizesForGroup,
          )
      : 'letter';
  const [sizeSystem, setSizeSystem] = useState<SizeSystem>(initialSizeSystem);
  const [sizeSystemTouched, setSizeSystemTouched] = useState(
    Boolean(value?.id || value?.size),
  );
  const [productSize, setProductSize] = useState<string>(
    value?.size !== undefined
      ? String(value.size)
      : value?.__addingSizeFor
        ? ''
        : initialSizeSystem === 'numeric'
          ? '32'
          : 'M',
  );
  const [productSizeTouched, setProductSizeTouched] = useState(
    Boolean(value?.id || value?.size || value?.__addingSizeFor),
  );
  const [productColor, setProductColor] = useState<string>(value?.color || '');
  const [productError, setProductError] = useState('');
  const allowedProductGroup = value?.id
    ? value.name
    : kind === 'product-group'
      ? value?.name
      : value?.__addingSizeFor;
  const liveDuplicateProduct =
    kind === 'product' || kind === 'product-group'
      ? findDuplicateProductName(productName, db.products, {
          editingId: value?.id,
          allowedGroupName: allowedProductGroup,
        })
      : null;
  const liveDuplicateCategory =
    (kind === 'product' || kind === 'product-group') &&
    selectedCategory === '__custom__'
      ? findDuplicateCategory(customCategory, categoryOptions)
      : null;
  const canMultiSize = kind === 'product' && !value?.id && !value?.size;
  const [multiSize, setMultiSize] = useState(false);
  const liveDuplicateVariant =
    kind === 'product' && !multiSize
      ? findDuplicateProductVariant(
          productName,
          productSize,
          productColor,
          db.products,
          { editingId: value?.id },
        )
      : null;
  const [sizeRows, setSizeRows] = useState<MultiSizeRow[]>(() =>
    buildSizeRowsForSystem(initialSizeSystem),
  );
  const applySizeSystem = (nextSystem: SizeSystem, manual = false) => {
    if (manual) setSizeSystemTouched(true);
    setSizeSystem(nextSystem);
    setSizeRows(buildSizeRowsForSystem(nextSystem));
    if (!productSizeTouched && !value?.id && !value?.__addingSizeFor) {
      setProductSize(nextSystem === 'numeric' ? '32' : 'M');
    }
    setProductError('');
  };
  const maybeAutoSwitchSizeSystem = (cat: string, nameVal: string) => {
    if (sizeSystemTouched || value?.id) return;
    const catToCheck = cat === '__custom__' ? customCategory : cat;
    const detected = detectSizeSystem(catToCheck, nameVal, existingSizesForGroup);
    if (detected !== sizeSystem) {
      applySizeSystem(detected, false);
    }
  };
  const activeSizePresets =
    sizeSystem === 'numeric' ? NUMERIC_SIZE_PRESETS : LETTER_SIZE_PRESETS;
  const [newSizeLabel, setNewSizeLabel] = useState('');
  const purchaseGroups =
    kind === 'purchase' ? groupProductsByName(db.products) : [];
  const [purchaseGroupKey, setPurchaseGroupKey] = useState<string>(
    () => (kind === 'purchase' ? groupProductsByName(db.products)[0]?.key ?? '' : ''),
  );
  const selectedPurchaseGroup =
    purchaseGroups.find((g) => g.key === purchaseGroupKey);
  const [purchaseQtyById, setPurchaseQtyById] = useState<
    Record<string, number>
  >({});
  const [purchaseUnitPrice, setPurchaseUnitPrice] = useState<string>(() => {
    if (kind !== 'purchase') return '0';
    const firstGroup = groupProductsByName(db.products)[0];
    return String(firstGroup?.variants[0]?.cost ?? 0);
  });
  const [purchaseTax, setPurchaseTax] = useState<string>('0');
  const [purchaseError, setPurchaseError] = useState('');
  const [printPurchaseLabels, setPrintPurchaseLabels] = useState(true);
  const [purchaseDrafts, setPurchaseDrafts] = useState<PurchaseDraft[]>([]);
  const currentPurchaseDraft: PurchaseDraft | null = selectedPurchaseGroup ? {
    groupKey: selectedPurchaseGroup.key, quantities: purchaseQtyById,
    price: Math.max(0, Number(purchaseUnitPrice) || 0),
    tax: Math.max(0, Number(purchaseTax) || 0),
  } : null;
  const effectivePurchaseDrafts = updatePurchaseDraft(purchaseDrafts, currentPurchaseDraft);
  const batchPreviewItems = kind === 'purchase' ? purchaseBatchItems(effectivePurchaseDrafts, db.products, { supplier: '', unpaid: false, date: '' }) : [];
  const purchaseLabels = purchaseLabelQuantities(batchPreviewItems);
  const purchaseLabelCount = labelCopyCount(purchaseLabels);
  const purchaseBatchAmount = batchPreviewItems.reduce((sum, item) => sum + item.quantity * item.price * (1 + item.tax / 100), 0);

  function selectPurchaseProduct(key: string, drafts = effectivePurchaseDrafts) {
    setPurchaseDrafts(drafts);
    setPurchaseGroupKey(key);
    const saved = drafts.find(draft => draft.groupKey === key);
    const group = purchaseGroups.find(group => group.key === key);
    setPurchaseQtyById(saved ? { ...saved.quantities } : {});
    setPurchaseUnitPrice(String(saved?.price ?? group?.variants[0]?.cost ?? 0));
    setPurchaseTax(String(saved?.tax ?? 0));
    setPurchaseError('');
  }

  function addPurchaseProduct() {
    if (!currentPurchaseDraft || !Object.values(currentPurchaseDraft.quantities).some(q => q > 0)) {
      setPurchaseError('Enter a quantity for at least one size before adding this product.');
      return;
    }
    const next = updatePurchaseDraft(purchaseDrafts, currentPurchaseDraft);
    const nextGroup = purchaseGroups.find(group => !next.some(draft => draft.groupKey === group.key));
    selectPurchaseProduct(nextGroup?.key ?? '', next);
  }

  const field = (
    name: string,
    label: string,
    type = 'text',
    fallback: any = '',
    required = true,
    placeholder?: string,
  ) => (
    <label key={name}>
      {label}
      <input
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        min={type === 'number' ? '0' : undefined}
        step={type === 'number' ? 'any' : undefined}
        defaultValue={value?.[name] ?? fallback}
      />
    </label>
  );

  const select = (
    name: string,
    label: string,
    options: string[],
    fallback?: string,
  ) => (
    <label key={name}>
      {label}
      <select
        name={name}
        defaultValue={value?.[name] || fallback || options[0]}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data: any = Object.fromEntries(new FormData(e.currentTarget));
        [
          'price',
          'cost',
          'mrp',
          'stock',
          'min',
          'amount',
          'quantity',
          'tax',
          'qty',
        ].forEach((k) => {
          if (k in data) data[k] = Number(data[k]);
        });
        data.id = value?.id || crypto.randomUUID();
        if (kind === 'product') {
          const cleanName = cleanCatalogLabel(productName || data.name);
          if (!cleanName) {
            setProductError('Enter a product name.');
            return;
          }
          const dupProduct = findDuplicateProductName(cleanName, db.products, {
            editingId: value?.id,
            allowedGroupName: allowedProductGroup,
          });
          if (dupProduct) {
            setProductError(
              `Product "${dupProduct}" already exists. Open "${dupProduct}" and use "+ Add size" or enter a different name.`,
            );
            return;
          }
          data.name = cleanName;
          data.price = data.mrp;
          data.stock = value?.id
            ? Math.max(0, Math.floor(Number(data.stock ?? value.stock) || 0))
            : 0;
          if (selectedCategory === '__custom__') {
            const cleanCustomCategory = cleanCatalogLabel(customCategory);
            if (!cleanCustomCategory) {
              setProductError('Enter a new category name.');
              return;
            }
            const dupCategory = findDuplicateCategory(
              cleanCustomCategory,
              categoryOptions,
            );
            if (dupCategory) {
              setProductError(
                `Category "${dupCategory}" already exists. Select "${dupCategory}" from the Category dropdown instead.`,
              );
              return;
            }
            data.category = cleanCustomCategory;
          } else {
            data.category =
              cleanCatalogLabel(data.category || selectedCategory) || 'General';
          }
          setProductError('');
          data.brand = String(data.brand ?? '').trim();
          data.color = cleanCatalogLabel(productColor || data.color || '');
          data.supplier = String(data.supplier ?? '').trim();
          data.gst = 0;
          const rawMax = String(data.maxDiscount ?? '').trim();
          data.maxDiscount =
            rawMax === ''
              ? undefined
              : Math.min(data.mrp, Math.max(0, Number(rawMax)));
          data.image = image || db.products[0]?.image || DEFAULT_PRODUCT_IMAGE;
          if (multiSize) {
            const activeRows = sizeRows.filter(
              (r) =>
                r.enabled &&
                r.size.trim() &&
                !findDuplicateProductVariant(
                  cleanName,
                  r.size,
                  data.color,
                  db.products,
                ),
            );
            if (!activeRows.length) {
              setProductError(
                'Select at least one new size that does not already exist for this item.',
              );
              return;
            }
            const seenBatchSizes = new Set<string>();
            for (const r of activeRows) {
              const sk = normalizeCatalogLabel(r.size);
              if (seenBatchSizes.has(sk)) {
                setProductError(`Size "${r.size.trim()}" is listed more than once.`);
                return;
              }
              seenBatchSizes.add(sk);
            }
            const baseSku = String(data.sku || 'KYN').trim();
            const items = activeRows.map((r, i) => {
              const cleanSize = cleanCatalogLabel(r.size);
              const skuSuffix = cleanSize
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '');
              return {
                ...data,
                id: crypto.randomUUID(),
                size: cleanSize,
                stock: 0,
                sku:
                  activeRows.length === 1 && i === 0
                    ? baseSku
                    : `${baseSku}-${skuSuffix || i + 1}`,
              };
            });
            onSave({ __multiSizes: true, items });
            return;
          }
          const cleanSize = cleanCatalogLabel(productSize || data.size || '');
          if (!cleanSize) {
            setProductError('Enter a size.');
            return;
          }
          const dupVariant = findDuplicateProductVariant(
            cleanName,
            cleanSize,
            data.color,
            db.products,
            { editingId: value?.id },
          );
          if (dupVariant) {
            setProductError(
              `Size "${dupVariant.size}" already exists for "${dupVariant.name}" (SKU: ${dupVariant.sku}). Edit that row instead of creating it twice.`,
            );
            return;
          }
          data.size = cleanSize;
        }
        if (kind === 'product-group') {
          const cleanName = cleanCatalogLabel(productName || data.name);
          if (!cleanName) {
            setProductError('Enter a product name.');
            return;
          }
          const dupProduct = findDuplicateProductName(cleanName, db.products, {
            allowedGroupName: value?.name,
          });
          if (dupProduct) {
            setProductError(
              `Product "${dupProduct}" already exists. Choose a different product name.`,
            );
            return;
          }
          let resolvedCat = '';
          if (selectedCategory === '__custom__') {
            const cleanCustomCategory = cleanCatalogLabel(customCategory);
            if (!cleanCustomCategory) {
              setProductError('Enter a new category name.');
              return;
            }
            const dupCategory = findDuplicateCategory(
              cleanCustomCategory,
              categoryOptions,
            );
            if (dupCategory) {
              setProductError(
                `Category "${dupCategory}" already exists. Select "${dupCategory}" from the Category dropdown instead.`,
              );
              return;
            }
            resolvedCat = cleanCustomCategory;
          } else {
            resolvedCat =
              cleanCatalogLabel(data.category || selectedCategory) || 'General';
          }
          const seenSizeColor = new Set<string>();
          for (const row of groupRows) {
            const sClean = cleanCatalogLabel(row.size);
            const cClean = cleanCatalogLabel(row.color);
            if (!sClean) {
              setProductError('Every size row must have a size label.');
              return;
            }
            const key = `${normalizeCatalogLabel(sClean)}::${normalizeCatalogLabel(cClean)}`;
            if (seenSizeColor.has(key)) {
              setProductError(
                `Duplicate size "${sClean}"${cClean ? ` (${cClean})` : ''} in this product.`,
              );
              return;
            }
            seenSizeColor.add(key);
          }
          setProductError('');
          onSave({
            __editGroup: true,
            payload: {
              originalGroupName: value?.name || '',
              name: cleanName,
              category: resolvedCat,
              brand: cleanCatalogLabel(String(data.brand ?? '')),
              supplier: cleanCatalogLabel(String(data.supplier ?? '')),
              hsn: String(data.hsn ?? '').trim(),
              min: Math.max(0, Math.floor(Number(data.min) || 0)),
              image: image || value?.image || db.products[0]?.image || DEFAULT_PRODUCT_IMAGE,
              variants: groupRows.map((row) => ({
                id: row.id,
                size: cleanCatalogLabel(row.size),
                color: cleanCatalogLabel(row.color),
                cost: Math.max(0, Number(row.cost) || 0),
                mrp: Math.max(0, Number(row.mrp) || 0),
                maxDiscount: row.maxDiscount,
                stock: Math.max(0, Math.floor(Number(row.stock) || 0)),
              })),
            },
          });
          return;
        }
        if (kind === 'purchase') {
          const rawDate =
            String(data.date ?? '').trim() ||
            new Date().toISOString().slice(0, 10);
          const todayStr = new Date().toISOString().slice(0, 10);
          const entryDate =
            rawDate === todayStr
              ? new Date().toISOString()
              : new Date(`${rawDate}T12:00:00`).toISOString();
          const supplier = String(data.supplier ?? '').trim();
          const unpaid = data.unpaid === 'on';
          const items = purchaseBatchItems(effectivePurchaseDrafts, db.products, { supplier, unpaid, date: entryDate });
          if (!items.length) {
            setPurchaseError('Add at least one product with a purchase quantity before saving.');
            return;
          }
          setPurchaseError('');
          onSave({ __multiPurchase: true, items, printLabels: printPurchaseLabels });
          return;
        }
        if (kind === 'customer') {
          const cleanPhone = String(data.phone ?? '').trim();
          data.phone = cleanPhone;
          data.name = String(data.name ?? '').trim() || cleanPhone;
          data.email = String(data.email ?? '').trim();
          data.address = String(data.address ?? '').trim();
        }
        if (kind === 'return') {
          const selectedItems = returnableLines
            .map((r) => ({
              productId: r.product.id,
              qty: Math.min(
                r.returnable,
                Math.max(0, Math.floor(Number(returnQtyById[r.product.id] ?? 0))),
              ),
            }))
            .filter((x) => x.qty > 0);
          if (!selectedItems.length) {
            setReturnError('Select at least one product and enter return quantity.');
            return;
          }
          setReturnError('');
          onSave({
            __multiReturn: true,
            items: selectedItems,
            reason: String(data.reason || 'Size issue'),
            method: String(data.method || 'Cash'),
            sellable: data.sellable === 'on',
            exchange: String(data.exchange || ''),
          });
          return;
        }
        if (kind === 'staff') {
          data.active = data.active === 'on';
          data.faceEnrolled = value?.faceEnrolled ?? false;
          data.credentialId = value?.credentialId;
          data.enrolledMode = value?.enrolledMode;
        }
        onSave(data);
      }}
    >
      <div className="form-grid">
        {kind === 'product' && (
          <>
            <label key="name">
              Product name
              <input
                name="name"
                type="text"
                required
                value={productName}
                onChange={(e) => {
                  const val = e.target.value;
                  setProductName(val);
                  maybeAutoSwitchSizeSystem(selectedCategory, val);
                  setProductError('');
                }}
              />
              {liveDuplicateProduct && (
                <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                  "{liveDuplicateProduct}" already exists — duplicate product names are not allowed.
                </small>
              )}
            </label>
            {field(
              'sku',
              'Unique SKU',
              'text',
              `URB-${Date.now().toString().slice(-6)}`,
            )}
            <label key="category">
              Category
              <select
                name={selectedCategory === '__custom__' ? '_cat_mode' : 'category'}
                value={selectedCategory}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setSelectedCategory(nextCat);
                  maybeAutoSwitchSizeSystem(nextCat, productName);
                  setProductError('');
                }}
              >
                {categoryOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                <option value="__custom__">+ Add new category...</option>
              </select>
              {selectedCategory === '__custom__' && (
                <>
                  <input
                    name="category"
                    type="text"
                    required
                    autoFocus
                    placeholder="Enter new category name"
                    value={customCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomCategory(val);
                      if (!sizeSystemTouched && !value?.id) {
                        const detected = detectSizeSystem(
                          val,
                          productName,
                          existingSizesForGroup,
                        );
                        if (detected !== sizeSystem) applySizeSystem(detected, false);
                      }
                      setProductError('');
                    }}
                  />
                  {liveDuplicateCategory && (
                    <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                      Category "{liveDuplicateCategory}" already exists — select it above instead.
                    </small>
                  )}
                </>
              )}
            </label>
            {field('brand', 'Brand (optional)', 'text', '', false, 'Optional')}
            <div key="size-type" className="size-type-field">
              <span>Size type</span>
              <div className="size-system-toggle" role="group" aria-label="Size type">
                <button
                  type="button"
                  className={sizeSystem === 'letter' ? 'active' : ''}
                  onClick={() => applySizeSystem('letter', true)}
                >
                  Letter (S–XXL)
                </button>
                <button
                  type="button"
                  className={sizeSystem === 'numeric' ? 'active' : ''}
                  onClick={() => applySizeSystem('numeric', true)}
                >
                  Digit / Waist (28–42)
                </button>
              </div>
            </div>
            {!multiSize && (
              <label key="size">
                Size
                <input
                  name="size"
                  type="text"
                  required
                  placeholder={sizeSystem === 'numeric' ? 'e.g. 32' : 'e.g. M'}
                  value={productSize}
                  onChange={(e) => {
                    setProductSizeTouched(true);
                    setProductSize(e.target.value);
                    setProductError('');
                  }}
                />
                <div className="size-quick-chips">
                  {activeSizePresets.map((preset) => {
                    const taken = Boolean(
                      findDuplicateProductVariant(
                        productName,
                        preset,
                        productColor,
                        db.products,
                        { editingId: value?.id },
                      ),
                    );
                    const active =
                      normalizeCatalogLabel(productSize) ===
                      normalizeCatalogLabel(preset);
                    return (
                      <button
                        type="button"
                        key={preset}
                        disabled={taken}
                        className={active ? 'active' : ''}
                        title={taken ? `${preset} already exists` : `Select size ${preset}`}
                        onClick={() => {
                          setProductSizeTouched(true);
                          setProductSize(preset);
                          setProductError('');
                        }}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
                {liveDuplicateVariant && (
                  <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                    Size "{liveDuplicateVariant.size}" already exists for "{liveDuplicateVariant.name}" (SKU: {liveDuplicateVariant.sku}).
                  </small>
                )}
              </label>
            )}
            <label key="color">
              Colour (optional)
              <input
                name="color"
                type="text"
                placeholder="Optional"
                value={productColor}
                onChange={(e) => {
                  setProductColor(e.target.value);
                  setProductError('');
                }}
              />
            </label>
            {field('cost', 'Purchase price (₹)', 'number', 450)}
            {field('mrp', 'MRP (₹)', 'number', 1499)}
            {field(
              'maxDiscount',
              'Maximum discount allow (₹)',
              'number',
              '',
              false,
              'Max discount allow amount (e.g. 150)',
            )}
            {Boolean(value?.id) &&
              field('stock', 'Stock quantity', 'number', value?.stock ?? 0)}
            {field('min', 'Minimum stock', 'number', 5)}
            {canMultiSize && (
              <div className="multi-size-box">
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={multiSize}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setMultiSize(next);
                      setProductError('');
                      if (next) {
                        setSizeRows((prev) =>
                          prev.map((row) =>
                            findDuplicateProductVariant(
                              productName,
                              row.size,
                              productColor,
                              db.products,
                            )
                              ? { ...row, enabled: false }
                              : row,
                          ),
                        );
                      }
                    }}
                  />
                  <b>
                    Add multiple sizes at once (
                    {sizeSystem === 'numeric'
                      ? 'e.g. 28, 30, 32… 42'
                      : 'e.g. S, M, L, XL'}
                    )
                  </b>
                </label>
                {multiSize && (
                  <>
                    <div className="multi-size-head">
                      <span>
                        {sizeSystem === 'numeric'
                          ? 'Waist / digit sizes (28–42)'
                          : 'Letter sizes (S–XXL)'}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() =>
                            setSizeRows((prev) =>
                              prev.map((row) =>
                                findDuplicateProductVariant(
                                  productName,
                                  row.size,
                                  productColor,
                                  db.products,
                                )
                                  ? { ...row, enabled: false }
                                  : { ...row, enabled: true },
                              ),
                            )
                          }
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSizeRows((prev) =>
                              prev.map((row) => ({ ...row, enabled: false })),
                            )
                          }
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="multi-size-grid">
                      {sizeRows.map((row, idx) => {
                        const existingRow = findDuplicateProductVariant(
                          productName,
                          row.size,
                          productColor,
                          db.products,
                        );
                        const isChecked = row.enabled && !existingRow;
                        return (
                          <div
                            key={row.size}
                            className={`multi-size-row ${isChecked ? 'active' : ''}`}
                          >
                            <label className="check-label">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={Boolean(existingRow)}
                                onChange={(e) =>
                                  setSizeRows((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, enabled: e.target.checked }
                                        : x,
                                    ),
                                  )
                                }
                              />
                              <b>{row.size}</b>
                              {existingRow && (
                                <small className="muted">Exists</small>
                              )}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                    <small className="muted">
                      Stock starts at 0 for each size — add stock via Purchase Entries or Inventory.
                    </small>
                    <div className="multi-size-add">
                      <input
                        type="text"
                        placeholder={
                          sizeSystem === 'numeric'
                            ? 'Custom digit size (e.g. 29 or 44)'
                            : 'Custom size (e.g. 3XL or 32)'
                        }
                        value={newSizeLabel}
                        onChange={(e) => setNewSizeLabel(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const s = cleanCatalogLabel(newSizeLabel);
                          if (!s) return;
                          const existingRow = findDuplicateProductVariant(
                            productName,
                            s,
                            productColor,
                            db.products,
                          );
                          if (existingRow) {
                            setProductError(
                              `Size "${existingRow.size}" already exists for "${existingRow.name}" (SKU: ${existingRow.sku}).`,
                            );
                            return;
                          }
                          setProductError('');
                          if (
                            sizeRows.some(
                              (r) => normalizeCatalogLabel(r.size) === normalizeCatalogLabel(s),
                            )
                          ) {
                            setSizeRows((prev) =>
                              prev.map((r) =>
                                normalizeCatalogLabel(r.size) === normalizeCatalogLabel(s)
                                  ? { ...r, enabled: true }
                                  : r,
                              ),
                            );
                          } else {
                            setSizeRows((prev) => [
                              ...prev,
                              { size: s, enabled: true, stock: 5 },
                            ]);
                          }
                          setNewSizeLabel('');
                        }}
                      >
                        + Add size
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
            {field('hsn', 'HSN code (optional)', 'text', '', false, 'Optional')}
            <label key="supplier">
              Supplier (optional)
              <select name="supplier" defaultValue={value?.supplier ?? ''}>
                <option value="">Optional (None)</option>
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Product photograph
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const reader = new FileReader();
                    reader.onload = () => setImage(String(reader.result));
                    reader.readAsDataURL(f);
                  }
                }}
              />
              {image && (
                <img
                  className="upload-preview"
                  src={image}
                  alt="Product preview"
                />
              )}
            </label>
            {productError && (
              <div
                className="form-inline-error"
                style={{ gridColumn: '1 / -1' }}
              >
                {productError}
              </div>
            )}
          </>
        )}
        {kind === 'product-group' && (
          <>
            <label key="name">
              Product name
              <input
                name="name"
                type="text"
                required
                value={productName}
                onChange={(e) => {
                  setProductName(e.target.value);
                  setProductError('');
                }}
              />
              {liveDuplicateProduct && (
                <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                  "{liveDuplicateProduct}" already exists — duplicate product names are not allowed.
                </small>
              )}
            </label>
            <label key="category">
              Category
              <select
                name={selectedCategory === '__custom__' ? '_cat_mode' : 'category'}
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setProductError('');
                }}
              >
                {categoryOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                <option value="__custom__">+ Add new category...</option>
              </select>
              {selectedCategory === '__custom__' && (
                <>
                  <input
                    name="category"
                    type="text"
                    required
                    autoFocus
                    placeholder="Enter new category name"
                    value={customCategory}
                    onChange={(e) => {
                      setCustomCategory(e.target.value);
                      setProductError('');
                    }}
                  />
                  {liveDuplicateCategory && (
                    <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                      Category "{liveDuplicateCategory}" already exists — select it above instead.
                    </small>
                  )}
                </>
              )}
            </label>
            <label key="brand">
              Brand (optional)
              <input
                name="brand"
                type="text"
                placeholder="Optional"
                defaultValue={value?.brand ?? ''}
              />
            </label>
            <label key="min">
              Minimum stock
              <input
                name="min"
                type="number"
                min="0"
                required
                defaultValue={value?.variants?.[0]?.min ?? 5}
              />
            </label>
            <label key="hsn">
              HSN code (optional)
              <input
                name="hsn"
                type="text"
                placeholder="Optional"
                defaultValue={value?.variants?.[0]?.hsn ?? ''}
              />
            </label>
            <label key="supplier">
              Supplier (optional)
              <select
                name="supplier"
                defaultValue={value?.variants?.[0]?.supplier ?? ''}
              >
                <option value="">Optional (None)</option>
                {db.suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="edit-group-section">
              <div className="edit-group-bulk">
                <label>
                  Set Purchase (₹)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={bulkCost}
                    onChange={(e) => setBulkCost(e.target.value)}
                  />
                </label>
                <label>
                  Set MRP (₹)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={bulkMrp}
                    onChange={(e) => setBulkMrp(e.target.value)}
                  />
                </label>
                <label>
                  Set Max Disc (₹)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Optional"
                    value={bulkMaxDisc}
                    onChange={(e) => setBulkMaxDisc(e.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const nextCost = Math.max(0, Number(bulkCost) || 0);
                    const nextMrp = Math.max(0, Number(bulkMrp) || 0);
                    const rawDisc = bulkMaxDisc.trim();
                    const nextDisc =
                      rawDisc === ''
                        ? undefined
                        : Math.min(nextMrp, Math.max(0, Number(rawDisc) || 0));
                    setGroupRows((prev) =>
                      prev.map((row) => ({
                        ...row,
                        cost: nextCost,
                        mrp: nextMrp,
                        maxDiscount: nextDisc,
                      })),
                    );
                  }}
                >
                  Apply to all sizes
                </Button>
              </div>
              <div className="edit-group-table-wrap">
                <table className="edit-group-table">
                  <thead>
                    <tr>
                      <th>Sl No</th>
                      <th>Size</th>
                      <th>Colour</th>
                      <th>Purchase (₹)</th>
                      <th>MRP (₹)</th>
                      <th>Max Disc (₹)</th>
                      <th>Quantity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="muted">
                          <b>{idx + 1}</b>
                        </td>
                        <td>
                          <input
                            type="text"
                            required
                            aria-label={`Size for variant ${idx + 1}`}
                            value={row.size}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, size: val } : x,
                                ),
                              );
                              setProductError('');
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="Optional"
                            aria-label={`Colour for size ${row.size}`}
                            value={row.color}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, color: val } : x,
                                ),
                              );
                              setProductError('');
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`Purchase price for size ${row.size}`}
                            value={row.cost}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, cost: val } : x,
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`MRP for size ${row.size}`}
                            value={row.mrp}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, mrp: val } : x,
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            aria-label={`Max discount for size ${row.size}`}
                            value={row.maxDiscount ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        maxDiscount:
                                          raw === ''
                                            ? undefined
                                            : Math.max(0, Number(raw) || 0),
                                      }
                                    : x,
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`Quantity for size ${row.size}`}
                            value={row.stock}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0),
                              );
                              setGroupRows((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, stock: val } : x,
                                ),
                              );
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="info-note">
                Editing <b>{groupRows.length} sizes</b> · Total stock:{' '}
                <b>
                  {groupRows.reduce((sum, r) => sum + (Number(r.stock) || 0), 0)} pcs
                </b>
              </div>
            </div>
            {productError && (
              <div className="form-inline-error" style={{ gridColumn: '1 / -1' }}>
                {productError}
              </div>
            )}
          </>
        )}
        {kind === 'customer' && (
          <>
            {field(
              'phone',
              'Mobile number *',
              'tel',
              '',
              true,
              'Enter 10-digit mobile number',
            )}
            {field(
              'name',
              'Customer name (optional)',
              'text',
              '',
              false,
              'Optional (defaults to mobile number)',
            )}
            {field('email', 'Email (optional)', 'email', '', false, 'Optional')}
            {field(
              'address',
              'Address (optional)',
              'text',
              '',
              false,
              'Optional',
            )}
          </>
        )}
        {kind === 'supplier' && (
          <>
            {field('name', 'Name')}
            {field('phone', 'Mobile number', 'tel')}
            {field('company', 'Company')}
            {field('address', 'Address', 'text', '', false)}
          </>
        )}
        {kind === 'staff' && (
          <>
            {field('name', 'Staff full name')}
            {field(
              'code',
              'Staff code',
              'text',
              `STAFF-${String(db.staff.length + 1).padStart(3, '0')}`,
            )}
            {field('phone', 'Mobile number', 'tel')}
            <label className="check-label">
              <input
                name="active"
                type="checkbox"
                defaultChecked={value?.active ?? true}
              />{' '}
              Staff account active
            </label>
          </>
        )}
        {kind === 'expense' && (
          <>
            {field('name', 'Description')}
            {select('category', 'Category', [
              'Shop rent',
              'Electricity',
              'Staff salary',
              'Transportation',
              'Packaging',
              'Marketing',
              'Maintenance',
              'Other expenses',
            ])}
            {field('amount', 'Amount (₹)', 'number')}
            {field(
              'date',
              'Date',
              'date',
              new Date().toISOString().slice(0, 10),
            )}
          </>
        )}
        {kind === 'stock' && (
          <>
            <div className="info-note">
              {value.name} · {value.size}
              <br />
              Current stock: {value.stock}
            </div>
            <label>
              Quantity change
              <input
                name="quantity"
                type="number"
                step="1"
                required
                defaultValue="1"
              />
            </label>
            {select('reason', 'Reason', [
              'Stock addition',
              'Stock correction',
              'Damaged stock',
            ])}
          </>
        )}
        {kind === 'purchase' && (
          <>
            {!purchaseGroups.length ? (
              <div className="info-note" style={{ gridColumn: '1 / -1' }}>
                No products in catalog yet. Add a product first before recording
                a purchase entry.
              </div>
            ) : (
              <>
                <label style={{ gridColumn: '1 / -1' }}>
                  Select product
                  <select
                    name="productGroup"
                    value={selectedPurchaseGroup?.key ?? ''}
                    onChange={(e) => {
                      if (Object.values(purchaseQtyById).some(q => q > 0) && !e.currentTarget.form?.reportValidity()) return;
                      selectPurchaseProduct(e.target.value);
                    }}
                  >
                    <option value="">Choose another product to add...</option>
                    {purchaseGroups.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.name} ({g.variants.length}{' '}
                        {g.variants.length === 1 ? 'size' : 'sizes'} · Stock{' '}
                        {g.totalStock})
                      </option>
                    ))}
                  </select>
                </label>

                {selectedPurchaseGroup && (
                  <div className="multi-size-box">
                    <div className="multi-purchase-head">
                      <div>
                        <strong>Size-wise Purchase Quantities</strong>
                        <small>
                          Enter quantity for the sizes you purchased (leave 0 for
                          unpurchased sizes)
                        </small>
                      </div>
                      <div className="multi-purchase-quick">
                        <button
                          type="button"
                          className="btn outline"
                          onClick={() => {
                            const next: Record<string, number> = {};
                            selectedPurchaseGroup.variants.forEach((v) => {
                              next[v.id] = 5;
                            });
                            setPurchaseQtyById(next);
                            setPurchaseError('');
                          }}
                        >
                          Fill 5 each
                        </button>
                        <button
                          type="button"
                          className="btn outline"
                          onClick={() => {
                            setPurchaseQtyById({});
                            setPurchaseError('');
                          }}
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="table-scroll">
                      <table className="data-table size-subtable purchase-size-table">
                        <thead>
                          <tr>
                            <th>Size</th>
                            <th>SKU</th>
                            <th>Stock</th>
                            <th>New Quantity</th>
                            <th>Current Stock</th>
                            <th>Line Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedPurchaseGroup.variants.map((v) => {
                            const q = purchaseQtyById[v.id] ?? 0;
                            const unit = Math.max(
                              0,
                              Number(purchaseUnitPrice) || 0,
                            );
                            const taxPct = Math.max(0, Number(purchaseTax) || 0);
                            const lineAmt = q * unit * (1 + taxPct / 100);
                            return (
                              <tr
                                key={v.id}
                                className={q > 0 ? 'selected-group-row' : ''}
                              >
                                <td>
                                  <span className="size-badge">
                                    {v.size || 'Std'}
                                  </span>
                                  {v.color ? (
                                    <span className="muted-inline">
                                      {' '}
                                      · {v.color}
                                    </span>
                                  ) : null}
                                </td>
                                <td className="mono">{v.sku}</td>
                                <td>
                                  <span
                                    className={`badge stock-badge ${v.stock <= v.min ? 'amber' : ''}`}
                                  >
                                    {v.stock}
                                  </span>
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    aria-label={`New quantity for size ${v.size || 'Std'}`}
                                    value={q === 0 ? '' : q}
                                    placeholder="0"
                                    onChange={(e) => {
                                      const val = Math.max(
                                        0,
                                        Math.floor(Number(e.target.value) || 0),
                                      );
                                      setPurchaseQtyById((prev) => ({
                                        ...prev,
                                        [v.id]: val,
                                      }));
                                      setPurchaseError('');
                                    }}
                                  />
                                </td>
                                <td className="purchase-result-stock" aria-label={`Current stock for size ${v.size || 'Std'}: ${v.stock + q}`}>
                                  <strong>{v.stock + q}</strong>
                                  <small>{v.stock} + {q} = {v.stock + q}</small>
                                </td>
                                <td>
                                  <strong>{money(lineAmt)}</strong>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <label key="date">
                  Purchase date
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={new Date().toISOString().slice(0, 10)}
                  />
                </label>
                <label key="supplier">
                  Supplier (optional)
                  <select name="supplier" defaultValue="">
                    <option value="">Optional (None)</option>
                    {db.suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label key="price">
                  Purchase price per piece (₹)
                  <input
                    name="price"
                    type="number"
                    min="0"
                    step="any"
                    required
                    disabled={!selectedPurchaseGroup}
                    value={purchaseUnitPrice}
                    onChange={(e) => setPurchaseUnitPrice(e.target.value)}
                  />
                </label>
                <label key="tax">
                  Tax (%) (optional)
                  <input
                    name="tax"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    disabled={!selectedPurchaseGroup}
                    value={purchaseTax}
                    onChange={(e) => setPurchaseTax(e.target.value)}
                  />
                </label>
                <label className="check-label">
                  <input name="unpaid" type="checkbox" /> Purchase is unpaid
                </label>
                <div className="purchase-batch-add">
                  <Button type="button" variant="outline" onClick={e => { if (e.currentTarget.form?.reportValidity()) addPurchaseProduct(); }} disabled={!selectedPurchaseGroup}>
                    <Plus size={17}/> {purchaseDrafts.some(draft => draft.groupKey === purchaseGroupKey) ? 'Update product in purchase list' : 'Add product to purchase list'}
                  </Button>
                  <p>Select another product after adding. Nothing is saved to stock until you finish the whole purchase.</p>
                </div>
                {(() => {
                  if (!selectedPurchaseGroup) return null;
                  const totalQty = (selectedPurchaseGroup?.variants ?? []).reduce(
                    (s, v) => s + (purchaseQtyById[v.id] ?? 0),
                    0,
                  );
                  const unit = Math.max(0, Number(purchaseUnitPrice) || 0);
                  const taxPct = Math.max(0, Number(purchaseTax) || 0);
                  const totalAmt = totalQty * unit * (1 + taxPct / 100);
                  return (
                    <div className="info-note" style={{ gridColumn: '1 / -1' }}>
                      Current product · Selected sizes:{' '}
                      <b>
                        {
                          (selectedPurchaseGroup?.variants ?? []).filter(
                            (v) => (purchaseQtyById[v.id] ?? 0) > 0,
                          ).length
                        }
                      </b>{' '}
                      · Total Qty: <b>{totalQty}</b> · Estimated Total:{' '}
                      <b>{money(totalAmt)}</b>
                    </div>
                  );
                })()}
                <section className="purchase-batch-list" aria-label="Products in this purchase">
                  <div className="purchase-batch-title"><strong>Products in this purchase</strong><span>{effectivePurchaseDrafts.length} {effectivePurchaseDrafts.length === 1 ? 'product' : 'products'} · {purchaseLabelCount} {purchaseLabelCount === 1 ? 'piece' : 'pieces'}</span></div>
                  {!effectivePurchaseDrafts.length && <p className="muted">Enter size quantities, then add products to build one purchase and one QR print batch.</p>}
                  {effectivePurchaseDrafts.map(draft => {
                    const group = purchaseGroups.find(group => group.key === draft.groupKey);
                    const rows = batchPreviewItems.filter(item => draft.quantities[item.productId]);
                    const pieces = rows.reduce((sum, item) => sum + item.quantity, 0);
                    return <article className="purchase-batch-row" key={draft.groupKey}>
                      <div><b>{group?.name ?? 'Product'}</b><small>{group?.variants[0]?.color || ''} · {money(draft.price)} / piece · Tax {draft.tax}%</small><div className="purchase-batch-sizes">{rows.map(item => <span className="badge" key={item.productId}>{item.size || 'Std'} × {item.quantity}</span>)}</div></div>
                      <div className="purchase-batch-row-total"><b>{money(rows.reduce((sum, item) => sum + item.quantity * item.price * (1 + item.tax / 100), 0))}</b><small>{pieces} pieces{draft.groupKey === purchaseGroupKey ? ' · editing' : ''}</small></div>
                      <div className="purchase-batch-actions"><button type="button" className="icon-btn" aria-label={`Edit ${group?.name ?? 'product'} in purchase`} onClick={() => selectPurchaseProduct(draft.groupKey)}><Pencil size={17}/></button><button type="button" className="icon-btn" aria-label={`Remove ${group?.name ?? 'product'} from purchase`} onClick={() => {const next = effectivePurchaseDrafts.filter(item => item.groupKey !== draft.groupKey);if(draft.groupKey === purchaseGroupKey)selectPurchaseProduct('', next);else setPurchaseDrafts(next);}}><Trash2 size={17}/></button></div>
                    </article>;
                  })}
                  <div className="purchase-batch-summary"><span>Total purchase ({purchaseLabelCount} pieces)</span><strong>{money(purchaseBatchAmount)}</strong></div>
                  <p className="muted">The final save includes the quantities currently entered above. All products share the purchase date, supplier and payment status.</p>
                </section>
                <div className="purchase-label-section">
                  <PurchaseQrPreview products={db.products} counts={purchaseLabels} shopName={db.settings.name}/>
                  <label className="check-label">
                    <input type="checkbox" checked={printPurchaseLabels} onChange={e => setPrintPurchaseLabels(e.target.checked)}/>
                    Print all products together after the final save
                  </label>
                </div>
                {purchaseError && (
                  <div
                    className="form-inline-error"
                    style={{ gridColumn: '1 / -1' }}
                  >
                    {purchaseError}
                  </div>
                )}
              </>
            )}
          </>
        )}
        {kind === 'return' && (
          <>
            <div className="multi-size-box">
              <div className="multi-purchase-head">
                <div>
                  <strong>Select Items to Return ({returnableLines.filter((r) => r.returnable > 0).length} returnable)</strong>
                  <small>
                    Tick multiple items or click Select all to return several products together
                  </small>
                </div>
                <div className="multi-purchase-quick">
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() => {
                      const next: Record<string, number> = {};
                      returnableLines.forEach((r) => {
                        if (r.returnable > 0) next[r.product.id] = r.returnable;
                      });
                      setReturnQtyById(next);
                      setReturnError('');
                    }}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() => {
                      setReturnQtyById({});
                      setReturnError('');
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="table-scroll">
                <table className="data-table size-subtable purchase-size-table">
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Sl No</th>
                      <th>Product</th>
                      <th>Size</th>
                      <th>Billed</th>
                      <th>Returnable</th>
                      <th>Return Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnableLines.map((r, idx) => {
                      const q = returnQtyById[r.product.id] ?? 0;
                      const checked = q > 0 && r.returnable > 0;
                      return (
                        <tr
                          key={r.product.id}
                          className={checked ? 'selected-group-row' : ''}
                        >
                          <td>
                            <input
                              type="checkbox"
                              disabled={r.returnable <= 0}
                              checked={checked}
                              aria-label={`Select ${r.product.name} ${r.product.size} for return`}
                              style={{ width: 16, minHeight: 16, accentColor: 'var(--accent)' }}
                              onChange={(e) => {
                                const on = e.target.checked;
                                setReturnQtyById((prev) => ({
                                  ...prev,
                                  [r.product.id]: on ? Math.min(1, r.returnable) : 0,
                                }));
                                setReturnError('');
                              }}
                            />
                          </td>
                          <td className="muted">
                            <b>{idx + 1}</b>
                          </td>
                          <td>
                            <b>{r.product.name}</b>
                            <small>
                              {r.product.sku}
                              {r.product.color ? ` · ${r.product.color}` : ''}
                            </small>
                          </td>
                          <td>
                            <span className="size-badge">
                              {r.product.size || 'Std'}
                            </span>
                          </td>
                          <td>{r.billedQty}</td>
                          <td>
                            <span
                              className={`badge stock-badge ${r.returnable === 0 ? 'neutral' : ''}`}
                            >
                              {r.returnable}
                            </span>
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max={r.returnable}
                              step="1"
                              disabled={r.returnable <= 0}
                              aria-label={`Return quantity for ${r.product.name} ${r.product.size}`}
                              value={q === 0 ? '' : q}
                              placeholder="0"
                              onChange={(e) => {
                                const val = Math.min(
                                  r.returnable,
                                  Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                );
                                setReturnQtyById((prev) => ({
                                  ...prev,
                                  [r.product.id]: val,
                                }));
                                setReturnError('');
                              }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {select('reason', 'Return reason', [
              'Size issue',
              'Defective item',
              'Changed mind',
              'Other',
            ])}
            {select('method', 'Refund method', [
              'Cash',
              'UPI',
              'Store credit',
            ])}
            <label className="check-label">
              <input name="sellable" type="checkbox" defaultChecked /> Restore
              sellable stock
            </label>
            <label>
              Exchange for (one piece)
              <select
                name="exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
              >
                <option value="">Refund only</option>
                {db.products
                  .filter((p) => p.stock > 0)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.size} · {money(p.price)}
                    </option>
                  ))}
              </select>
            </label>
            {(() => {
              const selLines = returnableLines.filter(
                (r) => (returnQtyById[r.product.id] ?? 0) > 0,
              );
              const totalRetQty = selLines.reduce(
                (s, r) => s + (returnQtyById[r.product.id] ?? 0),
                0,
              );
              return (
                <div className="info-note" style={{ gridColumn: '1 / -1' }}>
                  Selected Products: <b>{selLines.length}</b> · Total Return
                  Qty: <b>{totalRetQty} pcs</b>. Refund uses original paid total
                  with proportional discounts.
                </div>
              );
            })()}
            {returnError && (
              <div
                className="form-inline-error"
                style={{ gridColumn: '1 / -1' }}
              >
                {returnError}
              </div>
            )}
          </>
        )}
      </div>
      <Button type="submit" className={kind === 'purchase' ? 'full purchase-batch-save' : 'full'}>
        <Check size={17} />{' '}
        {kind === 'return'
          ? 'Record return / exchange'
          : kind === 'purchase' && printPurchaseLabels && purchaseLabelCount > 0
            ? `Save all products & prepare ${purchaseLabelCount} QR labels`
            : kind === 'purchase' ? 'Save all purchase products'
          : 'Save ' + (kind === 'stock' ? 'stock adjustment' : kind)}
      </Button>
    </form>
  );
}
