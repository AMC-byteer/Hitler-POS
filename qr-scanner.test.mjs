import test from 'node:test';
import assert from 'node:assert/strict';
import { BOLD_QR_OPTIONS } from './src/lib/fast-qr-scanner.ts';

test('BOLD_QR_OPTIONS uses low error correction and crisp quiet zone for bold thermal QRs', () => {
  assert.equal(BOLD_QR_OPTIONS.errorCorrectionLevel, 'L');
  assert.equal(BOLD_QR_OPTIONS.margin, 2);
  assert.ok(BOLD_QR_OPTIONS.scale >= 14);
  assert.equal(BOLD_QR_OPTIONS.color.dark, '#000000');
  assert.equal(BOLD_QR_OPTIONS.color.light, '#ffffff');
});
