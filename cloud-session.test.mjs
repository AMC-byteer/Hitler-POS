import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CloudSession,
  cloudErrorMessage,
  isAuthExpiredError,
  mergePendingLocalRecords,
  nextAvailableSequence,
  readCloudTable,
  reconcilePublicStaffDirectory,
  reconcileRemoteStore,
} from './src/lib/cloud-session.ts';
import { seed } from './src/data.ts';
test('a fresh APK cannot upload its empty cache before the cloud finishes loading',()=>{
  const session=new CloudSession();
  assert.equal(session.canPush('owner','token'),false);
  const request=session.begin('owner','token');
  assert.equal(session.canPush('owner','token'),false);
  session.finish(request);
  assert.equal(session.canPush('owner','token'),true);
});
test('failed load leaves uploads disabled',()=>{
  const session=new CloudSession();const request=session.begin('owner','token');
  session.fail(request);assert.equal(session.canPush('owner','token'),false);
});
test('late requests cannot hydrate or unlock a different account',()=>{
  const session=new CloudSession();const old=session.begin('old','token1');
  const current=session.begin('new','token2');
  assert.equal(session.finish(old),false);
  assert.equal(session.canPush('old','token1'),false);
  session.finish(current);assert.equal(session.canPush('new','token2'),true);
  assert.equal(session.canPush('old','token1'),false);
  session.invalidate();assert.equal(session.canPush('new','token2'),false);
});
test('authentication errors explain how to recover instead of showing an empty store',()=>{
  assert.match(cloudErrorMessage(new Error('Supabase error (401): JWT expired')),/sign in again/);
  assert.match(cloudErrorMessage(new Error('permission denied for table products')),/denied access/);
});
test('a failed secondary table does not discard successfully fetched product records',async()=>{
  const warnings=[];
  const [products,attendance]=await Promise.all([
    readCloudTable('products',async()=>[{id:'product-1'}],warnings),
    readCloudTable('attendance',async()=>{throw new Error('Missing table')},warnings),
  ]);
  assert.deepEqual(products,[{id:'product-1'}]);assert.deepEqual(attendance,[]);
  assert.match(warnings[0],/attendance.*Missing table/);
});
test('cleared Supabase staff directory replaces cached local staff instead of retaining deleted staff', () => {
  const prev = {
    ...seed(),
    staff: [{ id: 'st-1', name: 'Karthi', code: 'STAFF-001', phone: '9633746591', active: true, faceEnrolled: true }],
    attendance: [{ id: 'att-1', staffId: 'st-1', staffName: 'Karthi', checkIn: '2026-12-21T08:00:00Z', checkOut: null, expiresAt: '2026-12-21T13:00:00Z', source: 'face-id' }],
  };
  const next = reconcilePublicStaffDirectory(prev, { staff: [], attendance: [] });
  assert.deepEqual(next.staff, []);
  assert.deepEqual(next.attendance, []);
});
test('cleared Supabase store wipes cached tables when cloud load has no warnings, but keeps failed tables', () => {
  const prev = {
    ...seed(),
    products: [{ id: 'p1', name: 'Shirt', category: 'Shirts', brand: '', size: 'M', color: '', price: 999, cost: 500, mrp: 999, gst: 0, stock: 5, min: 1, sku: 'S1', image: '', supplier: '', hsn: '' }],
    categories: ['Shirts'],
    staff: [{ id: 'st-1', name: 'Karthi', code: 'STAFF-001', phone: '9633746591', active: true, faceEnrolled: true }],
    sales: [{ id: 'INV-1001', date: '2026-12-21', customer: 'Walk-in', items: [], subtotal: 999, discount: 0, tax: 0, total: 999, payment: 'UPI', cashier: 'Owner' }],
  };
  const cleanEmpty = reconcileRemoteStore(prev, {
    products: [], categories: [], staff: [], attendance: [], suppliers: [], customers: [],
    sales: [], returns: [], expenses: [], purchases: [], movements: [], held: [],
  }, []);
  assert.deepEqual(cleanEmpty.products, []);
  assert.deepEqual(cleanEmpty.categories, []);
  assert.deepEqual(cleanEmpty.staff, []);
  assert.deepEqual(cleanEmpty.sales, []);

  const partialWarning = reconcileRemoteStore(prev, {
    products: [], staff: [], sales: [],
  }, ['/rest/v1/products: HTTP 500']);
  assert.equal(partialWarning.products.length, 1);
  assert.deepEqual(partialWarning.staff, []);
  assert.deepEqual(partialWarning.sales, []);
});
test('reconcileRemoteStore preserves local sale items if cloud sale header arrived without sale_items', () => {
  const prod = { id: 'p1', name: 'CHECKED SHIRT', category: 'Shirts', brand: '', size: 'L', color: '', price: 635, cost: 300, mrp: 635, gst: 0, stock: 7, min: 5, sku: 'KYN-L', image: '', supplier: '', hsn: '' };
  const prev = {
    ...seed(),
    products: [prod],
    sales: [{ id: 'INV-1001', date: '2026-12-21T08:09:00Z', customer: '9544469453', items: [{ product: prod, qty: 1, discount: 135 }], mrpTotal: 635, subtotal: 635, discount: 135, afterDiscount: 500, tax: 0, total: 500, payment: 'Cash', cashier: 'Store Owner' }],
  };
  const next = reconcileRemoteStore(prev, {
    products: [prod],
    sales: [{ id: 'INV-1001', date: '2026-12-21T08:09:00Z', customer: '9544469453', items: [], mrpTotal: 635, subtotal: 635, discount: 135, afterDiscount: 500, tax: 0, total: 500, payment: 'Cash', cashier: 'Store Owner' }],
  }, []);
  assert.equal(next.sales[0].items.length, 1);
  assert.equal(next.sales[0].items[0].product.cost, 300);
});

