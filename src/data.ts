export type Product = {
  id: string;
  name: string;
  category: string;
  brand: string;
  size: string;
  color: string;
  price: number;
  cost: number;
  mrp: number;
  maxDiscount?: number;
  gst: number;
  stock: number;
  min: number;
  sku: string;
  image: string;
  supplier: string;
  hsn: string;
};
export type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
};
export type Line = { id?: string; product: Product; qty: number; discount: number };
export type Sale = {
  id: string;
  date: string;
  customer: string;
  customerPhone?: string;
  items: Line[];
  mrpTotal?: number;
  subtotal: number;
  discount: number;
  afterDiscount?: number;
  tax: number;
  total: number;
  payment: string;
  cashier: string;
  staffId?: string;
  returned?: Record<string, number>;
};
export type Role = 'Owner' | 'Staff';
export type OwnerAccount = {
  id: string;
  name: string;
  storeName: string;
  email: string;
  phone: string;
  password: string;
};
export type StaffMember = {
  id: string;
  name: string;
  code: string;
  phone: string;
  active: boolean;
  faceEnrolled: boolean;
  credentialId?: string;
  enrolledMode?: 'webauthn' | 'demo';
};
export type AttendanceSession = {
  id: string;
  staffId: string;
  staffName: string;
  checkIn: string;
  checkOut: string | null;
  expiresAt: string;
  source: 'face-id' | 're-checkin' | 'manual';
};
export type Settings = {
  name: string;
  address: string;
  phone: string;
  gstin: string;
  prefix: string;
  gst: number;
  inclusive: boolean;
  upi: string;
  accent: string;
  theme: string;
  policy: string;
  logo: string;
  printer: string;
  currency: string;
  ownerSecretCode?: string;
  dailyStaffCode?: string;
  dailyStaffCodeDate?: string;
};
export type StaffCollection = {
  id: string;
  collectedAt: string;
  collectedBy: string;
  paymentMode: 'All' | 'Cash' | 'UPI' | 'Other';
  amount: number;
  saleIds: string[];
  note?: string;
};
export type State = {
  products: Product[];
  customers: Customer[];
  suppliers: any[];
  sales: Sale[];
  expenses: any[];
  movements: any[];
  purchases: any[];
  returns: any[];
  held: { id: string; items: Line[]; customer: string }[];
  staffCollections?: StaffCollection[];
  owners: OwnerAccount[];
  staff: StaffMember[];
  attendance: AttendanceSession[];
  categories?: string[];
  settings: Settings;
  sequence: number;
};

export const FACE_ID_EXPIRY_MS = 5 * 60 * 60 * 1000;

export const DEFAULT_PRODUCT_IMAGE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" rx="16" fill="#f1f5f3"/><path d="M88 64l18-14h28l18 14 26 24-18 22-14-12v86H94v-86l-14 12-18-22z" fill="#d7e8df" stroke="#059669" stroke-width="4" stroke-linejoin="round"/></svg>',
  );

export function seed(): State {
  return {
    products: [],
    customers: [],
    suppliers: [],
    sales: [],
    expenses: [],
    movements: [],
    purchases: [],
    returns: [],
    held: [],
    staffCollections: [],
    owners: [],
    staff: [],
    attendance: [],
    categories: [],
    sequence: 1001,
    settings: {
      name: 'Kyntrix POS',
      address: '',
      phone: '',
      gstin: '',
      prefix: 'INV',
      gst: 0,
      inclusive: true,
      upi: '',
      accent: '#059669',
      theme: 'light',
      policy: 'Returns accepted within 7 days with original tags and invoice.',
      logo: '',
      printer: '80mm',
      currency: 'INR',
      ownerSecretCode: '',
      dailyStaffCode: '',
      dailyStaffCodeDate: '',
    },
  };
}

