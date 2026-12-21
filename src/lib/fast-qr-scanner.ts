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

type BarcodeDetectorCtor = new (opts?: {
  formats?: string[];
}) => NativeBarcodeDetector;

/**
 * Picks the best camera stream for instant QR/barcode scanning:
 * uses rear camera immediately without waiting for full device enumeration unless
 * switching cameras explicitly.
 */
async function openPreferredCameraStream(
  cameraOffset: number,
): Promise<MediaStream> {
  const highResConstraints: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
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

/**
 * Starts ultra-fast QR/barcode scanning using hardware-accelerated BarcodeDetector
 * when supported (Android Chrome/Edge/WebView), or fast ZXing QR/1D scanning at 60ms cadence.
 */
export async function startFastQrScanner(
  videoEl: HTMLVideoElement,
  cameraOffset: number,
  onDetect: (text: string) => void,
): Promise<ScannerControls> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API unavailable');
  }

  const stream = await openPreferredCameraStream(cameraOffset);
  applyContinuousAutofocus(stream);

  let stopped = false;
  let zxingControls: { stop: () => void } | null = null;
  let rafOrTimer: number | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rafOrTimer !== null) {
      window.clearTimeout(rafOrTimer);
      rafOrTimer = null;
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

  videoEl.srcObject = stream;
  await videoEl.play().catch(() => {});

  const Detector = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  ).BarcodeDetector;

  if (Detector) {
    try {
      const detector = new Detector({
        formats: ['qr_code', 'code_128', 'ean_13', 'ean_8', 'upc_a'],
      });
      const roiCanvas = document.createElement('canvas');
      const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        if (stopped) return;
        if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
          try {
            const hits = await detector.detect(videoEl);
            const value = hits.find((h) => h.rawValue)?.rawValue?.trim();
            if (value && !stopped) {
              stop();
              onDetect(value);
              return;
            }
            // Also probe centered 60% ROI for small printed thermal QR stickers
            if (roiCtx && !stopped) {
              const vw = videoEl.videoWidth;
              const vh = videoEl.videoHeight;
              const side = Math.max(160, Math.floor(Math.min(vw, vh) * 0.62));
              const sx = Math.floor((vw - side) / 2);
              const sy = Math.floor((vh - side) / 2);
              roiCanvas.width = 480;
              roiCanvas.height = 480;
              roiCtx.drawImage(videoEl, sx, sy, side, side, 0, 0, 480, 480);
              const roiHits = await detector.detect(roiCanvas);
              const roiVal = roiHits.find((h) => h.rawValue)?.rawValue?.trim();
              if (roiVal && !stopped) {
                stop();
                onDetect(roiVal);
                return;
              }
            }
          } catch {}
        }
        if (!stopped) {
          rafOrTimer = window.setTimeout(() => {
            void tick();
          }, 55);
        }
      };
      void tick();
      return { stop };
    } catch {
      // Fall through to @zxing/browser
    }
  }

  const { BrowserMultiFormatReader, BarcodeFormat } = await import(
    '@zxing/browser'
  );
  if (stopped) return { stop };

  const reader = new BrowserMultiFormatReader(undefined, {
    delayBetweenScanAttempts: 60,
    delayBetweenScanSuccess: 150,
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
      const text = result.getText().trim();
      if (text) {
        stop();
        onDetect(text);
      }
    }
  });

  if (stopped) {
    try {
      zxingControls.stop();
    } catch {}
  }

  return { stop };
}
