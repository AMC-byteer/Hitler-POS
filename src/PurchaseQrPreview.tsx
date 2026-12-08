import { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { money, type Product } from './data';
import { labelCopyCount } from './lib/purchase-labels';

export function PurchaseQrPreview({ products, counts, shopName }: {
  products: Product[]; counts: Record<string, number>; shopName: string;
}) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const selected = products.filter(product => counts[product.id] > 0);
  const skuKey = JSON.stringify(selected.map(product => [product.id, product.sku]));
  useEffect(() => {
    let active = true;
    setError(false);
    Promise.all(selected.map(async product => [product.id, await QRCode.toDataURL(product.sku, { width: 180, margin: 1 })]))
      .then(entries => { if (active) setCodes(Object.fromEntries(entries)); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [skuKey]);
  const count = labelCopyCount(counts);
  return <section className="purchase-qr-preview" aria-label="Purchase QR label preview">
    <div className="purchase-qr-heading"><QrCode size={22}/><div><strong>QR labels for this purchase</strong><p>{count ? `${count} labels ready to prepare · one per purchased piece` : 'Enter purchase quantities above to generate QR labels automatically.'}</p></div></div>
    {error && <p role="alert">QR preview could not load. Try changing the selected product again.</p>}
    <div className="purchase-qr-grid">{selected.map(product => <div className="purchase-qr-card" key={product.id}>
      {codes[product.id] ? <img src={codes[product.id]} alt={`QR for ${product.sku}`}/> : <div className="purchase-qr-placeholder">Preparing QR…</div>}
      <div><small>{shopName}</small><b>{product.name}</b><span>{product.size || 'Std'} · {product.color || 'Default'}</span><small>{product.sku}</small><b>{money(product.price)}</b><span className="badge">{counts[product.id]} {counts[product.id] === 1 ? 'label' : 'labels'}</span></div>
    </div>)}</div>
    {count > 0 && <p className="muted">Copies follow the purchase quantities for each size and colour. Existing stock is not included. Labels show the selling price.</p>}
  </section>;
}