export function load(): State {
  const base = seed();
  try {
    localStorage.removeItem('urban-pos-v1');
    localStorage.removeItem('urban-pos-v2');
    const v = localStorage.getItem('urban-pos-v3');
    if (!v) return base;
    const parsed = JSON.parse(v);
    const products = Array.isArray(parsed.products)
      ? parsed.products.map((p: Product) => {
          const tagPrice = Math.max(p.mrp || 0, p.price || 0);
          return {
            ...p,
            mrp: tagPrice,
            price: tagPrice,
            image: p.image || DEFAULT_PRODUCT_IMAGE,
          };
        })
      : base.products;
    return {
      ...base,
      ...parsed,
      products,
      owners: Array.isArray(parsed.owners) ? parsed.owners : base.owners,
      staff: Array.isArray(parsed.staff) ? parsed.staff : base.staff,
      attendance: Array.isArray(parsed.attendance)
        ? parsed.attendance
        : base.attendance,
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return base;
  }
}

export function lineAmounts(line: Line) {
  const unitMrp = Math.max(line.product.mrp || line.product.price, line.product.price);
  const mrp = unitMrp * line.qty;
  const afterDiscount = Math.max(0, (line.product.price - line.discount) * line.qty);
  const discount = Math.max(0, mrp - afterDiscount);
  return { mrp, discount, afterDiscount };
}

export function maxLineUnitDiscount(product: Product): number {
  const base = Math.max(0, product.price || product.mrp || 0);
  if (
    product.maxDiscount !== undefined &&
    product.maxDiscount !== null &&
    Number.isFinite(Number(product.maxDiscount))
  ) {
    return Math.min(base, Math.max(0, Number(product.maxDiscount)));
  }
  return base;
}

export function validateStaffDiscount(
  items: Line[],
  billDiscountAmount: number,
): {
  allowed: boolean;
  maxAllowed: number;
  requested: number;
  warning?: string;
} {
  let maxAllowed = 0;
  let totalItemDiscount = 0;
  for (const l of items) {
    const unitCap = maxLineUnitDiscount(l.product);
    maxAllowed += unitCap * l.qty;
    totalItemDiscount += Math.max(0, l.discount) * l.qty;
    if (
      l.product.maxDiscount !== undefined &&
      l.product.maxDiscount !== null &&
      Number.isFinite(Number(l.product.maxDiscount)) &&
      l.discount > unitCap
    ) {
      return {
        allowed: false,
        maxAllowed: Math.round(maxAllowed * 100) / 100,
        requested: Math.round(l.discount * 100) / 100,
        warning: `Not allowed: ₹${l.discount} discount exceeds maximum limit (₹${unitCap}/pc) for ${l.product.name}.`,
      };
    }
  }
  const requested =
    Math.round((totalItemDiscount + Math.max(0, billDiscountAmount)) * 100) / 100;
  const maxRounded = Math.round(maxAllowed * 100) / 100;
  if (requested > maxRounded + 0.001) {
    return {
      allowed: false,
      maxAllowed: maxRounded,
      requested,
      warning: `Not allowed: ₹${requested} discount exceeds Owner's maximum limit of ₹${maxRounded}.`,
    };
  }
  return {
    allowed: true,
    maxAllowed: maxRounded,
    requested,
  };
}

export function totals(items: Line[], discount: number, inclusive: boolean) {
  const mrpTotal = items.reduce(
    (s, l) => s + Math.max(l.product.mrp || l.product.price, l.product.price) * l.qty,
    0,
  );
  const subtotal = items.reduce((s, l) => s + l.product.price * l.qty, 0);
  const productDiscount = items.reduce((s, l) => s + l.discount * l.qty, 0);
  const net = Math.max(
    0,
    subtotal - productDiscount - Math.min(discount, subtotal - productDiscount),
  );
  const totalDiscount = Math.max(0, mrpTotal - net);
  const tax = items.reduce((s, l) => {
    const amount = (l.product.price - l.discount) * l.qty;
    const adjusted =
      subtotal - productDiscount ? (amount * net) / (subtotal - productDiscount) : 0;
    return (
      s +
      (inclusive
        ? adjusted - adjusted / (1 + l.product.gst / 100)
        : (adjusted * l.product.gst) / 100)
    );
  }, 0);
  return {
    mrpTotal,
    subtotal,
    productDiscount,
    totalDiscount,
    afterDiscount: net,
    tax: Math.round(tax * 100) / 100,
    net,
    total: Math.round(inclusive ? net : net + tax),
  };
}

export type EffectiveSaleLine = {
  line: Line;
  netQty: number;
  returnedQty: number;
};

/**
 * Compute net kept quantities on a sale after deducting any returned items in `sale.returned`.
 */
export function effectiveSaleLines(sale: Sale): {
  lines: EffectiveSaleLine[];
  totalSoldQty: number;
  totalReturnedQty: number;
  netQty: number;
  returnStatus: 'none' | 'partial' | 'full';
} {
  const pool: Record<string, number> = {};
  for (const [k, v] of Object.entries(sale.returned ?? {})) {
    const qty = Math.max(0, Number(v) || 0);
    if (qty > 0) pool[k] = qty;
  }

  let totalSoldQty = 0;
  let totalReturnedQty = 0;
  const lines: EffectiveSaleLine[] = sale.items.map((line) => {
    const sold = Math.max(0, Number(line.qty) || 0);
    totalSoldQty += sold;
    const key = (pool[line.product.id] ?? 0) > 0 ? line.product.id : line.product.name;
    const avail = pool[key] ?? 0;
    const ret = Math.min(sold, avail);
    if (ret > 0) pool[key] = avail - ret;
    totalReturnedQty += ret;
    return { line, netQty: sold - ret, returnedQty: ret };
  });

  if (!sale.items.length) {
    const orphanReturned = Object.values(pool).reduce((sum, n) => sum + n, 0);
    if (orphanReturned > 0) {
      return {
        lines: [],
        totalSoldQty: orphanReturned,
        totalReturnedQty: orphanReturned,
        netQty: 0,
        returnStatus: 'full',
      };
    }
  }

  const netQty = Math.max(0, totalSoldQty - totalReturnedQty);
  const returnStatus =
    totalReturnedQty === 0
      ? 'none'
      : netQty === 0
        ? 'full'
        : 'partial';
  return { lines, totalSoldQty, totalReturnedQty, netQty, returnStatus };
}

export function saleAmounts(sale: Sale, products?: Product[]) {
  const prodCostById = products
    ? new Map(products.map((p) => [p.id, p.cost ?? 0]))
    : null;
  const origMrp =
    sale.mrpTotal ??
    sale.items.reduce(
      (a, l) => a + Math.max(l.product.mrp || l.product.price, l.product.price) * l.qty,
      0,
    );
  const origLineAfterSum = sale.items.reduce(
    (a, l) => a + Math.max(0, l.product.price - l.discount) * l.qty,
    0,
  );
  const origAfterDiscount =
    sale.afterDiscount ??
    Math.max(
      0,
      origLineAfterSum -
        Math.max(
          0,
          sale.discount -
            sale.items.reduce((a, l) => a + l.discount * l.qty, 0),
        ),
    );

  const eff = effectiveSaleLines(sale);
  if (eff.returnStatus === 'full') {
    return {
      mrp: 0,
      discount: 0,
      afterDiscount: 0,
      purchasePrice: 0,
      profitAmount: 0,
      tax: 0,
      payable: 0,
    };
  }

  const netPurchasePrice = Math.round(
    eff.lines.reduce((sum, { line: l, netQty }) => {
      if (!netQty) return sum;
      const unitCost =
        (l.product.cost ?? 0) > 0
          ? l.product.cost
          : (prodCostById?.get(l.product.id) ?? l.product.cost ?? 0);
      return sum + unitCost * netQty;
    }, 0),
  );

  if (eff.returnStatus === 'none') {
    const discount = Math.max(0, origMrp - origAfterDiscount);
    const profitAmount = Math.round(origAfterDiscount - netPurchasePrice);
    return {
      mrp: origMrp,
      discount,
      afterDiscount: origAfterDiscount,
      purchasePrice: netPurchasePrice,
      profitAmount,
      tax: sale.tax,
      payable: sale.total,
    };
  }

  const netMrp = Math.round(
    eff.lines.reduce(
      (sum, { line: l, netQty }) =>
        sum + Math.max(l.product.mrp || l.product.price, l.product.price) * netQty,
      0,
    ),
  );
  const netLineAfterSum = eff.lines.reduce(
    (sum, { line: l, netQty }) =>
      sum + Math.max(0, l.product.price - l.discount) * netQty,
    0,
  );
  const ratio =
    origLineAfterSum > 0
      ? netLineAfterSum / origLineAfterSum
      : eff.totalSoldQty > 0
        ? eff.netQty / eff.totalSoldQty
        : 0;
  const afterDiscount = Math.round(origAfterDiscount * ratio);
  const discount = Math.max(0, netMrp - afterDiscount);
  const profitAmount = Math.round(afterDiscount - netPurchasePrice);
  const tax = Math.round(sale.tax * ratio * 100) / 100;
  const payable = Math.round(sale.total * ratio);
  return {
    mrp: netMrp,
    discount,
    afterDiscount,
    purchasePrice: netPurchasePrice,
    profitAmount,
    tax,
    payable,
  };
}

export type SalesPaymentCollectionSummary = {
  upiAmount: number;
  upiCount: number;
  cashAmount: number;
  cashCount: number;
  otherAmount: number;
  otherCount: number;
  totalAmount: number;
  staffPendingCash: number;
  staffPendingUpi: number;
  staffPendingOther: number;
  staffPendingTotal: number;
  staffPendingCount: number;
  staffCollectedTotal: number;
  staffCollectedCount: number;
  pendingAllSaleIds: string[];
  pendingCashSaleIds: string[];
  pendingUpiSaleIds: string[];
  collectedSaleIds: Set<string>;
  collectedInViewSaleIds: string[];
  staffSaleIds: Set<string>;
};

export function splitSalePaymentBreakdown(
  payment: string,
  afterDiscount: number,
): { upi: number; cash: number; other: number } {
  const amt = Math.max(0, Number(afterDiscount) || 0);
  const p = String(payment || '').trim();
  if (p === 'UPI') return { upi: amt, cash: 0, other: 0 };
  if (p === 'Cash') return { upi: 0, cash: amt, other: 0 };
  if (p.startsWith('Split')) {
    const m = p.match(/cash\s+[^\d]*([\d,]+(?:\.\d+)?)/i);
    const cashPart = Math.min(
      amt,
      Math.max(0, Number((m?.[1] || '0').replace(/,/g, '')) || 0),
    );
    return { upi: Math.max(0, amt - cashPart), cash: cashPart, other: 0 };
  }
  return { upi: 0, cash: 0, other: amt };
}

export function summarizeSalesCollection(
  sales: Sale[],
  products: Product[],
  staffCollections: StaffCollection[] = [],
  staffMembers: StaffMember[] = [],
  owners: OwnerAccount[] = [],
): SalesPaymentCollectionSummary {
  const collectedSaleIds = new Set<string>();
  for (const col of staffCollections) {
    for (const sid of col.saleIds ?? []) collectedSaleIds.add(sid);
  }
  const staffNames = new Set(
    staffMembers.map((st) => st.name.trim().toLowerCase()).filter(Boolean),
  );
  const ownerNames = new Set(
    owners.map((o) => o.name.trim().toLowerCase()).filter(Boolean),
  );
  ownerNames.add('store owner');
  ownerNames.add('owner');

  const staffSaleIds = new Set<string>();
  const pendingAllSaleIds: string[] = [];
  const pendingCashSaleIds: string[] = [];
  const pendingUpiSaleIds: string[] = [];
  const collectedInViewSaleIds: string[] = [];

  let upiAmount = 0;
  let upiCount = 0;
  let cashAmount = 0;
  let cashCount = 0;
  let otherAmount = 0;
  let otherCount = 0;
  let staffPendingCash = 0;
  let staffPendingUpi = 0;
  let staffPendingOther = 0;
  let staffPendingCount = 0;
  let staffCollectedTotal = 0;
  let staffCollectedCount = 0;

  for (const s of sales) {
    const a = saleAmounts(s, products);
    const amt = Math.max(0, a.afterDiscount);
    if (amt <= 0) continue;
    const parts = splitSalePaymentBreakdown(s.payment, amt);
    if (parts.upi > 0) {
      upiAmount += parts.upi;
      upiCount += 1;
    }
    if (parts.cash > 0) {
      cashAmount += parts.cash;
      cashCount += 1;
    }
    if (parts.other > 0) {
      otherAmount += parts.other;
      otherCount += 1;
    }

    const cashierKey = String(s.cashier || '').trim().toLowerCase();
    const isStaffHandled =
      Boolean(s.staffId) ||
      (cashierKey !== '' && staffNames.has(cashierKey)) ||
      (cashierKey !== '' && !ownerNames.has(cashierKey));

    if (isStaffHandled) {
      staffSaleIds.add(s.id);
      if (collectedSaleIds.has(s.id)) {
        staffCollectedTotal += amt;
        staffCollectedCount += 1;
        collectedInViewSaleIds.push(s.id);
      } else {
        staffPendingCash += parts.cash;
        staffPendingUpi += parts.upi;
        staffPendingOther += parts.other;
        staffPendingCount += 1;
        pendingAllSaleIds.push(s.id);
        if (parts.cash > 0) pendingCashSaleIds.push(s.id);
        if (parts.upi > 0 && parts.cash === 0) pendingUpiSaleIds.push(s.id);
      }
    }
  }

  return {
    upiAmount,
    upiCount,
    cashAmount,
    cashCount,
    otherAmount,
    otherCount,
    totalAmount: upiAmount + cashAmount + otherAmount,
    staffPendingCash,
    staffPendingUpi,
    staffPendingOther,
    staffPendingTotal: staffPendingCash + staffPendingUpi + staffPendingOther,
    staffPendingCount,
    staffCollectedTotal,
    staffCollectedCount,
    pendingAllSaleIds,
    pendingCashSaleIds,
    pendingUpiSaleIds,
    collectedSaleIds,
    collectedInViewSaleIds,
    staffSaleIds,
  };
}

export function revertStaffCollectionsForSales(
  staffCollections: StaffCollection[],
  revertSaleIds: string[],
  saleAmountLookup?: (saleId: string) => number,
): StaffCollection[] {
  const removeSet = new Set(revertSaleIds);
  if (!removeSet.size) return staffCollections;
  const next: StaffCollection[] = [];
  for (const col of staffCollections) {
    const remainingIds = (col.saleIds ?? []).filter((id) => !removeSet.has(id));
    if (!remainingIds.length) continue;
    const nextAmount = saleAmountLookup
      ? remainingIds.reduce((sum, id) => sum + Math.max(0, saleAmountLookup(id) || 0), 0)
      : col.amount;
    next.push({
      ...col,
      saleIds: remainingIds,
      amount: nextAmount,
    });
  }
  return next;
}

export type UncollectedStaffDay = {
  dateKey: string;
  label: string;
  cashAmount: number;
  upiAmount: number;
  otherAmount: number;
  totalAmount: number;
  saleIds: string[];
  cashSaleIds: string[];
  upiSaleIds: string[];
  billCount: number;
};

export function toLocalCalendarDateKey(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatCalendarDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return y && m && d ? `${d}/${m}/${y}` : dateKey;
}

export function findPriorUncollectedStaffDays(
  sales: Sale[],
  products: Product[],
  staffCollections: StaffCollection[] = [],
  staffMembers: StaffMember[] = [],
  owners: OwnerAccount[] = [],
  cutoffDateKey: string,
): UncollectedStaffDay[] {
  if (!cutoffDateKey) return [];
  const collectedSaleIds = new Set<string>();
  for (const col of staffCollections) {
    for (const sid of col.saleIds ?? []) collectedSaleIds.add(sid);
  }
  const staffNames = new Set(
    staffMembers.map((st) => st.name.trim().toLowerCase()).filter(Boolean),
  );
  const ownerNames = new Set(
    owners.map((o) => o.name.trim().toLowerCase()).filter(Boolean),
  );
  ownerNames.add('store owner');
  ownerNames.add('owner');

  const byDate = new Map<string, UncollectedStaffDay>();
  for (const s of sales) {
    const dk = toLocalCalendarDateKey(s.date);
    if (!dk || dk >= cutoffDateKey) continue;
    const amt = Math.max(0, saleAmounts(s, products).afterDiscount);
    if (amt <= 0 || collectedSaleIds.has(s.id)) continue;

    const cashierKey = String(s.cashier || '').trim().toLowerCase();
    const isStaffHandled =
      Boolean(s.staffId) ||
      (cashierKey !== '' && staffNames.has(cashierKey)) ||
      (cashierKey !== '' && !ownerNames.has(cashierKey));
    if (!isStaffHandled) continue;

    const parts = splitSalePaymentBreakdown(s.payment, amt);
    let bucket = byDate.get(dk);
    if (!bucket) {
      bucket = {
        dateKey: dk,
        label: formatCalendarDateLabel(dk),
        cashAmount: 0,
        upiAmount: 0,
        otherAmount: 0,
        totalAmount: 0,
        saleIds: [],
        cashSaleIds: [],
        upiSaleIds: [],
        billCount: 0,
      };
      byDate.set(dk, bucket);
    }
    bucket.cashAmount += parts.cash;
    bucket.upiAmount += parts.upi;
    bucket.otherAmount += parts.other;
    bucket.totalAmount += amt;
    bucket.billCount += 1;
    bucket.saleIds.push(s.id);
    if (parts.cash > 0) bucket.cashSaleIds.push(s.id);
    if (parts.upi > 0 && parts.cash === 0) bucket.upiSaleIds.push(s.id);
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey),
  );
}

