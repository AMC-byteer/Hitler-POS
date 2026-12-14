import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanCatalogLabel,
  dedupeCategories,
  findDuplicateCategory,
  findDuplicateProductName,
  normalizeCatalogLabel,
} from './src/lib/catalog-validation.ts';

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
