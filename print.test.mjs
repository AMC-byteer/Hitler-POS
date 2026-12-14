import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoicePrintCss,
  buildLabelPrintCss,
  buildPrintDocumentHtml,
  parseLabelDimensions,
} from './src/lib/print.ts';

test('parseLabelDimensions strips invalid spaces from label size units', () => {
  assert.deepEqual(parseLabelDimensions('50 × 30 mm'), {
    width: 50,
    height: 30,
    widthMm: '50mm',
    minHeightMm: '30mm',
  });
  assert.deepEqual(parseLabelDimensions('70 × 40 mm'), {
    width: 70,
    height: 40,
    widthMm: '70mm',
    minHeightMm: '40mm',
  });
  assert.deepEqual(parseLabelDimensions('100 × 50 mm'), {
    width: 100,
    height: 50,
    widthMm: '100mm',
    minHeightMm: '50mm',
  });
});

test('buildLabelPrintCss emits exact @page thermal dimensions for TVS LP 46 NEO 1-up, 2-up, and A4', () => {
  const thermal1 = buildLabelPrintCss('50 × 30 mm', 'thermal-1up');
  assert.match(thermal1, /@page\s*\{\s*size:\s*50mm 30mm;\s*margin:\s*0;\s*\}/);
  assert.match(thermal1, /page-break-after:\s*always/);

  const thermal2 = buildLabelPrintCss('50 × 30 mm', 'thermal-2up');
  assert.match(thermal2, /@page\s*\{\s*size:\s*102mm 30mm;\s*margin:\s*0;\s*\}/);

  const a4 = buildLabelPrintCss('50 × 30 mm', 'a4');
  assert.match(a4, /@page\s*\{\s*size:\s*A4;\s*margin:\s*7mm;\s*\}/);
});

test('buildPrintDocumentHtml wraps printable markup in white paginated print document', () => {
  const html = buildPrintDocumentHtml({
    title: 'Product QR Labels',
    bodyHtml: '<div class="labels-print"><div class="print-label">SKU-1</div></div>',
    extraCss: buildInvoicePrintCss('80mm'),
  });
  assert.match(html, /Product QR Labels/);
  assert.match(html, /width:\s*80mm/);
  assert.match(html, /width:\s*72mm/);
  assert.match(html, /SKU-1/);
});