export type ItemSalesReportRow = {
  id: string;
  name: string;
  sku: string;
  size: string;
  color: string;
  unitMrp: number;
  unitCost: number;
  stock: number;
  soldQty: number;
  remainingStock: number;
  mrp: number;
  discount: number;
  salePrice: number;
  purchasePrice: number;
  profitAmount: number;
};

export function buildItemSalesReport(products: Product[], sales: Sale[]) {
  const prodById = new Map(products.map((p) => [p.id, p]));
  const agg = new Map<
    string,
    { qty: number; mrp: number; salePrice: number; cost: number; fallback?: Product }
  >();
  for (const s of sales) {
    const eff = effectiveSaleLines(s);
    if (eff.returnStatus === 'full' || !eff.netQty) continue;
    const sAmt = saleAmounts(s, products);
    const keptLines = eff.lines
      .filter((x) => x.netQty > 0)
      .map((x) => ({ ...x.line, qty: x.netQty }));
    const lineAfterSum = keptLines.reduce(
      (sum, l) => sum + lineAmounts(l).afterDiscount,
      0,
    );
    for (const l of keptLines) {
      const la = lineAmounts(l);
      const allocatedSale =
        lineAfterSum > 0
          ? (sAmt.afterDiscount * la.afterDiscount) / lineAfterSum
          : 0;
      const unitCost = prodById.get(l.product.id)?.cost ?? l.product.cost ?? 0;
      const cur = agg.get(l.product.id) ?? {
        qty: 0,
        mrp: 0,
        salePrice: 0,
        cost: 0,
        fallback: l.product,
      };
      cur.qty += l.qty;
      cur.mrp += la.mrp;
      cur.salePrice += allocatedSale;
      cur.cost += unitCost * l.qty;
      agg.set(l.product.id, cur);
    }
  }
  const seen = new Set<string>();
  const rows: ItemSalesReportRow[] = [];
  for (const p of products) {
    seen.add(p.id);
    const entry = agg.get(p.id);
    const soldQty = entry?.qty ?? 0;
    const mrp = Math.round(entry?.mrp ?? 0);
    const salePrice = Math.round(entry?.salePrice ?? 0);
    const discount = Math.max(0, mrp - salePrice);
    const purchasePrice = Math.round(entry?.cost ?? 0);
    const profitAmount = salePrice - purchasePrice;
    rows.push({
      id: p.id,
      name: p.name,
      sku: p.sku,
      size: p.size,
      color: p.color,
      unitMrp: Math.max(p.mrp || p.price, p.price),
      unitCost: p.cost ?? 0,
      stock: p.stock + soldQty,
      soldQty,
      remainingStock: p.stock,
      mrp,
      discount,
      salePrice,
      purchasePrice,
      profitAmount,
    });
  }
  for (const [id, entry] of agg.entries()) {
    if (seen.has(id) || !entry.fallback) continue;
    const p = entry.fallback;
    const mrp = Math.round(entry.mrp);
    const salePrice = Math.round(entry.salePrice);
    const purchasePrice = Math.round(entry.cost);
    rows.push({
      id,
      name: p.name,
      sku: p.sku,
      size: p.size,
      color: p.color,
      unitMrp: Math.max(p.mrp || p.price, p.price),
      unitCost: p.cost ?? 0,
      stock: entry.qty,
      soldQty: entry.qty,
      remainingStock: 0,
      mrp,
      discount: Math.max(0, mrp - salePrice),
      salePrice,
      purchasePrice,
      profitAmount: salePrice - purchasePrice,
    });
  }
  rows.sort(
    (a, b) =>
      b.soldQty - a.soldQty ||
      a.name.localeCompare(b.name) ||
      sizeRank(a.size) - sizeRank(b.size),
  );
  const totals = rows.reduce(
    (acc, r) => ({
      stock: acc.stock + r.stock,
      soldQty: acc.soldQty + r.soldQty,
      remainingStock: acc.remainingStock + r.remainingStock,
      mrp: acc.mrp + r.mrp,
      discount: acc.discount + r.discount,
      salePrice: acc.salePrice + r.salePrice,
      purchasePrice: acc.purchasePrice + r.purchasePrice,
      profitAmount: acc.profitAmount + r.profitAmount,
    }),
    {
      stock: 0,
      soldQty: 0,
      remainingStock: 0,
      mrp: 0,
      discount: 0,
      salePrice: 0,
      purchasePrice: 0,
      profitAmount: 0,
    },
  );
  return { rows, totals };
}