test('isAuthExpiredError detects expired JWT and 401 responses', () => {
  assert.equal(isAuthExpiredError(new Error('Cloud error (401): JWT expired')), true);
  assert.equal(isAuthExpiredError('401 Unauthorized'), true);
  assert.equal(isAuthExpiredError(new Error('Failed to fetch')), false);
});

test('CloudSession.adopt preserves ready state across background token refresh', () => {
  const session = new CloudSession();
  const req = session.begin('owner-1', 'old-token');
  session.finish(req);
  assert.equal(session.canPush('owner-1', 'old-token'), true);

  session.adopt('owner-1', 'fresh-token');
  assert.equal(session.canPush('owner-1', 'fresh-token'), true);
  assert.equal(session.canPush('owner-1', 'old-token'), false);
  assert.equal(session.isCurrent(req), false);
});

test('mergePendingLocalRecords preserves unsynced local records when reconnecting to cloud', () => {
  const prodCloud = { id: 'p1', name: 'SHIRT A', category: 'Shirts', brand: '', size: 'M', color: '', price: 500, cost: 250, mrp: 500, gst: 0, stock: 5, min: 2, sku: 'S1', image: '', supplier: '', hsn: '' };
  const prodLocal = { id: 'p2', name: 'SHIRT B', category: 'Shirts', brand: '', size: 'L', color: '', price: 700, cost: 350, mrp: 700, gst: 0, stock: 3, min: 2, sku: 'S2', image: '', supplier: '', hsn: '' };
  const saleCloud = { id: 'INV-1001', date: '2026-12-22T09:00:00Z', customer: '9999999999', items: [], mrpTotal: 500, subtotal: 500, discount: 0, afterDiscount: 500, tax: 0, total: 500, payment: 'Cash', cashier: 'Owner' };
  const saleLocal = { id: 'INV-1002', date: '2026-12-23T08:00:00Z', customer: '8888888888', items: [], mrpTotal: 700, subtotal: 700, discount: 0, afterDiscount: 700, tax: 0, total: 700, payment: 'UPI', cashier: 'Owner' };

  const localPending = {
    ...seed(),
    sequence: 1003,
    products: [prodLocal, { ...prodCloud, stock: 4 }],
    sales: [saleLocal, saleCloud],
    expenses: [{ id: 'e1', date: '2026-12-23', category: 'Rent', title: 'Shop Rent', amount: 6000, payment: 'Cash', note: '' }],
  };
  const pulledCloud = {
    ...seed(),
    sequence: 1002,
    products: [prodCloud],
    sales: [saleCloud],
    expenses: [],
  };

  const merged = mergePendingLocalRecords(localPending, pulledCloud);
  assert.equal(merged.sequence, 1003);
  assert.equal(merged.products.length, 2);
  assert.equal(merged.products.find((p) => p.id === 'p1')?.stock, 4);
  assert.equal(merged.sales.map((s) => s.id).join(','), 'INV-1002,INV-1001');
  assert.equal(merged.expenses.length, 1);
});

test('nextAvailableSequence & reconcileRemoteStore advance stale sequence past existing sales', () => {
  const prev = seed();
  const next = reconcileRemoteStore(
    prev,
    {
      sequence: 1012,
      sales: [
        { id: 'INV-1011', date: '2026-12-24T08:00:00Z', customer: 'Walk-in', items: [], mrpTotal: 100, subtotal: 100, discount: 0, afterDiscount: 100, tax: 0, total: 100, payment: 'Cash', cashier: 'Owner' },
        { id: 'INV-1012', date: '2026-12-24T09:00:00Z', customer: 'Walk-in', items: [], mrpTotal: 200, subtotal: 200, discount: 0, afterDiscount: 200, tax: 0, total: 200, payment: 'Cash', cashier: 'Owner' },
      ],
    },
    [],
  );
  assert.equal(next.sequence, 1013);
  assert.equal(nextAvailableSequence('INV', 1001, []), 1001);
});
