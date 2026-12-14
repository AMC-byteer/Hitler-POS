export const FACE_TEMPLATE_PREFIX = 'face-v2:';

export type FacePoseId = 'center' | 'left' | 'right' | 'up' | 'confirm';

export type FacePoseStep = {
  id: FacePoseId;
  title: string;
  instruction: string;
};

export const ENROLL_POSE_STEPS: FacePoseStep[] = [
  {
    id: 'center',
    title: '1 / 5 · Look Straight',
    instruction: 'Center your face inside the circle and look directly at the camera.',
  },
  {
    id: 'left',
    title: '2 / 5 · Turn Left',
    instruction: 'Slowly turn your head slightly to the LEFT inside the ring.',
  },
  {
    id: 'right',
    title: '3 / 5 · Turn Right',
    instruction: 'Slowly turn your head slightly to the RIGHT inside the ring.',
  },
  {
    id: 'up',
    title: '4 / 5 · Tilt Up',
    instruction: 'Slightly lift your chin UP while keeping your face in the circle.',
  },
  {
    id: 'confirm',
    title: '5 / 5 · Hold Steady',
    instruction: 'Look straight again and hold steady to lock your high-security Face ID.',
  },
];

export const VERIFY_POSE_STEPS: {
  id: 'center' | 'liveness';
  title: string;
  instruction: string;
}[] = [
  {
    id: 'center',
    title: '1 / 2 · Center Face',
    instruction: 'Position your face inside the circle in clear lighting.',
  },
  {
    id: 'liveness',
    title: '2 / 2 · Live Confirm',
    instruction: 'Slightly nod or turn your head a bit to confirm live presence.',
  },
];

export type StoredFaceTemplate = {
  v: 2;
  poses: Record<string, number[]>;
  photo?: string;
  createdAt: string;
};

export type FrameAnalysis = {
  ok: boolean;
  reason?: string;
  meanLuma: number;
  stdLuma: number;
  edgeEnergy: number;
  skinRatio: number;
  centroidX: number; // -1..1 within oval ROI
  centroidY: number; // -1..1 within oval ROI
  motionDelta: number; // mean abs diff vs previous ROI
  descriptor: number[]; // 80-dim quantized (-127..127)
};

function clampInt8(v: number): number {
  return Math.max(-127, Math.min(127, Math.round(v)));
}

function zNormalize(vec: number[]): number[] {
  const n = vec.length;
  if (!n) return [];
  let sum = 0;
  for (let i = 0; i < n; i++) sum += vec[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const d = vec[i] - mean;
    sq += d * d;
  }
  const std = Math.sqrt(sq / n);
  if (std < 1e-5) return vec.map(() => 0);
  return vec.map((v) => (v - mean) / std);
}

/**
 * Computes cosine similarity (-1..1) between two equal-length vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 1e-8 ? dot / denom : 0;
}

/**
 * Builds an 80-dimensional illumination-tolerant face descriptor from a 16x16 grayscale ROI grid:
 * - 64 normalized luminance bins (8x8 averaged blocks)
 * - 16 horizontal/vertical edge gradient bins (4x4 blocks)
 */
export function extractFaceDescriptorFromGrid(luma16: number[]): number[] {
  if (luma16.length !== 256) return new Array(80).fill(0);

  // 8x8 luminance averages (each cell aggregates 2x2 pixels from the 16x16 grid)
  const luma8: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const idx00 = y * 2 * 16 + x * 2;
      const avg =
        (luma16[idx00] +
          luma16[idx00 + 1] +
          luma16[idx00 + 16] +
          luma16[idx00 + 17]) /
        4;
      luma8.push(avg);
    }
  }
  const normLuma = zNormalize(luma8);

  // 4x4 directional edge energy on the 8x8 grid
  const grad16: number[] = [];
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const x0 = gx * 2;
      const y0 = gy * 2;
      let acc = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const cx = Math.min(6, x0 + dx);
          const cy = Math.min(6, y0 + dy);
          const gxDiff = luma8[cy * 8 + cx + 1] - luma8[cy * 8 + cx];
          const gyDiff = luma8[(cy + 1) * 8 + cx] - luma8[cy * 8 + cx];
          acc += Math.sqrt(gxDiff * gxDiff + gyDiff * gyDiff);
        }
      }
      grad16.push(acc / 4);
    }
  }
  const normGrad = zNormalize(grad16);

  return [...normLuma, ...normGrad].map((v) => clampInt8(v * 38));
}

export function compareDescriptors(live: number[], stored: number[]): number {
  if (live.length < 80 || stored.length < 80) return 0;
  const lumaSim = cosineSimilarity(live.slice(0, 64), stored.slice(0, 64));
  const gradSim = cosineSimilarity(live.slice(64, 80), stored.slice(64, 80));
  return Math.max(0, Math.min(1, 0.72 * ((lumaSim + 1) / 2) + 0.28 * ((gradSim + 1) / 2)));
}

