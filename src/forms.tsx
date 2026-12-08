import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from './ui';
import { DEFAULT_PRODUCT_IMAGE, money, type State, type Line } from './data';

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
        }
        if (kind === 'purchase') data.unpaid = data.unpaid === 'on';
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
            {field('size', 'Size', 'text', 'M')}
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
            {field('stock', 'Stock quantity', 'number', 10)}
            {field('min', 'Minimum stock', 'number', 5)}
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
            <label>
              Product
              <select name="product">
                {db.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.size} · {p.sku}
                  </option>
                ))}
              </select>
            </label>
            {select(
              'supplier',
              'Supplier',
              db.suppliers.length
                ? db.suppliers.map((s) => s.name)
                : ['Direct / In-house'],
            )}
            <label>
              Quantity
              <input
                name="quantity"
                type="number"
                min="1"
                step="1"
                required
                defaultValue="1"
              />
            </label>
            {field('price', 'Purchase price per piece (₹)', 'number', 500)}
            {field('tax', 'Tax (%)', 'number', db.settings.gst)}
            <label className="check-label">
              <input name="unpaid" type="checkbox" /> Purchase is unpaid
            </label>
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
      <Button type="submit" className="full">
        <Check size={17} />{' '}
        {kind === 'return'
          ? 'Record return / exchange'
          : 'Save ' + (kind === 'stock' ? 'stock adjustment' : kind)}
      </Button>
    </form>
  );
}
