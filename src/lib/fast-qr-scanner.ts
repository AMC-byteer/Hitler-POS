/**
 * Bold, high-contrast QR code settings optimized for 203-DPI thermal printers (TVS LP 46 NEO)
 * and instant mobile camera lock-on: low error correction yields thicker/larger modules,
 * with a clean 2-module quiet zone on pure #000/#fff contrast.
 */
export const BOLD_QR_OPTIONS = {
  scale: 14,
  margin: 2,
  errorCorrectionLevel: 'L' as const,
  color: {
    dark: '#000000',
    light: '#ffffff',
  },
};

export type ScannerControls = {
  stop: () => void;
};

type NativeBarcodeDetector = {
  detect: (
    source: ImageBitmapSource,
  ) => Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = {
  new (opts?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

const TARGET_FORMATS = ['qr_code', 'code_128', 'ean_13', 'ean_8', 'upc_a'] as const;

let zxingImportPromise: Promise<typeof import('@zxing/browser')> | null = null;

/** Preloads @zxing/browser ahead of time so opening Scan has zero cold-start delay. */
export function preloadFastQrScanner(): void {
  if (!zxingImportPromise) {
    zxingImportPromise = import('@zxing/browser').catch((err) => {
      zxingImportPromise = null;
      throw err;
    });
  }
}

/**
 * Picks the best camera stream for instant QR/barcode scanning:
 * uses rear camera immediately without waiting for full device enumeration unless
 * switching cameras explicitly.
 */
async function openPreferredCameraStream(
  cameraOffset: number,
): Promise<MediaStream> {
  const highResConstraints: MediaTrackConstraints = {
    width: { ideal: 1280, max: 1920 },
    height: { ideal: 720, max: 1080 },
    frameRate: { ideal: 30 },
  };

  if (cameraOffset === 0) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          ...highResConstraints,
        },
        audio: false,
      });
    } catch {
      // Fallback below
    }
  }

  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'videoinput',
    );
    if (devices.length) {
      const sorted = [...devices].sort(
        (a, b) =>
          Number(/back|rear|environment/i.test(b.label)) -
          Number(/back|rear|environment/i.test(a.label)),
      );
      const chosen = sorted[cameraOffset % sorted.length];
      if (chosen?.deviceId) {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: chosen.deviceId },
            ...highResConstraints,
          },
          audio: false,
        });
      }
    }
  } catch {
    // Fallback below
  }

  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' } },
    audio: false,
  });
}

function applyContinuousAutofocus(stream: MediaStream): void {
  const track = stream.getVideoTracks()[0];
  if (!track?.applyConstraints) return;
  try {
    const caps = track.getCapabilities?.() as
      | (MediaTrackCapabilities & { focusMode?: string[] })
      | undefined;
    if (caps?.focusMode?.includes('continuous')) {
      void track.applyConstraints({
        advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
      });
    }
  } catch {}
}

/** Stretches luminance on a cropped ROI canvas so faint thermal QRs become pure crisp black/white. */
export function drawHighContrastRoi(
  videoEl: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  targetSize = 480,
  enhanceContrast = false,
): boolean {
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  if (!vw || !vh) return false;
  const side = Math.max(160, Math.floor(Math.min(vw, vh) * 0.64));
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);
  canvas.width = targetSize;
  canvas.height = targetSize;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(videoEl, sx, sy, side, side, 0, 0, targetSize, targetSize);

  if (enhanceContrast) {
    try {
      const img = ctx.getImageData(0, 0, targetSize, targetSize);
      const data = img.data;
      let min = 255;
      let max = 0;
      for (let i = 0; i < data.length; i += 16) {
        const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
        if (lum < min) min = lum;
        if (lum > max) max = lum;
      }
      const span = max - min;
      if (span > 24 && span < 210) {
        const scale = 255 / span;
        for (let i = 0; i < data.length; i += 4) {
          const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
          const v = Math.max(0, Math.min(255, ((lum - min) * scale) | 0));
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        }
        ctx.putImageData(img, 0, 0);
      }
    } catch {}
  }
  return true;
}

/**
 * Starts ultra-fast QR/barcode scanning using hardware BarcodeDetector (when supported)
 * alternating full-frame & centered ROI, with an automatic parallel contrast-stretched
 * ZXing fallback after 650ms so every Android phone locks on quickly.
 */
