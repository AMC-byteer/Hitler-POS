import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppReceiptText,
  buildWhatsAppSendUrl,
  formatWhatsAppPhone,
  resolveSalePhone,
} from './src/lib/whatsapp-receipt.ts';

test('formatWhatsAppPhone normalizes 10-digit, 0-prefixed, and spaced Indian mobile numbers', () => {
  assert.equal(formatWhatsAppPhone('9633746591'), '919633746591');
  assert.equal(formatWhatsAppPhone('09633746591'), '919633746591');
  assert.equal(formatWhatsAppPhone('+91 96337 46591'), '919633746591');
  assert.equal(formatWhatsAppPhone('12345'), '');
});

test('resolveSalePhone finds phone from sale, customer directory, or raw customer number', () => {
  const customers = [
    { name: 'Arun', phone: '9876543210' },
    { name: 'Meera', phone: '' },
  ];
  assert.equal(
    resolveSalePhone({ customer: 'Arun', customerPhone: '9988776655' }, customers),
    '9988776655',
  );
  assert.equal(resolveSalePhone({ customer: 'Arun' }, customers), '9876543210');
  assert.equal(resolveSalePhone({ customer: '9633746591' }, customers), '9633746591');
  assert.equal(resolveSalePhone({ customer: 'Meera' }, customers), '');
});

test('buildWhatsAppSendUrl creates direct wa.me link with full receipt text', () => {
  const sale = {
    id: 'INV-1025',
    date: '2026-12-14T09:10:00.000Z',
    customer: '9633746591',
    customerPhone: '9633746591',
    items: [
      {
        product: {
          id: 'p1',
          name: 'Linen Shirt',
          category: 'Linen shirts',
          brand: '',
          size: 'M',
          color: 'White',
          price: 1000,
          cost: 500,
          mrp: 1000,
          gst: 0,
          stock: 10,
          min: 2,
          sku: 'SKU-1',
          image: '',
          supplier: '',
          hsn: '',
        },
        qty: 1,
        discount: 100,
      },
    ],
    mrpTotal: 1000,
    subtotal: 900,
    discount: 100,
    afterDiscount: 900,
    tax: 0,
    total: 900,
    payment: 'UPI',
    cashier: 'Karthi',
  };
  const settings = {
    name: 'HITLER POS',
    address: 'Main Road',
    phone: '9000000000',
    gstin: '',
    prefix: 'INV',
    gst: 0,
    inclusive: true,
    upi: '',
    accent: '#059669',
    theme: 'light',
    policy: 'Returns accepted within 7 days.',
    logo: '',
    printer: '80mm',
  };

  const text = buildWhatsAppReceiptText(sale, settings);
  assert.match(text, /HITLER POS/);
  assert.match(text, /INV-1025/);
  assert.match(text, /Linen Shirt/);
  assert.match(text, /Grand Total/);

  const url = buildWhatsAppSendUrl('9633746591', text);
  assert.ok(url?.startsWith('https://wa.me/919633746591?text='));
  assert.equal(buildWhatsAppSendUrl('123', text), null);
});
