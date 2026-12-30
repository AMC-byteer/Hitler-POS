import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seed,
  totals,
  lineAmounts,
  saleAmounts,
  maxLineUnitDiscount,
  validateStaffDiscount,
  groupProductsByName,
  buildItemSalesReport,
  buildItemReturnsReport,
  effectiveSaleLines,
  createAttendanceSession,
  closeExpiredAttendance,
  activeAttendanceForStaff,
  workedMinutes,
  summarizeSalesCollection,
  revertStaffCollectionsForSales,
  findPriorUncollectedStaffDays,
  FACE_ID_EXPIRY_MS,
} from './src/data.ts';

const p = {
  id: 'p-test-1',
  name: 'Oxford Essential Shirt',
  category: 'Formal shirts',
  brand: 'Urban Essentials',
  size: 'M',
  color: 'Cloud white',
  price: 1999,
  cost: 650,
  mrp: 1999,
  gst: 5,
  stock: 20,
  min: 5,
  sku: 'URB-0001',
  image: '',
  supplier: 'Direct',
  hsn: '6205',
};

const sampleStaff = {
  id: 'st-test-1',
  name: 'Arjun Kumar',
  code: 'STAFF-001',
  phone: '9845011122',
  active: true,
  faceEnrolled: true,
  enrolledMode: 'demo',
};

test('discounts apply before exclusive GST and total rounds to rupees', () => {
  const result = totals(
    [{ product: { ...p, price: 1000, gst: 5 }, qty: 2, discount: 100 }],
    100,
    false,
  );
  assert.equal(result.subtotal, 2000);
  assert.equal(result.productDiscount, 200);
  assert.equal(result.net, 1700);
  assert.equal(result.tax, 85);
  assert.equal(result.total, 1785);
});

test('inclusive GST is extracted rather than added', () => {
  const result = totals(
    [{ product: { ...p, price: 1050, gst: 5 }, qty: 1, discount: 0 }],
    0,
    true,
  );
  assert.equal(result.total, 1050);
  assert.equal(result.tax, 50);
});

test('mixed GST rates allocate overall discount proportionately', () => {
  const result = totals(
    [
      { product: { ...p, price: 1000, gst: 5 }, qty: 1, discount: 0 },
      { product: { ...p, id: 'b', price: 1000, gst: 12 }, qty: 1, discount: 0 },
    ],
    200,
    false,
  );
  assert.equal(result.tax, 153);
  assert.equal(result.total, 1953);
});

test('oversized discount never produces negative totals', () => {
  const result = totals([{ product: p, qty: 1, discount: 0 }], 999999, false);
  assert.equal(result.total, 0);
  assert.equal(result.tax, 0);
});

test('empty bill is zero', () => assert.equal(totals([], 0, false).total, 0));

test('initial seed contains zero hardcoded owners or dummy records', () => {
  const db = seed();
  assert.equal(db.owners.length, 0);
  assert.equal(db.products.length, 0);
  assert.equal(db.customers.length, 0);
  assert.equal(db.suppliers.length, 0);
  assert.equal(db.sales.length, 0);
  assert.equal(db.staff.length, 0);
  assert.equal(db.attendance.length, 0);
  assert.equal(db.expenses.length, 0);
  assert.equal(db.returns.length, 0);
});

test('products start at full MRP with zero pre-checkout discount; staff adds discount during billing/checkout', () => {
  assert.equal(p.price, p.mrp);

  const fresh = totals([{ product: p, qty: 2, discount: 0 }], 0, true);
  assert.equal(fresh.mrpTotal, p.mrp * 2);
  assert.equal(fresh.totalDiscount, 0);
  assert.equal(fresh.afterDiscount, p.mrp * 2);

  const discounted = totals([{ product: p, qty: 2, discount: 100 }], 98, true);
  assert.equal(discounted.mrpTotal, p.mrp * 2);
  assert.equal(discounted.totalDiscount, 298);
  assert.equal(discounted.afterDiscount, p.mrp * 2 - 298);
  assert.equal(
    discounted.mrpTotal - discounted.totalDiscount,
    discounted.afterDiscount,
  );

  const sampleAmt = saleAmounts({
    id: 'INV-1001',
    date: new Date().toISOString(),
    customer: 'Walk-in customer',
    items: [{ product: p, qty: 1, discount: 100 }],
    subtotal: p.mrp,
    discount: 100,
    afterDiscount: p.mrp - 100,
    tax: 0,
    total: p.mrp - 100,
    payment: 'UPI',
    cashier: 'Store Owner',
  });
  assert.equal(sampleAmt.mrp - sampleAmt.discount, sampleAmt.afterDiscount);
});