export type ItemReturnReportRow = {
  id: string;
  name: string;
  sku: string;
  size: string;
  color: string;
  details: string;
  stock: number;
  returnQty: number;
  remainingStock: number;
  mrp: number;
  discount: number;
  salePrice: number;
  purchasePrice: number;
  profitAmount: number;
};

export function buildItemReturnsReport(products: Product[], returns: any[]) {
  const agg = new Map<
    string,
    {
      product?: Product;
      name: string;
      returnQty: number;
      restoredQty: number;
      mrp: number;
      salePrice: number;
      notes: string[];
    }
  >();
  for (const r of returns) {
    const matched =
      products.find((p) => p.id === r.productId) ??
      products.find((p) => p.name === r.product);
    const key = matched?.id ?? r.productId ?? r.product;
    const qty = Number(r.qty ?? 0);
    const restoredQty = r.sellable === false ? 0 : qty;
    const mrp = Number(
      r.mrp ??
        (matched
          ? Math.max(matched.mrp || matched.price, matched.price) * qty
          : r.refund ?? 0),
    );
    const salePrice = Number(r.salePrice ?? r.refund ?? 0);
    const cur = agg.get(key) ?? {
      product: matched,
      name: matched?.name ?? r.product ?? 'Returned item',
      returnQty: 0,
      restoredQty: 0,
      mrp: 0,
      salePrice: 0,
      notes: [] as string[],
    };
    cur.returnQty += qty;
    cur.restoredQty += restoredQty;
    cur.mrp += mrp;
    cur.salePrice += salePrice;
    if (r.invoice || r.reason)
      cur.notes.push([r.invoice, r.reason].filter(Boolean).join(' · '));
    agg.set(key, cur);
  }
  const rows: ItemReturnReportRow[] = Array.from(agg.entries()).map(
    ([id, e]) => {
      const remainingStock = e.product?.stock ?? 0;
      const mrp = Math.round(e.mrp);
      const salePrice = Math.round(e.salePrice);
      const purchasePrice = Math.round((e.product?.cost ?? 0) * e.returnQty);
      return {
        id,
        name: e.name,
        sku: e.product?.sku ?? '—',
        size: e.product?.size ?? '—',
        color: e.product?.color ?? '—',
        details: e.notes.slice(0, 2).join(', '),
        stock: Math.max(0, remainingStock - e.restoredQty),
        returnQty: e.returnQty,
        remainingStock,
        mrp,
        discount: Math.max(0, mrp - salePrice),
        salePrice,
        purchasePrice,
        profitAmount: salePrice - purchasePrice,
      };
    },
  );
  rows.sort((a, b) => b.returnQty - a.returnQty || a.name.localeCompare(b.name));
  const totals = rows.reduce(
    (acc, r) => ({
      stock: acc.stock + r.stock,
      returnQty: acc.returnQty + r.returnQty,
      remainingStock: acc.remainingStock + r.remainingStock,
      mrp: acc.mrp + r.mrp,
      discount: acc.discount + r.discount,
      salePrice: acc.salePrice + r.salePrice,
      purchasePrice: acc.purchasePrice + r.purchasePrice,
      profitAmount: acc.profitAmount + r.profitAmount,
    }),
    {
      stock: 0,
      returnQty: 0,
      remainingStock: 0,
      mrp: 0,
      discount: 0,
      salePrice: 0,
      purchasePrice: 0,
      profitAmount: 0,
    },
  );
  return { rows, totals };
}

