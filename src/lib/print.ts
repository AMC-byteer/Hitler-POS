export type LabelPrintLayout = 'thermal-1up' | 'thermal-2up' | 'thermal-reference' | 'thermal-horizontal' | 'a4';

/**
 * Parses a label size string like "50 × 30 mm" into numeric and CSS millimetre values.
 */
export function parseLabelDimensions(labelSize: string): {
  width: number;
  height: number;
  widthMm: string;
  minHeightMm: string;
} {
  const nums = String(labelSize ?? '').match(/\d+(?:\.\d+)?/g) ?? [];
  const width = Math.max(20, Number(nums[0]) || 50);
  const height = Math.max(15, Number(nums[1]) || 30);
  return {
    width,
    height,
    widthMm: `${width}mm`,
    minHeightMm: `${height}mm`,
  };
}

/**
 * Builds print CSS tailored for TVS LP 46 NEO thermal label rolls (1-up / 2-up) or A4 sheets.
 */
export function buildLabelPrintCss(
  labelSize: string,
  layout: LabelPrintLayout = 'thermal-1up',
): string {
  const { width, height, widthMm, minHeightMm } = parseLabelDimensions(labelSize);
  const qrMm = height <= 32 ? 18 : height <= 42 ? 21 : 25;
  if (layout === 'thermal-horizontal') return `
    @page { size: 102mm 25mm; margin: 0; }
    .labels-print { display: block; width: 102mm; margin: 0; padding: 0; }
    .label-print-row { display: flex; gap: 2mm; width: 102mm; height: 25mm;
      break-inside: avoid; break-after: page; page-break-after: always; }
    .label-print-row:last-child { break-after: auto; page-break-after: auto; }
    .print-label { position: relative; display: block; box-sizing: border-box;
      width: 50mm !important; height: 25mm !important; min-height: 25mm !important;
      margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden;
      flex: 0 0 50mm; break-inside: avoid; break-after: auto; page-break-after: auto; }
    .print-label:last-child { break-after: auto; page-break-after: auto; }
    .label-content { position: absolute; left: 0.5mm; top: 2mm; box-sizing: border-box;
      width: 49mm; height: 20mm; padding: 0.5mm;
      transform: none; display: block;
      color: #000; background: white; font-size: 9px; font-weight: 900; line-height: 1.1; }
    .print-label .label-content > b { position: absolute; left: 7mm; top: 0;
      width: 16.5mm; display: block; text-align: left; font-size: 11px; font-weight: 900;
      white-space: nowrap; overflow: hidden; }
    .label-content > div { display: flex; gap: 2mm; align-items: center; }
    .print-label .label-content > div { display: block; height: 20mm; }
    .print-label .label-content span { position: absolute; left: 7mm; top: 4mm;
      width: 16.5mm; padding: 0; line-height: 1.15; }
    .print-label .label-product-name { display: -webkit-box; -webkit-line-clamp: 2;
      -webkit-box-orient: vertical; overflow: hidden; max-height: 5.5mm; }
    .print-label img { position: absolute; left: 25mm; top: 0;
      width: 22mm; height: 22mm; image-rendering: pixelated; }
    .print-label small { display: block; font-size: 7.5px; font-weight: 900; color: #000; }
  `;

  if (layout === 'thermal-reference') {
    return `
      @page { size: 110mm 25mm; margin: 0; }
      .labels-print { display: block; width: 110mm; margin: 0; padding: 0; font-size: 0; }
      .print-label {
        display: inline-block; vertical-align: top; box-sizing: border-box;
        width: 39.79mm !important; height: 19.05mm !important; min-height: 19.05mm !important;
        margin: 3.95mm 0 2mm 4.87mm !important; padding: 1mm !important;
        border: 0 !important; overflow: hidden; color: #000; background: #fff;
        font-size: 7px; line-height: 1.1; break-inside: avoid; page-break-inside: avoid;
      }
      .print-label:nth-child(even) { margin-left: 10.8mm !important; }
      .print-label .label-content > b { font-size: 8px; margin-bottom: 1px; }
      .print-label img { width: 12mm; height: 12mm; image-rendering: pixelated; }
      .print-label small { color: #000; font-size: 6px; }
    `;
  }

  if (layout === 'thermal-1up') {
    return `
      @page { size: ${widthMm} ${minHeightMm}; margin: 0; }
      .labels-print { display: block; margin: 0; padding: 0; }
      .print-label {
        display: block;
        width: ${widthMm} !important;
        height: ${minHeightMm} !important;
        min-height: ${minHeightMm} !important;
        margin: 0 !important;
        padding: 1.5mm 2mm !important;
        border: 0 !important;
        overflow: hidden;
        color: #000;
        background: #fff;
        font-size: ${height <= 32 ? '8px' : '9px'};
        line-height: 1.15;
        break-inside: avoid;
        page-break-inside: avoid;
        break-after: page;
        page-break-after: always;
      }
      .print-label:last-child { break-after: auto; page-break-after: auto; }
      .print-label .label-content > b { font-size: ${height <= 32 ? '9px' : '10px'}; margin-bottom: 1.5px; }
      .print-label img { width: ${qrMm}mm; height: ${qrMm}mm; image-rendering: pixelated; }
      .print-label small { color: #000; font-size: ${height <= 32 ? '7px' : '8px'}; }
    `;
  }

  if (layout === 'thermal-2up') {
    const rowWidthMm = `${width * 2 + 2}mm`;
    return `
      @page { size: ${rowWidthMm} ${minHeightMm}; margin: 0; }
      .labels-print {
        display: flex;
        flex-wrap: wrap;
        gap: 0 2mm;
        width: ${rowWidthMm};
        margin: 0;
        padding: 0;
      }
      .print-label {
        width: ${widthMm} !important;
        height: ${minHeightMm} !important;
        min-height: ${minHeightMm} !important;
        margin: 0 !important;
        padding: 1.5mm 2mm !important;
        border: 0 !important;
        overflow: hidden;
        color: #000;
        background: #fff;
        font-size: ${height <= 32 ? '8px' : '9px'};
        line-height: 1.15;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .print-label .label-content > b { font-size: ${height <= 32 ? '9px' : '10px'}; margin-bottom: 1.5px; }
      .print-label img { width: ${qrMm}mm; height: ${qrMm}mm; image-rendering: pixelated; }
      .print-label small { color: #000; font-size: ${height <= 32 ? '7px' : '8px'}; }
    `;
  }

  return `
    @page { size: A4; margin: 7mm; }
    .labels-print { display: block; margin: 0; padding: 0; }
    .print-label {
      display: inline-block;
      vertical-align: top;
      width: ${widthMm} !important;
      min-height: ${minHeightMm} !important;
      margin: 2mm;
      padding: 2.5mm;
      border: 1px dashed #999;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .print-label img { width: ${qrMm}mm; height: ${qrMm}mm; image-rendering: pixelated; }
  `;
}