test('Face ID attendance expires after 5 hours and requires re-check-in', () => {
  const staff = sampleStaff;
  const t0 = Date.UTC(2026, 11, 3, 9, 0, 0);
  const shift = createAttendanceSession(staff, 'face-id', t0);

  assert.equal(Date.parse(shift.expiresAt) - t0, FACE_ID_EXPIRY_MS);
  assert.ok(activeAttendanceForStaff([shift], staff.id, t0 + 4 * 3600000));
  assert.equal(workedMinutes(shift, t0 + 2 * 3600000 + 30 * 60000), 150);

  // At 5h 10m, session must expire and cap worked duration at exactly 5h (300m)
  const tExpired = t0 + 5 * 3600000 + 10 * 60000;
  assert.equal(activeAttendanceForStaff([shift], staff.id, tExpired), null);
  const closed = closeExpiredAttendance([shift], tExpired);
  assert.equal(closed[0].checkOut, shift.expiresAt);
  assert.equal(workedMinutes(closed[0], tExpired), 300);

  // Re-check-in starts a fresh 5-hour session
  const nextShift = createAttendanceSession(staff, 're-checkin', tExpired);
  assert.ok(activeAttendanceForStaff([nextShift, ...closed], staff.id, tExpired));
});

test('item-wise sales and sales return report tables calculate stock, sold/return, remaining, 3 prices, and totals', () => {
  const prod = { ...p, stock: 20, mrp: 2000, price: 2000, cost: 800 };
  const sale = {
    id: 'INV-9001',
    date: new Date().toISOString(),
    customer: 'Walk-in customer',
    items: [{ product: prod, qty: 3, discount: 100 }],
    mrpTotal: 6000,
    subtotal: 6000,
    discount: 500,
    afterDiscount: 5500,
    tax: 275,
    total: 5775,
    payment: 'UPI',
    cashier: 'Arjun Kumar',
  };
  const salesReport = buildItemSalesReport([prod], [sale]);
  assert.equal(salesReport.rows[0].stock, 23);
  assert.equal(salesReport.rows[0].soldQty, 3);
  assert.equal(salesReport.rows[0].remainingStock, 20);
  assert.equal(salesReport.rows[0].mrp, 6000);
  assert.equal(salesReport.rows[0].discount, 500);
  assert.equal(salesReport.rows[0].salePrice, 5500);
  assert.equal(salesReport.rows[0].purchasePrice, 2400);
  assert.equal(salesReport.rows[0].profitAmount, 3100);
  assert.equal(salesReport.totals.soldQty, 3);
  assert.equal(salesReport.totals.salePrice, 5500);
  assert.equal(salesReport.totals.purchasePrice, 2400);
  assert.equal(salesReport.totals.profitAmount, 3100);

  const returnsReport = buildItemReturnsReport([prod], [
    {
      id: 'ret-test',
      invoice: 'INV-9001',
      date: new Date().toISOString(),
      productId: prod.id,
      product: prod.name,
      qty: 1,
      reason: 'Size issue',
      refund: 1925,
      mrp: 2000,
      discount: 167,
      salePrice: 1833,
      sellable: true,
    },
  ]);
  assert.equal(returnsReport.rows[0].stock, 19);
  assert.equal(returnsReport.rows[0].returnQty, 1);
  assert.equal(returnsReport.rows[0].remainingStock, 20);
  assert.equal(returnsReport.totals.mrp, 2000);
  assert.equal(returnsReport.totals.discount, 167);
  assert.equal(returnsReport.totals.salePrice, 1833);
  assert.equal(returnsReport.totals.purchasePrice, 800);
  assert.equal(returnsReport.totals.profitAmount, 1033);
});

test('owner max discount limit blocks staff discounts above the allowed cap', () => {
  const limitedProduct = { ...p, mrp: 1000, price: 1000, maxDiscount: 150 };
  assert.equal(maxLineUnitDiscount(limitedProduct), 150);

  // Within item cap (₹150) -> allowed
  const okItem = validateStaffDiscount(
    [{ product: limitedProduct, qty: 1, discount: 150 }],
    0,
  );
  assert.equal(okItem.allowed, true);
  assert.equal(okItem.maxAllowed, 150);

  // Above item cap (₹160) -> blocked with warning
  const overItem = validateStaffDiscount(
    [{ product: limitedProduct, qty: 1, discount: 160 }],
    0,
  );
  assert.equal(overItem.allowed, false);
  assert.match(overItem.warning || '', /150/);
  assert.match(overItem.warning || '', /160/);

  // Bill-level discount ₹160 on 1 pc with max ₹150 -> blocked with warning
  const overBill = validateStaffDiscount(
    [{ product: limitedProduct, qty: 1, discount: 0 }],
    160,
  );
  assert.equal(overBill.allowed, false);
  assert.match(overBill.warning || '', /150/);

  // 2 pcs allow up to ₹300 combined discount
  const twoPcsOk = validateStaffDiscount(
    [{ product: limitedProduct, qty: 2, discount: 100 }],
    100,
  );
  assert.equal(twoPcsOk.allowed, true);
  assert.equal(twoPcsOk.maxAllowed, 300);

  // Explicit 0 max discount disallows any discount > 0
  const zeroCap = validateStaffDiscount(
    [{ product: { ...limitedProduct, maxDiscount: 0 }, qty: 1, discount: 1 }],
    0,
  );
  assert.equal(zeroCap.allowed, false);
  assert.equal(zeroCap.maxAllowed, 0);
});