export function createAttendanceSession(
  staff: StaffMember,
  source: AttendanceSession['source'],
  nowMs = Date.now(),
): AttendanceSession {
  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `att-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    staffId: staff.id,
    staffName: staff.name,
    checkIn: new Date(nowMs).toISOString(),
    checkOut: null,
    expiresAt: new Date(nowMs + FACE_ID_EXPIRY_MS).toISOString(),
    source,
  };
}

export function closeExpiredAttendance(
  sessions: AttendanceSession[],
  nowMs = Date.now(),
): AttendanceSession[] {
  let changed = false;
  const next = sessions.map((s) => {
    if (!s.checkOut && nowMs >= Date.parse(s.expiresAt)) {
      changed = true;
      return { ...s, checkOut: s.expiresAt };
    }
    return s;
  });
  return changed ? next : sessions;
}

export function activeAttendanceForStaff(
  sessions: AttendanceSession[],
  staffId: string,
  nowMs = Date.now(),
): AttendanceSession | null {
  return (
    sessions.find(
      (s) =>
        s.staffId === staffId &&
        !s.checkOut &&
        nowMs < Date.parse(s.expiresAt),
    ) ?? null
  );
}

export function workedMinutes(session: AttendanceSession, nowMs = Date.now()) {
  const start = Date.parse(session.checkIn);
  const end = session.checkOut
    ? Date.parse(session.checkOut)
    : Math.min(nowMs, Date.parse(session.expiresAt));
  return Math.max(0, Math.floor((end - start) / 60000));
}

export function formatWorked(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatRemaining(expiresAt: string, nowMs = Date.now()) {
  const diff = Math.max(0, Date.parse(expiresAt) - nowMs);
  if (diff <= 0) return 'Expired';
  const totalMin = Math.ceil(diff / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, '0')}m left`;
}