export function serializeFaceTemplate(
  poses: Record<string, number[]>,
  photo?: string,
  createdAt = new Date().toISOString(),
): string {
  const payload: StoredFaceTemplate = {
    v: 2,
    poses,
    ...(photo && photo.startsWith('data:image/') ? { photo } : {}),
    createdAt,
  };
  return FACE_TEMPLATE_PREFIX + JSON.stringify(payload);
}

export function getFaceTemplatePhoto(credentialId?: string): string | null {
  const tmpl = parseFaceTemplate(credentialId);
  return tmpl?.photo && tmpl.photo.startsWith('data:image/')
    ? tmpl.photo
    : null;
}

export function attachPhotoToFaceTemplate(
  credentialId: string,
  photo: string,
): string {
  if (!photo || !photo.startsWith('data:image/')) return credentialId;
  const tmpl = parseFaceTemplate(credentialId);
  if (!tmpl) return credentialId;
  if (tmpl.photo && tmpl.photo.startsWith('data:image/')) return credentialId;
  return serializeFaceTemplate(tmpl.poses, photo, tmpl.createdAt);
}

export function parseFaceTemplate(
  credentialId?: string,
): StoredFaceTemplate | null {
  if (!credentialId || !credentialId.startsWith(FACE_TEMPLATE_PREFIX)) {
    return null;
  }
  try {
    const raw = JSON.parse(credentialId.slice(FACE_TEMPLATE_PREFIX.length));
    if (raw?.v === 2 && raw?.poses && typeof raw.poses === 'object') {
      return raw as StoredFaceTemplate;
    }
    return null;
  } catch {
    return null;
  }
}

export function isCameraFaceCredential(credentialId?: string): boolean {
  return parseFaceTemplate(credentialId) !== null;
}

export type FaceVerifyResult = {
  matched: boolean;
  score: number;
  bestPose?: string;
  reason?: string;
};

/**
 * Verifies live captured face descriptor(s) against the target staff member's stored multi-angle
 * face template and checks cross-profile margin so another enrolled staff face is rejected.
 */
export function verifyAgainstStoredTemplate(
  targetCredentialId: string | undefined,
  liveDescriptors: number[][],
  otherStaffCredentials: { name: string; credentialId?: string }[] = [],
  threshold = 0.77,
): FaceVerifyResult {
  const target = parseFaceTemplate(targetCredentialId);
  if (!target) {
    return {
      matched: false,
      score: 0,
      reason: 'No camera Face ID enrolled for this account yet.',
    };
  }
  const targetPoses = Object.entries(target.poses).filter(
    ([, vec]) => Array.isArray(vec) && vec.length >= 80,
  );
  if (!targetPoses.length || !liveDescriptors.length) {
    return {
      matched: false,
      score: 0,
      reason: 'Missing valid face sample to verify.',
    };
  }

  let bestScore = 0;
  let bestPose = '';
  for (const live of liveDescriptors) {
    for (const [poseName, storedVec] of targetPoses) {
      const sim = compareDescriptors(live, storedVec);
      if (sim > bestScore) {
        bestScore = sim;
        bestPose = poseName;
      }
    }
  }

  if (bestScore < threshold) {
    return {
      matched: false,
      score: bestScore,
      bestPose,
      reason: `Face did not match enrolled profile (${Math.round(bestScore * 100)}% match, minimum ${Math.round(threshold * 100)}% required).`,
    };
  }

  // Imposter margin check against other enrolled staff profiles
  for (const other of otherStaffCredentials) {
    const otherTmpl = parseFaceTemplate(other.credentialId);
    if (!otherTmpl) continue;
    let otherBest = 0;
    for (const live of liveDescriptors) {
      for (const storedVec of Object.values(otherTmpl.poses)) {
        const sim = compareDescriptors(live, storedVec);
        if (sim > otherBest) otherBest = sim;
      }
    }
    if (otherBest > bestScore + 0.03) {
      return {
        matched: false,
        score: bestScore,
        bestPose,
        reason: `Face resembles ${other.name} more closely (${Math.round(otherBest * 100)}% vs ${Math.round(bestScore * 100)}%). Check selected staff account.`,
      };
    }
  }

  return {
    matched: true,
    score: bestScore,
    bestPose,
  };
}

/**
 * Extracts and validates the centered oval face ROI directly from a live <video> element.
 */
