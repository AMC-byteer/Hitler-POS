import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyProductGroupUpdate,
  buildSizeRowsForSystem,
  cleanCatalogLabel,
  dedupeCategories,
  detectSizeSystem,
  findDuplicateCategory,
  findDuplicateProductName,
  findDuplicateProductVariant,
  findDuplicateVariantGroups,
  mergeDuplicateProductVariants,
  normalizeCatalogLabel,
} from './src/lib/catalog-validation.ts';
import { groupProductsByName } from './src/data.ts';

test('normalizeCatalogLabel treats Belt, belt, and spaced variants as equal', () => {
  assert.equal(normalizeCatalogLabel('Belt'), 'belt');
  assert.equal(normalizeCatalogLabel('belt'), 'belt');
  assert.equal(normalizeCatalogLabel('  BELT  '), 'belt');
  assert.equal(normalizeCatalogLabel('Leather   Belt'), 'leather belt');
  assert.equal(cleanCatalogLabel('  Leather   Belt  '), 'Leather Belt');
});

test('dedupeCategories preserves first casing and removes case-insensitive duplicates', () => {
  assert.deepEqual(
    dedupeCategories(['Formal shirts', 'Belt', 'belt', '  BELT ', '', null, 'Jeans', 'jeans']),
    ['Formal shirts', 'Belt', 'Jeans'],
  );
});

test('findDuplicateCategory blocks Belt / belt / spaced duplicates', () => {
  const categories = ['Formal shirts', 'Belts', 'Belt'];
  assert.equal(findDuplicateCategory('belt', categories), 'Belt');
  assert.equal(findDuplicateCategory('  BELT ', categories), 'Belt');
  assert.equal(findDuplicateCategory('Belt', categories), 'Belt');
  assert.equal(findDuplicateCategory('formal   shirts', categories), 'Formal shirts');
  assert.equal(findDuplicateCategory('Shoes', categories), null);
});

test('findDuplicateProductName blocks duplicate new product names regardless of case', () => {
  const products = [
    { id: 'p1', name: 'Belt' },
    { id: 'p2', name: 'Formal Shirt' },
  ];

  // Creating brand-new product
  assert.equal(findDuplicateProductName('belt', products), 'Belt');
  assert.equal(findDuplicateProductName('Belt', products), 'Belt');
  assert.equal(findDuplicateProductName('  formal   shirt ', products), 'Formal Shirt');
  assert.equal(findDuplicateProductName('Wallet', products), null);

  // Adding a size or duplicating a size inside the same product group is allowed
  assert.equal(
    findDuplicateProductName('Belt', products, { allowedGroupName: 'Belt' }),
    null,
  );
  // Changing product name to ANOTHER existing product while adding size/editing is blocked
  assert.equal(
    findDuplicateProductName('formal shirt', products, {
      editingId: 'p1',
      allowedGroupName: 'Belt',
    }),
    'Formal Shirt',
  );
  // Editing a product without changing to another existing name is allowed
  assert.equal(
    findDuplicateProductName('Belt', products, {
      editingId: 'p1',
      allowedGroupName: 'Belt',
    }),
    null,
  );
  // Renaming to an unused name is allowed
  assert.equal(
    findDuplicateProductName('Leather Belt', products, {
      editingId: 'p1',
      allowedGroupName: 'Belt',
    }),
    null,
  );
});

test('findDuplicateProductVariant blocks duplicate sizes for the same product and colour', () => {
  const products = [
    { id: '1', name: 'CHECKED SHIRT', size: 'M', color: '', sku: 'URB-540480', stock: 8 },
    { id: '2', name: 'CHECKED SHIRT', size: 'L', color: 'Blue', sku: 'KYN-1-L', stock: 4 },
  ];

  // Same name + same size + same colour is blocked (case/space-insensitive)
  assert.equal(
    findDuplicateProductVariant('checked  shirt', ' m ', '', products)?.id,
    '1',
  );
  // Editing that same row does not conflict with itself
  assert.equal(
    findDuplicateProductVariant('CHECKED SHIRT', 'M', '', products, { editingId: '1' }),
    null,
  );
  // Different size on same product is allowed
  assert.equal(
    findDuplicateProductVariant('CHECKED SHIRT', 'XL', '', products),
    null,
  );
  // Different colour on same size is allowed
  assert.equal(
    findDuplicateProductVariant('CHECKED SHIRT', 'L', 'Black', products),
    null,
  );
});

test('mergeDuplicateProductVariants combines duplicate M stock and removes extra rows cleanly', () => {
  const state = {
    products: [
      { id: 's', name: 'CHECKED SHIRT', size: 'S', color: '', sku: 'KYN-068936-S', stock: 0 },
      { id: 'm1', name: 'CHECKED SHIRT', size: 'M', color: '', sku: 'KYN-068936-M', stock: 2 },
      { id: 'm2', name: 'CHECKED SHIRT', size: 'M', color: '', sku: 'URB-540480', stock: 8 },
      { id: 'l', name: 'CHECKED SHIRT', size: 'L', color: '', sku: 'KYN-068936-L', stock: 8 },
    ],
    purchases: [{ id: 'pur-1', productId: 'm1', quantity: 2 }],
    movements: [{ id: 'mov-1', productId: 'm1', quantity: 2 }],
    returns: [],
  };

  const dups = findDuplicateVariantGroups(state.products);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].keep.id, 'm2');
  assert.equal(dups[0].duplicates.length, 1);
  assert.equal(dups[0].combinedStock, 10);

  const { nextState, removedIds } = mergeDuplicateProductVariants(state, 'CHECKED SHIRT');
  assert.deepEqual(removedIds, ['m1']);
  assert.equal(nextState.products.length, 3);
  assert.equal(nextState.products.find((p) => p.id === 'm2')?.stock, 10);
  assert.equal(nextState.purchases?.[0].productId, 'm2');
  assert.equal(nextState.movements?.[0].productId, 'm2');
});