/**
 * Builds print CSS matching the configured invoice paper width (58mm, 80mm, or A4).
 */
export function buildInvoicePrintCss(printer: string): string {
  if (printer === 'A4') {
    return `
      @page { size: A4; margin: 10mm; }
      .invoice { width: 100%; max-width: 180mm; }
    `;
  }
  const widthMm = printer === '58mm' ? '48mm' : '72mm';
  return `
    @page { margin: 0; }
    html, body { width: ${printer === '58mm' ? '58mm' : '80mm'}; }
    .invoice { box-sizing: border-box; width: ${widthMm}; max-width: ${widthMm};
      margin: 0 auto; padding: 3mm 0 5mm; font-family: Arial, sans-serif;
      font-size: 11px; font-weight: 500; overflow-wrap: anywhere; color: #000; }
    .invoice h2 { font-size: 20px; }
    .invoice small, .invoice p { color: #000; }
    .invoice hr { margin: 2mm 0; border-top-color: #000; }
    .invoice .invoice-item { margin: 2mm 0; }
    .invoice .summary-line { gap: 2mm; margin: 1.5mm 0; color: #000; }
    .invoice .summary-line > :last-child { flex-shrink: 0; text-align: right; }
    .invoice .invoice-3col-head, .invoice .invoice-3col-row {
      grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1mm; font-size: 9px; }
    .invoice .summary-line.grand { padding-top: 2mm; }
    .invoice .summary-line.grand strong { font-size: 18px; }
    .invoice .receipt-meta { margin: 1mm 0; font-size: 10px; }
    .invoice .receipt-footer { display: block; text-align: center; margin-top: 3mm; }
  `;
}

/**
 * Builds a clean standalone HTML document for isolated iframe printing so
 * Radix modal scroll locks, dark mode, and SPA flex wrappers never clip printouts.
 */