test('groupProductsByName groups size variants in standard size order and totals stock', () => {
  const variants = [
    { ...p, id: 'v-xl', name: 'Checked Shirt', size: 'XL', stock: 5, sku: 'CS-XL' },
    { ...p, id: 'v-s', name: 'Checked Shirt', size: 'S', stock: 8, sku: 'CS-S' },
    { ...p, id: 'v-m', name: 'Checked Shirt', size: 'M', stock: 12, sku: 'CS-M' },
    { ...p, id: 'v-l', name: 'Checked Shirt', size: 'L', stock: 0, sku: 'CS-L' },
  ];
  const groups = groupProductsByName(variants);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].totalStock, 25);
  assert.deepEqual(
    groups[0].variants.map((v) => v.size),
    ['S', 'M', 'L', 'XL'],
  );
  assert.equal(groups[0].hasLowOrEmpty, true);
});

test('returned items are deducted from saleAmounts, profit, and item-wise sales report without double counting refund', () => {
  const prod = { ...p, id: 'shirt-l', name: 'CHECKED SHIRT', size: 'L', mrp: 635, price: 635, cost: 300, gst: 0, stock: 8 };
  const fullReturnSale = {
    id: 'INV-1001',
    date: new Date().toISOString(),
    customer: '9544469453',
    items: [{ product: prod, qty: 1, discount: 135 }],
    mrpTotal: 635,
    subtotal: 635,
    discount: 135,
    afterDiscount: 500,
    tax: 0,
    total: 500,
    payment: 'Cash',
    cashier: 'Store Owner',
    returned: { 'shirt-l': 1 },
  };
  assert.equal(effectiveSaleLines(fullReturnSale).returnStatus, 'full');
  assert.deepEqual(saleAmounts(fullReturnSale, [prod]), {
    mrp: 0,
    discount: 0,
    afterDiscount: 0,
    purchasePrice: 0,
    profitAmount: 0,
    tax: 0,
    payable: 0,
  });
  const emptyReport = buildItemSalesReport([prod], [fullReturnSale]);
  assert.equal(emptyReport.rows[0].soldQty, 0);
  assert.equal(emptyReport.totals.soldQty, 0);
  assert.equal(emptyReport.totals.salePrice, 0);
  assert.equal(emptyReport.totals.purchasePrice, 0);
  assert.equal(emptyReport.totals.profitAmount, 0);

  // Partial return: bought 3 @ ₹2000 MRP (₹5500 after discount, ₹800 cost), returned 1 -> keeps 2
  const partialProd = { ...p, id: 'shirt-m', mrp: 2000, price: 2000, cost: 800, stock: 21 };
  const partialSale = {
    id: 'INV-1002',
    date: new Date().toISOString(),
    customer: 'Walk-in',
    items: [{ product: partialProd, qty: 3, discount: 100 }],
    mrpTotal: 6000,
    subtotal: 6000,
    discount: 500,
    afterDiscount: 5500,
    tax: 0,
    total: 5500,
    payment: 'UPI',
    cashier: 'Store Owner',
    returned: { 'shirt-m': 1 },
  };
  assert.equal(effectiveSaleLines(partialSale).returnStatus, 'partial');
  const partialAmt = saleAmounts(partialSale, [partialProd]);
  assert.equal(partialAmt.mrp, 4000);
  assert.equal(partialAmt.purchasePrice, 1600);
  assert.equal(partialAmt.afterDiscount, 3667);
  assert.equal(partialAmt.profitAmount, 2067);
  const partialReport = buildItemSalesReport([partialProd], [partialSale]);
  assert.equal(partialReport.rows[0].soldQty, 2);
  assert.equal(partialReport.totals.soldQty, 2);
  assert.equal(partialReport.totals.purchasePrice, 1600);
  assert.equal(partialReport.totals.profitAmount, 2067);
});

