import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CloudSession,
  cloudErrorMessage,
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