export function buildPrintDocumentHtml({
  title,
  bodyHtml,
  extraCss = '',
}: {
  title: string;
  bodyHtml: string;
  extraCss?: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  @page { margin: 7mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    color: #111;
    font-family: Inter, Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .labels-print {
    display: block;
    margin: 0;
    padding: 0;
  }
  .print-label {
    display: inline-block;
    vertical-align: top;
    margin: 2mm;
    padding: 2.5mm;
    border: 1px dashed #b7c3ba;
    color: #111;
    background: #fff;
    font-size: 9px;
    break-inside: avoid;
    page-break-inside: avoid;
    max-width: 100%;
  }
  .print-label .label-content > b {
    display: block;
    text-align: center;
    font-size: 10px;
    margin-bottom: 2px;
  }
  .print-label .label-content > div {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .print-label img {
    width: 18mm;
    height: 18mm;
    flex-shrink: 0;
    display: block;
  }
  .print-label small {
    display: block;
    color: #333;
    font-size: 8px;
  }
  .print-label span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .print-label span > b {
    display: block;
  }
  .invoice {
    margin: 0 auto;
    color: #111;
    font-size: 12px;
    max-width: 100%;
  }
  .invoice-brand { text-align: center; }
  .invoice-brand img { width: 45px; height: 45px; object-fit: contain; margin: 0 auto 4px; display: block; }
  .invoice h2 { font-size: 22px; font-weight: 800; letter-spacing: 1px; margin: 0 0 6px; }
  .invoice small { font-size: 10px; color: #333; line-height: 1.5; }
  .invoice p { font-size: 10px; margin: 10px 0; }
  .invoice hr { border: 0; border-top: 1px dashed #ccc; margin: 12px 0; }
  .invoice-3col-head, .invoice-3col-row {
    display: grid;
    grid-template-columns: 1.1fr 1fr 1fr 1fr;
    gap: 6px;
    text-align: right;
    font-size: 10px;
  }
  .invoice-3col-head > span:first-child, .invoice-3col-row > span:first-child { text-align: left; }
  .invoice-3col-head { color: #444; border-bottom: 1px solid #ddd; padding-bottom: 5px; margin-top: 6px; }
  .invoice-item { margin: 12px 0; font-size: 11px; break-inside: avoid; page-break-inside: avoid; }
  .invoice-item > small { display: block; margin-bottom: 3px; }
  .summary-line { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 11px; margin: 7px 0; color: #222; }
  .summary-line.grand { border-top: 1px dashed #ccc; padding: 12px 0 4px; margin-top: 10px; font-size: 13px; }
  .summary-line.grand strong { font-size: 20px; }
  .invoice h4 { margin: 14px 0 6px; text-align: center; font-weight: 600; }
  .invoice > small:last-child { display: block; text-align: center; }
  ${extraCss}
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/**
 * Prints the target DOM element via an isolated hidden iframe on browsers,
 * or falls back directly to window.print() inside the Android WebView APK.
 */
export function printElement(
  el: HTMLElement | null,
  options: { title: string; extraCss?: string },
): void {
  const isAndroidApp = Boolean(
    (window as Window & { __KYNTRIX_ANDROID_BUNDLED__?: boolean })
      .__KYNTRIX_ANDROID_BUNDLED__,
  );
  if (isAndroidApp || !el || typeof document === 'undefined') {
    window.print();
    return;
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      iframe.remove();
      window.print();
      return;
    }

    const cleanup = () => {
      try {
        iframe.remove();
      } catch {}
    };

    const html = buildPrintDocumentHtml({
      title: options.title,
      bodyHtml: el.outerHTML,
      extraCss: options.extraCss,
    });

    doc.open();
    doc.write(html);
    doc.close();

    let triggered = false;
    const triggerPrint = () => {
      if (triggered) return;
      triggered = true;
      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(cleanup, 60_000);
    };

    const imgs = Array.from(doc.images);
    if (!imgs.length || imgs.every((img) => img.complete)) {
      setTimeout(triggerPrint, 40);
    } else {
      let pending = imgs.filter((img) => !img.complete).length;
      const doneOne = () => {
        pending -= 1;
        if (pending <= 0) triggerPrint();
      };
      imgs.forEach((img) => {
        if (!img.complete) {
          img.addEventListener('load', doneOne, { once: true });
          img.addEventListener('error', doneOne, { once: true });
        }
      });
      setTimeout(triggerPrint, 450);
    }
  } catch {
    window.print();
  }
}
