import test from 'node:test';
import assert from 'node:assert/strict';
import {
  purchaseLabelQuantities,
  labelCopyCount,
  expandLabelCopies,
  defaultLabelQuantities,
  updateLabelQuantity,
  applyQuantityToAllLabels,
} from './src/lib/purchase-labels.ts';

test('size-wise purchase prints precisely 10 S, 6 M, 3 L and 7 XL labels, not existing stock',()=>{
  const products=[{id:'s',sku:'KYN-0001-S',stock:6},{id:'m',sku:'KYN-0001',stock:18},{id:'l',sku:'KYN-0001-L',stock:9},{id:'xl',sku:'KYN-0001-XL',stock:4}];
  const counts=purchaseLabelQuantities(products.map((p,i)=>({productId:p.id,quantity:[10,6,3,7][i]})));
  const copies=expandLabelCopies(products,counts);
  assert.equal(labelCopyCount(counts),26);assert.equal(copies.length,26);
  for(const p of products)assert.equal(copies.filter(c=>c.product.sku===p.sku).length,counts[p.id]);
  assert.equal(new Set(copies.map(c=>c.product.id+'-'+c.copy)).size,26);
});
test('zero, negative and invalid purchase quantities do not create QR labels',()=>{
  const counts=purchaseLabelQuantities([{productId:'s',quantity:0},{productId:'m',quantity:3},{productId:'l',quantity:-1},{productId:'xl',quantity:NaN},{productId:'',quantity:2}]);
  assert.deepEqual(counts,{m:3});assert.equal(labelCopyCount(counts),3);
});
test('editing or clearing a purchase recomputes its batch instead of retaining old label counts',()=>{
  assert.equal(labelCopyCount(purchaseLabelQuantities([{productId:'s',quantity:10}])),10);
  assert.equal(labelCopyCount(purchaseLabelQuantities([{productId:'s',quantity:2}])),2);
  assert.deepEqual(expandLabelCopies([{id:'s'}],purchaseLabelQuantities([])),[]);
});
test('separate lines of the same variant are combined and copies keep that variant SKU',()=>{
  const counts=purchaseLabelQuantities([{productId:'s',quantity:2},{productId:'s',quantity:3}]);
  assert.equal(labelCopyCount(counts),5);assert.ok(expandLabelCopies([{id:'s',sku:'SIZE-S'}],counts).every(c=>c.product.sku==='SIZE-S'));
});
test('multiple QR label quantities can be defaulted, updated per product, or bulk-set for all selected products',()=>{
  const products=[{id:'a',sku:'SKU-A'},{id:'b',sku:'SKU-B'}];
  const initial=defaultLabelQuantities(['a','b']);
  assert.deepEqual(initial,{a:1,b:1});
  assert.equal(labelCopyCount(initial),2);

  const custom=updateLabelQuantity(initial,'a',10);
  assert.deepEqual(custom,{a:10,b:1});
  assert.equal(expandLabelCopies(products,custom).length,11);

  const clamped=updateLabelQuantity(custom,'b',0);
  assert.equal(clamped.b,1);

  const bulk=applyQuantityToAllLabels(['a','b'],5);
  assert.deepEqual(bulk,{a:5,b:5});
  assert.equal(expandLabelCopies(products,bulk).length,10);
});