export async function startFastQrScanner(
  videoEl: HTMLVideoElement,
  cameraOffset: number,
  onDetect: (text: string) => void,
): Promise<ScannerControls> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API unavailable');
  }

  preloadFastQrScanner();
  const stream = await openPreferredCameraStream(cameraOffset);
  applyContinuousAutofocus(stream);

  let stopped = false;
  let zxingControls: { stop: () => void } | null = null;
  let nativeTimer: number | null = null;
  let fallbackTimer: number | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (nativeTimer !== null) {
      window.clearTimeout(nativeTimer);
      nativeTimer = null;
    }
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    try {
      zxingControls?.stop();
    } catch {}
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
  };

  const emit = (raw: string | undefined) => {
    const text = (raw || '').trim();
    if (!text || stopped) return false;
    stop();
    onDetect(text);
    return true;
  };

  videoEl.srcObject = stream;
  await videoEl.play().catch(() => {});

  const Detector = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  ).BarcodeDetector;

  if (Detector) {
    try {
      const supported = Detector.getSupportedFormats
        ? await Detector.getSupportedFormats().catch(() => [...TARGET_FORMATS])
        : [...TARGET_FORMATS];
      const formats = TARGET_FORMATS.filter((f) => supported.includes(f));
      if (formats.length) {
        const detector = new Detector({ formats });
        const roiCanvas = document.createElement('canvas');
        const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });
        let frame = 0;

        // If native BarcodeDetector fails to lock quickly (e.g. cold MLKit / glare),
        // run high-contrast ZXing canvas pass in parallel at 220ms cadence.
        const startZxingAssist = async () => {
          if (stopped || !roiCtx) return;
          try {
            const { BrowserMultiFormatReader, BarcodeFormat } = await (
              zxingImportPromise ?? import('@zxing/browser')
            );
            if (stopped) return;
            const reader = new BrowserMultiFormatReader();
            reader.possibleFormats = [
              BarcodeFormat.QR_CODE,
              BarcodeFormat.CODE_128,
              BarcodeFormat.EAN_13,
              BarcodeFormat.EAN_8,
              BarcodeFormat.UPC_A,
            ];
            const assistCanvas = document.createElement('canvas');
            const assistCtx = assistCanvas.getContext('2d', { willReadFrequently: true });
            const assistTick = () => {
              if (stopped || !assistCtx) return;
              if (
                videoEl.readyState >= 2 &&
                drawHighContrastRoi(videoEl, assistCanvas, assistCtx, 420, true)
              ) {
                try {
                  const res = reader.decodeFromCanvas(assistCanvas);
                  if (emit(res?.getText())) return;
                } catch {}
              }
              if (!stopped) {
                fallbackTimer = window.setTimeout(assistTick, 200);
              }
            };
            assistTick();
          } catch {}
        };

        fallbackTimer = window.setTimeout(() => {
          void startZxingAssist();
        }, 650);

        const tick = async () => {
          if (stopped) return;
          if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
            try {
              const useRoi = frame % 2 === 1 && roiCtx !== null;
              frame += 1;
              if (useRoi && roiCtx) {
                drawHighContrastRoi(videoEl, roiCanvas, roiCtx, 480, frame % 4 === 3);
                const hits = await detector.detect(roiCanvas);
                if (emit(hits.find((h) => h.rawValue)?.rawValue)) return;
              } else {
                const hits = await detector.detect(videoEl);
                if (emit(hits.find((h) => h.rawValue)?.rawValue)) return;
              }
            } catch {}
          }
          if (!stopped) {
            nativeTimer = window.setTimeout(() => {
              void tick();
            }, 32);
          }
        };
        void tick();
        return { stop };
      }
    } catch {
      // Fall through to @zxing/browser
    }
  }

  const { BrowserMultiFormatReader, BarcodeFormat } = await (
    zxingImportPromise ?? import('@zxing/browser')
  );
  if (stopped) return { stop };

  const reader = new BrowserMultiFormatReader(undefined, {
    delayBetweenScanAttempts: 40,
    delayBetweenScanSuccess: 120,
  });
  reader.possibleFormats = [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.CODE_128,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
  ];
  zxingControls = await reader.decodeFromStream(stream, videoEl, (result) => {
    if (result && !stopped) {
      emit(result.getText());
    }
  });

  if (stopped) {
    try {
      zxingControls.stop();
    } catch {}
  }

  return { stop };
}