test('summarizeSalesCollection computes UPI, Cash, Split breakdown and pending Staff > Owner settlement', () => {
  const prod = { ...p, id: 'shirt-1', mrp: 700, price: 700, cost: 300, stock: 10 };
  const staff = [{ id: 'st-1', name: 'Thejus', code: 'STF-1', phone: '9999999999', active: true, faceEnrolled: true }];
  const owners = [{ id: 'own-1', name: 'OWNER SHOP', storeName: 'Hitler', email: 'o@x.com', phone: '8888888888', password: '' }];
  const s1 = { id: 'INV-1055', date: '2026-12-27T13:33:00Z', customer: '9544469453', items: [{ product: prod, qty: 1, discount: 100 }], mrpTotal: 700, subtotal: 700, discount: 100, afterDiscount: 600, tax: 0, total: 600, payment: 'Cash', cashier: 'Thejus', staffId: 'st-1' };
  const s2 = { id: 'INV-1054', date: '2026-12-27T13:08:00Z', customer: '6382915934', items: [{ product: prod, qty: 1, discount: 0 }], mrpTotal: 700, subtotal: 700, discount: 0, afterDiscount: 700, tax: 0, total: 700, payment: 'UPI', cashier: 'Thejus', staffId: 'st-1' };
  const s3 = { id: 'INV-1053', date: '2026-12-27T12:00:00Z', customer: 'Walk-in', items: [{ product: prod, qty: 1, discount: 200 }], mrpTotal: 700, subtotal: 700, discount: 200, afterDiscount: 500, tax: 0, total: 500, payment: 'Split (cash ₹200)', cashier: 'Thejus' };
  const s4 = { id: 'INV-1052', date: '2026-12-27T11:00:00Z', customer: 'Walk-in', items: [{ product: prod, qty: 1, discount: 0 }], mrpTotal: 700, subtotal: 700, discount: 0, afterDiscount: 700, tax: 0, total: 700, payment: 'Cash', cashier: 'OWNER SHOP' };

  const initial = summarizeSalesCollection([s1, s2, s3, s4], [prod], [], staff, owners);
  assert.equal(initial.cashAmount, 1500);
  assert.equal(initial.upiAmount, 1000);
  assert.equal(initial.totalAmount, 2500);
  assert.equal(initial.staffPendingCash, 800);
  assert.equal(initial.staffPendingUpi, 1000);
  assert.equal(initial.staffPendingTotal, 1800);
  assert.equal(initial.staffPendingCount, 3);
  assert.equal(initial.staffCollectedTotal, 0);

  const afterCashCollected = summarizeSalesCollection(
    [s1, s2, s3, s4],
    [prod],
    [{ id: 'col-1', collectedAt: '2026-12-27T15:00:00Z', collectedBy: 'OWNER SHOP', paymentMode: 'Cash', amount: 600, saleIds: ['INV-1055'] }],
    staff,
    owners,
  );
  assert.equal(afterCashCollected.staffCollectedTotal, 600);
  assert.equal(afterCashCollected.staffPendingTotal, 1200);
  assert.equal(afterCashCollected.collectedSaleIds.has('INV-1055'), true);

  const batchCols = [
    { id: 'col-2', collectedAt: '2026-12-27T15:00:00Z', collectedBy: 'OWNER SHOP', paymentMode: 'All', amount: 1300, saleIds: ['INV-1055', 'INV-1054'] },
  ];
  const revertedPartial = revertStaffCollectionsForSales(batchCols, ['INV-1055'], (id) => (id === 'INV-1054' ? 700 : 600));
  assert.equal(revertedPartial.length, 1);
  assert.deepEqual(revertedPartial[0].saleIds, ['INV-1054']);
  assert.equal(revertedPartial[0].amount, 700);
  const revertedAll = revertStaffCollectionsForSales(revertedPartial, ['INV-1054']);
  assert.equal(revertedAll.length, 0);

  const dec24Sale = { id: 'INV-1020', date: '2026-12-24T11:30:00', customer: '9544469453', items: [{ product: prod, qty: 1, discount: 100 }], mrpTotal: 700, subtotal: 700, discount: 100, afterDiscount: 600, tax: 0, total: 600, payment: 'Cash', cashier: 'Thejus', staffId: 'st-1' };
  const dec29Sale = { id: 'INV-1060', date: '2026-12-29T10:30:00', customer: '9544469453', items: [{ product: prod, qty: 1, discount: 0 }], mrpTotal: 700, subtotal: 700, discount: 0, afterDiscount: 700, tax: 0, total: 700, payment: 'UPI', cashier: 'Thejus', staffId: 'st-1' };
  const forgotten = findPriorUncollectedStaffDays([dec24Sale, dec29Sale], [prod], [], staff, owners, '2026-12-29');
  assert.equal(forgotten.length, 1);
  assert.equal(forgotten[0].label, '24/12/2026');
  assert.equal(forgotten[0].totalAmount, 600);
});