function toBase64Url(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(val: string) {
  const pad = val.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4));
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export async function canUsePlatformFaceId(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      !window.PublicKeyCredential ||
      !navigator.credentials
    )
      return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function enrollStaffFaceId(
  staff: StaffMember,
): Promise<{ credentialId?: string; mode: 'webauthn' | 'demo' }> {
  const available = await canUsePlatformFaceId();
  if (!available) return { mode: 'demo' };
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userId = new TextEncoder().encode(staff.id);
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Kyntrix POS' },
      user: {
        id: userId,
        name: staff.code,
        displayName: staff.name,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw Error('Face ID setup was cancelled');
  return { credentialId: toBase64Url(cred.rawId), mode: 'webauthn' };
}

export async function verifyStaffFaceId(
  staff: StaffMember,
): Promise<'webauthn' | 'demo'> {
  if (staff.enrolledMode === 'webauthn' && staff.credentialId) {
    const available = await canUsePlatformFaceId();
    if (!available)
      throw Error(
        'Face ID / biometric hardware is unavailable on this browser context',
      );
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: fromBase64Url(staff.credentialId),
            type: 'public-key',
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) throw Error('Face ID verification failed');
    return 'webauthn';
  }
  return 'demo';
}

export const money = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n);

export function download(name: string, content: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function csv(rows: Record<string, any>[], name: string) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  download(
    name,
    [
      keys.join(','),
      ...rows.map((r) =>
        keys
          .map((k) => '"' + String(r[k] ?? '').replaceAll('"', '""') + '"')
          .join(','),
      ),
    ].join('\n'),
    'text/csv',
  );
}