test('detectSizeSystem and buildSizeRowsForSystem handle 28-42 digit sizes without S/M/L and sort numerically', () => {
  assert.equal(detectSizeSystem('Jeans', 'Slim Pant'), 'numeric');
  assert.equal(detectSizeSystem('General', 'Formal Trouser'), 'numeric');
  assert.equal(detectSizeSystem('General', 'Cotton Item', ['30', '32']), 'numeric');
  assert.equal(detectSizeSystem('Formal shirts', 'Checked Shirt'), 'letter');

  const pantRows = buildSizeRowsForSystem('numeric');
  assert.deepEqual(
    pantRows.map((r) => r.size),
    ['28', '30', '32', '34', '36', '38', '40', '42'],
  );
  assert.ok(pantRows.every((r) => r.enabled));

  const letterRows = buildSizeRowsForSystem('letter');
  assert.deepEqual(
    letterRows.map((r) => r.size),
    ['S', 'M', 'L', 'XL', 'XXL'],
  );

  // Numeric sizes including 29 and 44 sort in ascending numeric order across products
  const grouped = groupProductsByName([
    { id: '1', name: 'Denim Pant', category: 'Jeans', brand: '', size: '44', color: '', price: 1499, cost: 700, mrp: 1499, gst: 0, stock: 2, min: 1, sku: 'J-44', image: '', supplier: '', hsn: '' },
    { id: '2', name: 'Denim Pant', category: 'Jeans', brand: '', size: '28', color: '', price: 1499, cost: 700, mrp: 1499, gst: 0, stock: 4, min: 1, sku: 'J-28', image: '', supplier: '', hsn: '' },
    { id: '3', name: 'Denim Pant', category: 'Jeans', brand: '', size: '32', color: '', price: 1499, cost: 700, mrp: 1499, gst: 0, stock: 6, min: 1, sku: 'J-32', image: '', supplier: '', hsn: '' },
    { id: '4', name: 'Denim Pant', category: 'Jeans', brand: '', size: '29', color: '', price: 1499, cost: 700, mrp: 1499, gst: 0, stock: 3, min: 1, sku: 'J-29', image: '', supplier: '', hsn: '' },
  ]);
  assert.deepEqual(
    grouped[0].variants.map((v) => v.size),
    ['28', '29', '32', '44'],
  );
});

test('applyProductGroupUpdate updates all variant details, prices, and stock quantities with movements', () => {
  const mk = (id, size, stock) => ({
    id,
    name: '5-SLEEVE 1',
    category: '5-Sleeve 1',
    brand: '',
    size,
    color: '',
    price: 395,
    cost: 200,
    mrp: 395,
    gst: 0,
    stock,
    min: 5,
    sku: `5S-${size}`,
    image: '',
    supplier: '',
    hsn: '',
  });
  const state = {
    products: [mk('s', 'S', 0), mk('m', 'M', 1), mk('l', 'L', 4), mk('xl', 'XL', 7), mk('xxl', 'XXL', 5)],
    categories: ['5-Sleeve 1'],
    movements: [],
  };

  const res = applyProductGroupUpdate(state, {
    originalGroupName: '5-SLEEVE 1',
    name: '5-SLEEVE 1',
    category: '5-Sleeve 1',
    brand: 'Hitler',
    supplier: '',
    hsn: '',
    min: 5,
    variants: [
      { id: 's', size: 'S', color: '', cost: 210, mrp: 420, stock: 6 },
      { id: 'm', size: 'M', color: '', cost: 210, mrp: 420, stock: 5 },
      { id: 'l', size: 'L', color: '', cost: 210, mrp: 420, stock: 4 },
      { id: 'xl', size: 'XL', color: '', cost: 210, mrp: 420, stock: 10 },
      { id: 'xxl', size: 'XXL', color: '', cost: 210, mrp: 420, stock: 5 },
    ],
  });

  assert.equal(res.error, undefined);
  assert.equal(res.changedQtyCount, 3);
  assert.equal(res.nextState.products.find((p) => p.id === 's')?.stock, 6);
  assert.equal(res.nextState.products.find((p) => p.id === 's')?.mrp, 420);
  assert.equal(res.nextState.products.find((p) => p.id === 's')?.cost, 210);
  assert.equal(res.nextState.products.find((p) => p.id === 'xl')?.brand, 'Hitler');
  assert.equal(res.nextState.movements?.length, 3);

  // Duplicate size inside group is rejected
  const dupSize = applyProductGroupUpdate(state, {
    originalGroupName: '5-SLEEVE 1',
    name: '5-SLEEVE 1',
    category: '5-Sleeve 1',
    brand: '',
    supplier: '',
    hsn: '',
    min: 5,
    variants: [
      { id: 's', size: 'M', color: '', cost: 200, mrp: 395, stock: 0 },
      { id: 'm', size: 'M', color: '', cost: 200, mrp: 395, stock: 1 },
    ],
  });
  assert.match(dupSize.error || '', /Duplicate size/);
});
