import test from 'node:test';
import assert from 'node:assert/strict';
import {updatePurchaseDraft,purchaseBatchItems} from './src/lib/purchase-batch.ts';
import {purchaseLabelQuantities,labelCopyCount} from './src/lib/purchase-labels.ts';
const metadata={supplier:'Supplier A',date:'2026-12-08T12:00:00Z',unpaid:true};
const products=[{id:'shirt-s',name:'Oxford Shirt',sku:'SHIRT-S',size:'S',color:'White',stock:6},{id:'shirt-m',name:'Oxford Shirt',sku:'SHIRT-M',size:'M',color:'White',stock:18},{id:'chino-32',name:'Chino',sku:'CHINO-32',size:'32',color:'Navy',stock:5}];
const shirts={groupKey:'shirts',quantities:{'shirt-s':10,'shirt-m':6},price:650,tax:5};
const chinos={groupKey:'chinos',quantities:{'chino-32':4},price:900,tax:12};
test('multiple products keep independent quantities, purchase prices and taxes in one save and print batch',()=>{
  const drafts=updatePurchaseDraft(updatePurchaseDraft([],shirts),chinos);
  const items=purchaseBatchItems(drafts,products,metadata);
  assert.equal(items.length,3);assert.equal(labelCopyCount(purchaseLabelQuantities(items)),20);
  assert.equal(items.find(i=>i.productId==='shirt-s').price,650);
  assert.equal(items.find(i=>i.productId==='chino-32').price,900);
  assert.equal(items.find(i=>i.productId==='chino-32').tax,12);
  assert.ok(items.every(i=>i.supplier==='Supplier A'&&i.date===metadata.date&&i.unpaid));
  assert.equal(items.reduce((sum,i)=>sum+i.quantity*i.price*(1+i.tax/100),0),14952);
  assert.equal(products[0].stock,6); // Adding a draft never changes stock.
});
test('editing a previously added product replaces its draft without doubling the batch',()=>{
  const drafts=updatePurchaseDraft([shirts,chinos],{...shirts,quantities:{'shirt-s':2}});
  assert.equal(drafts.length,2);
  assert.equal(labelCopyCount(purchaseLabelQuantities(purchaseBatchItems(drafts,products,metadata))),6);
});
test('clearing or removing one product leaves the other product and its labels intact',()=>{
  const drafts=updatePurchaseDraft([shirts,chinos],{...shirts,quantities:{}});
  assert.deepEqual(drafts,[chinos]);
  assert.equal(labelCopyCount(purchaseLabelQuantities(purchaseBatchItems(drafts,products,metadata))),4);
});
test('the active unsaved product is included in the final batch and an empty editor adds nothing',()=>{
  assert.equal(updatePurchaseDraft([shirts],chinos).length,2);
  assert.deepEqual(updatePurchaseDraft([shirts],null),[shirts]);
  assert.deepEqual(updatePurchaseDraft([shirts],{...chinos,quantities:{}}),[shirts]);
});
test('a product removed from the catalog cannot be silently purchased or printed',()=>{
  assert.throws(()=>purchaseBatchItems([{...shirts,quantities:{missing:2}}],products,metadata),/no longer available/);
});