export function analyzeVideoFrame(
  videoEl: HTMLVideoElement,
  scratchCanvas: HTMLCanvasElement,
  prevLuma16: number[] | null,
): { analysis: FrameAnalysis; nextLuma16: number[] } {
  const vw = videoEl.videoWidth || 320;
  const vh = videoEl.videoHeight || 240;

  // Centered portrait face oval ROI (middle 46% width x 64% height)
  const roiW = Math.max(32, Math.floor(vw * 0.46));
  const roiH = Math.max(32, Math.floor(vh * 0.64));
  const sx = Math.floor((vw - roiW) / 2);
  const sy = Math.floor((vh - roiH) / 2);

  scratchCanvas.width = 16;
  scratchCanvas.height = 16;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      analysis: {
        ok: false,
        reason: 'Camera canvas unavailable',
        meanLuma: 0,
        stdLuma: 0,
        edgeEnergy: 0,
        skinRatio: 0,
        centroidX: 0,
        centroidY: 0,
        motionDelta: 0,
        descriptor: new Array(80).fill(0),
      },
      nextLuma16: [],
    };
  }

  ctx.drawImage(videoEl, sx, sy, roiW, roiH, 0, 0, 16, 16);
  const img = ctx.getImageData(0, 0, 16, 16).data;

  const luma16: number[] = new Array(256);
  let sum = 0;
  let skinHits = 0;
  let weightSum = 0;
  let wx = 0;
  let wy = 0;

  for (let i = 0; i < 256; i++) {
    const r = img[i * 4];
    const g = img[i * 4 + 1];
    const b = img[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    luma16[i] = y;
    sum += y;

    // Broad human skin-tone chromatic range inside center oval (works across all skin tones)
    const xPos = i % 16;
    const pyPos = Math.floor(i / 16);
    if (xPos >= 3 && xPos <= 12 && pyPos >= 2 && pyPos <= 13) {
      if (r > 40 && g > 25 && b > 15 && r >= b * 0.9 && Math.max(r, g, b) - Math.min(r, g, b) >= 6) {
        skinHits++;
      }
    }
    const nx = (xPos - 7.5) / 7.5;
    const ny = (pyPos - 7.5) / 7.5;
    weightSum += y;
    wx += nx * y;
    wy += ny * y;
  }

  const meanLuma = sum / 256;
  let sq = 0;
  for (let i = 0; i < 256; i++) {
    const d = luma16[i] - meanLuma;
    sq += d * d;
  }
  const stdLuma = Math.sqrt(sq / 256);

  // Measure internal facial edge structure (eyes/nose/mouth contrast)
  let edgeSum = 0;
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      const gx = Math.abs(luma16[y * 16 + x + 1] - luma16[y * 16 + x - 1]);
      const gy = Math.abs(luma16[(y + 1) * 16 + x] - luma16[(y - 1) * 16 + x]);
      edgeSum += gx + gy;
    }
  }
  const edgeEnergy = edgeSum / 144;
  const skinRatio = skinHits / 120;

  let motionDelta = 0;
  if (prevLuma16 && prevLuma16.length === 256) {
    let diffAcc = 0;
    for (let i = 0; i < 256; i++) {
      diffAcc += Math.abs(luma16[i] - prevLuma16[i]);
    }
    motionDelta = diffAcc / 256;
  }

  const centroidX = weightSum > 1 ? wx / weightSum : 0;
  const centroidY = weightSum > 1 ? wy / weightSum : 0;

  let ok = true;
  let reason: string | undefined;
  if (meanLuma < 28) {
    ok = false;
    reason = 'Too dark — uncover camera or face brighter light.';
  } else if (meanLuma > 242) {
    ok = false;
    reason = 'Too bright / glare — step away from direct backlight.';
  } else if (stdLuma < 11 || edgeEnergy < 6) {
    ok = false;
    reason = 'No face detected — look straight into the circle.';
  } else if (skinRatio < 0.16) {
    ok = false;
    reason = 'Center your face clearly inside the green circle.';
  }

  return {
    analysis: {
      ok,
      reason,
      meanLuma,
      stdLuma,
      edgeEnergy,
      skinRatio,
      centroidX,
      centroidY,
      motionDelta,
      descriptor: extractFaceDescriptorFromGrid(luma16),
    },
    nextLuma16: luma16,
  };
}

/**
 * Captures a compact centered portrait JPEG thumbnail from a live <video> element
 * for staff directory display without inflating database size.
 */
export function captureFaceThumbnail(
  videoEl: HTMLVideoElement,
  size = 128,
): string | undefined {
  try {
    const vw = videoEl.videoWidth || 0;
    const vh = videoEl.videoHeight || 0;
    if (!vw || !vh) return undefined;
    const crop = Math.max(48, Math.floor(Math.min(vw, vh) * 0.78));
    const sx = Math.max(0, Math.floor((vw - crop) / 2));
    const sy = Math.max(0, Math.floor((vh - crop) / 2));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, sx, sy, crop, crop, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    return dataUrl.startsWith('data:image/') ? dataUrl : undefined;
  } catch {
    return undefined;
  }
}
