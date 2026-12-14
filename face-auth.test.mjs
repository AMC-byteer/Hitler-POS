import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachPhotoToFaceTemplate,
  extractFaceDescriptorFromGrid,
  getFaceTemplatePhoto,
  serializeFaceTemplate,
  parseFaceTemplate,
  isCameraFaceCredential,
  verifyAgainstStoredTemplate,
} from './src/lib/face-auth.ts';

function makeSyntheticFaceGrid(seedOffset = 0, brightnessScale = 1) {
  const grid = new Array(256);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Symmetrical facial structure (eyes dark, nose bridge bright, mouth dark)
      const dx = Math.abs(x - 7.5);
      let val = 140 - dx * 6 + Math.sin(y * 0.4 + seedOffset) * 18;
      if (y >= 4 && y <= 6 && dx >= 2 && dx <= 4) val -= 55; // eye sockets
      if (y >= 6 && y <= 10 && dx <= 1.5) val += 35; // nose bridge
      if (y >= 11 && y <= 12 && dx <= 3) val -= 40; // mouth band
      grid[y * 16 + x] = Math.max(10, Math.min(245, val * brightnessScale));
    }
  }
  return grid;
}

function makeDifferentFaceGrid() {
  const grid = new Array(256);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Opposite spatial profile (asymmetric bright patches and diagonal stripes)
      const val =
        120 +
        (x < 8 ? 55 : -55) +
        (y < 8 ? -35 : 35) +
        ((x + y) % 3 === 0 ? 30 : -20);
      grid[y * 16 + x] = Math.max(10, Math.min(245, val));
    }
  }
  return grid;
}

test('camera Face ID serializes all 5 poses and verifies matching face under lighting change', () => {
  const poses = {
    center: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0, 1)),
    left: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.25, 0.98)),
    right: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(-0.25, 1.02)),
    up: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.12, 1.05)),
    confirm: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.02, 0.95)),
  };

  const credentialId = serializeFaceTemplate(poses);
  assert.equal(isCameraFaceCredential(credentialId), true);
  assert.equal(Object.keys(parseFaceTemplate(credentialId)?.poses ?? {}).length, 5);

  const liveBright = extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.03, 1.25));
  const result = verifyAgainstStoredTemplate(credentialId, [liveBright]);
  assert.equal(result.matched, true);
  assert.ok(result.score >= 0.77);
});

test('camera Face ID rejects a different face or imposter profile', () => {
  const targetCred = serializeFaceTemplate({
    center: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0, 1)),
    left: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.2, 1)),
    right: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(-0.2, 1)),
    up: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.1, 1)),
    confirm: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0, 1)),
  });

  const wrongPersonLive = extractFaceDescriptorFromGrid(makeDifferentFaceGrid());
  const mismatch = verifyAgainstStoredTemplate(targetCred, [wrongPersonLive]);
  assert.equal(mismatch.matched, false);
  assert.match(mismatch.reason || '', /did not match/i);

  // Also test cross-staff imposter detection
  const otherCred = serializeFaceTemplate({
    center: extractFaceDescriptorFromGrid(makeDifferentFaceGrid()),
  });
  const imposterResult = verifyAgainstStoredTemplate(
    targetCred,
    [wrongPersonLive],
    [{ name: 'Meera', credentialId: otherCred }],
    0.4,
  );
  assert.equal(imposterResult.matched, false);
  assert.match(imposterResult.reason || '', /Meera/);
});

test('face template embeds and upgrades staff face thumbnail without breaking verification', () => {
  const poses = {
    center: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0, 1)),
    confirm: extractFaceDescriptorFromGrid(makeSyntheticFaceGrid(0.01, 1)),
  };
  const fakePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

  const enrolledWithPhoto = serializeFaceTemplate(poses, fakePhoto);
  assert.equal(getFaceTemplatePhoto(enrolledWithPhoto), fakePhoto);
  assert.equal(verifyAgainstStoredTemplate(enrolledWithPhoto, [poses.center]).matched, true);

  const legacyWithoutPhoto = serializeFaceTemplate(poses);
  assert.equal(getFaceTemplatePhoto(legacyWithoutPhoto), null);
  const upgraded = attachPhotoToFaceTemplate(legacyWithoutPhoto, fakePhoto);
  assert.equal(getFaceTemplatePhoto(upgraded), fakePhoto);
  assert.equal(verifyAgainstStoredTemplate(upgraded, [poses.center]).matched, true);
});