export const LETTER_SIZE_PRESETS = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export const NUMERIC_SIZE_PRESETS = [
  '28',
  '30',
  '32',
  '34',
  '36',
  '38',
  '40',
  '42',
] as const;

const SIZE_ORDER = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  '2XL',
  '3XL',
  '4XL',
  'FREE',
];

export function sizeRank(size: string): number {
  const clean = size.trim().toUpperCase();
  const idx = SIZE_ORDER.indexOf(clean);
  if (idx >= 0) return idx;
  if (/^\d+(\.\d+)?$/.test(clean)) return 100 + Number(clean);
  return 999;
}

export type ProductGroup = {
  key: string;
  name: string;
  category: string;
  brand: string;
  image: string;
  variants: Product[];
  totalStock: number;
  minCost: number;
  maxCost: number;
  minMrp: number;
  maxMrp: number;
  maxDiscountLabel: string;
  hasLowOrEmpty: boolean;
};

export function groupProductsByName(products: Product[]): ProductGroup[] {
  const map = new Map<string, Product[]>();
  for (const p of products) {
    const key = p.name.trim().toLowerCase() || p.id;
    const list = map.get(key) ?? [];
    list.push(p);
    map.set(key, list);
  }
  const groups: ProductGroup[] = [];
  for (const [key, list] of map.entries()) {
    const variants = [...list].sort(
      (a, b) =>
        sizeRank(a.size) - sizeRank(b.size) ||
        a.size.localeCompare(b.size) ||
        a.sku.localeCompare(b.sku),
    );
    const first = variants[0];
    const costs = variants.map((v) => v.cost || 0);
    const mrps = variants.map((v) => Math.max(v.mrp || v.price, v.price));
    const maxDiscs = [
      ...new Set(
        variants
          .filter((v) => v.maxDiscount !== undefined)
          .map((v) => v.maxDiscount as number),
      ),
    ];
    groups.push({
      key,
      name: first.name,
      category: first.category,
      brand: variants.find((v) => v.brand)?.brand || '',
      image: first.image,
      variants,
      totalStock: variants.reduce((s, v) => s + (v.stock || 0), 0),
      minCost: Math.min(...costs),
      maxCost: Math.max(...costs),
      minMrp: Math.min(...mrps),
      maxMrp: Math.max(...mrps),
      maxDiscountLabel: maxDiscs.length
        ? maxDiscs.map((d) => money(d)).join('–')
        : '—',
      hasLowOrEmpty: variants.some((v) => v.stock <= v.min),
    });
  }
  return groups;
}
