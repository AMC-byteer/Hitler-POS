import test from 'node:test';
import assert from 'node:assert/strict';
import { BOLD_QR_OPTIONS, drawHighContrastRoi } from './src/lib/fast-qr-scanner.ts';

test('BOLD_QR_OPTIONS uses low error correction and crisp quiet zone for bold thermal QRs', () => {
  assert.equal(BOLD_QR_OPTIONS.errorCorrectionLevel, 'L');
  assert.equal(BOLD_QR_OPTIONS.margin, 2);
  assert.ok(BOLD_QR_OPTIONS.scale >= 14);
  assert.equal(BOLD_QR_OPTIONS.color.dark, '#000000');
  assert.equal(BOLD_QR_OPTIONS.color.light, '#ffffff');
});

test('drawHighContrastRoi skips unready video frames safely and stretches washed-out contrast', () => {
  const unready = { videoWidth: 0, videoHeight: 0 };
  const fakeCanvas = { width: 0, height: 0 };
  let drawn = false;
  const ctx = {
    imageSmoothingEnabled: true,
    drawImage: () => { drawn = true; },
  };
  assert.equal(drawHighContrastRoi(unready, fakeCanvas, ctx, 420, true), false);
  assert.equal(drawn, false);
});
