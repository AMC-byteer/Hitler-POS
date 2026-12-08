import { useState } from 'react';
import { Check, Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from './ui';
import { PurchaseQrPreview } from './PurchaseQrPreview';
import { purchaseLabelQuantities, labelCopyCount } from './lib/purchase-labels';
import { updatePurchaseDraft, purchaseBatchItems, type PurchaseDraft } from './lib/purchase-batch';
import {
  DEFAULT_PRODUCT_IMAGE,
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
  const [returnId, setReturnId] = useState(
    value?.items?.[0]?.product.id || '',
  );
  const [exchange, setExchange] = useState('');
  const [qty, setQty] = useState(1);
  const categoryOptions = [
    ...new Set([
      ...DEFAULT_CATEGORIES,
      ...(db.categories ?? []),
      ...db.products.map((p) => p.category).filter(Boolean),
    ]),
  ];
  const [selectedCategory, setSelectedCategory] = useState<string>(
    value?.category || categoryOptions[0],
  );
  const [customCategory, setCustomCategory] = useState('');
  const canMultiSize = kind === 'product' && !value?.id && !value?.size;
  const [multiSize, setMultiSize] = useState(false);
  const [sizeRows, setSizeRows] = useState<
    { size: string; enabled: boolean; stock: number }[]
  >([
    { size: 'S', enabled: true, stock: 5 },
    { size: 'M', enabled: true, stock: 10 },
    { size: 'L', enabled: true, stock: 10 },
    { size: 'XL', enabled: true, stock: 5 },
    { size: 'XXL', enabled: false, stock: 0 },
  ]);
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
  const [purchaseTax, setPurchaseTax] = useState<string>(() =>
    String(db.settings.gst ?? 0),
  );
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
    setPurchaseTax(String(saved?.tax ?? db.settings.gst ?? 0));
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
          data.price = data.mrp;
          data.stock = value?.id ? Math.max(0, Number(value.stock) || 0) : 0;
          data.category =
            (selectedCategory === '__custom__'
              ? customCategory
              : data.category || selectedCategory
            ).trim() || 'General';
          data.brand = String(data.brand ?? '').trim();
          data.color = String(data.color ?? '').trim();
          data.supplier = String(data.supplier ?? '').trim();
          const rawGst = String(data.gst ?? '').trim();
          data.gst = rawGst === '' ? 0 : Math.max(0, Number(rawGst));
          const rawMax = String(data.maxDiscount ?? '').trim();
          data.maxDiscount =
            rawMax === ''
              ? undefined
              : Math.min(data.mrp, Math.max(0, Number(rawMax)));
          data.image = image || db.products[0]?.image || DEFAULT_PRODUCT_IMAGE;
          if (multiSize) {
            const activeRows = sizeRows.filter(
              (r) => r.enabled && r.size.trim(),
            );
            if (!activeRows.length) return;
            const baseSku = String(data.sku || 'KYN').trim();
            const items = activeRows.map((r, i) => {
              const cleanSize = r.size.trim();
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
        if (kind === 'return') data.sellable = data.sellable === 'on';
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
            {field('name', 'Product name')}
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
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {categoryOptions.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                <option value="__custom__">+ Add new category...</option>
              </select>
              {selectedCategory === '__custom__' && (
                <input
                  name="category"
                  type="text"
                  required
                  autoFocus
                  placeholder="Enter new category name"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              )}
            </label>
            {field('brand', 'Brand (optional)', 'text', '', false, 'Optional')}
            {!multiSize && field('size', 'Size', 'text', 'M')}
            {field('color', 'Colour (optional)', 'text', '', false, 'Optional')}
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
            {field(
              'gst',
              'GST (%) (optional)',
              'number',
              '',
              false,
              `Optional (default 0%)`,
            )}
            {field('min', 'Minimum stock', 'number', 5)}
            {canMultiSize && (
              <div className="multi-size-box">
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={multiSize}
                    onChange={(e) => setMultiSize(e.target.checked)}
                  />
                  <b>Add multiple sizes at once (e.g. S, M, L, XL)</b>
                </label>
                {multiSize && (
                  <>
                    <div className="multi-size-grid">
                      {sizeRows.map((row, idx) => (
                        <div
                          key={row.size}
                          className={`multi-size-row ${row.enabled ? 'active' : ''}`}
                        >
                          <label className="check-label">
                            <input
                              type="checkbox"
                              checked={row.enabled}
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
                          </label>
                        </div>
                      ))}
                    </div>
                    <small className="muted">
                      Stock starts at 0 for each size — add stock via Purchase Entries or Inventory.
                    </small>
                    <div className="multi-size-add">
                      <input
                        type="text"
                        placeholder="Custom size (e.g. 32 or 3XL)"
                        value={newSizeLabel}
                        onChange={(e) => setNewSizeLabel(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const s = newSizeLabel.trim();
                          if (!s) return;
                          if (
                            sizeRows.some(
                              (r) => r.size.toLowerCase() === s.toLowerCase(),
                            )
                          ) {
                            setSizeRows((prev) =>
                              prev.map((r) =>
                                r.size.toLowerCase() === s.toLowerCase()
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
          </>
        )}
        {(kind === 'customer' || kind === 'supplier') && (
          <>
            {field('name', 'Name')}
            {field('phone', 'Mobile number', 'tel')}
            {kind === 'customer'
              ? field('email', 'Email', 'email', '', false)
              : field('company', 'Company')}
            {field('address', 'Address', 'text', '', false)}
            {kind === 'supplier' && field('gstin', 'GSTIN', 'text', '', false)}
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
            <label>
              Return product
              <select
                name="product"
                value={returnId}
                onChange={(e) => setReturnId(e.target.value)}
              >
                {value.items.map((l: Line) => (
                  <option key={l.product.id} value={l.product.id}>
                    {l.product.name} · {l.product.size} (
                    {l.qty - (value.returned?.[l.product.id] || 0)} returnable)
                  </option>
                ))}
              </select>
            </label>
            <label>
              Return quantity
              <input
                name="qty"
                type="number"
                min="1"
                step="1"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                max={
                  (value.items.find((l: Line) => l.product.id === returnId)
                    ?.qty || 0) - (value.returned?.[returnId] || 0)
                }
                required
              />
            </label>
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
            <div className="info-note">
              Refund uses the original paid total with proportional discounts
              and GST. Exchange differences are recorded for manual settlement.
            </div>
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
