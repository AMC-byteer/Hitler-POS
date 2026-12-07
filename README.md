# KYNTRIX POS

A local-first men's fashion billing and inventory frontend built with React, TypeScript, Tailwind CSS, Radix/shadcn-style UI primitives, Lucide, Recharts, ZXing, QRCode, and jsPDF.

## Run

- `npm install`
- `npm run dev` — opens a Vite development server (URL printed in terminal).
- `npm run build` — type-check, production build, and offline precache generation.
- `npm run preview` — serve the production build and test the offline shell.
- `npm test` — billing calculations and sample-data checks; requires Node 22.6+.

## Working features

Dashboard and reports use locally saved transactions. The POS supports SKU search, keyboard-mode scanners, camera QR/barcode decoding, per-unit discounts, bill discounts, configurable per-product GST, inclusive/exclusive pricing, customers, held bills, stock limits, cash/UPI/card/split/credit recording, invoice preview, browser printing, PDF download, and share-summary fallback. Sales update stock and history. Products, customers, suppliers, purchases, stock adjustments, expenses, and returns/exchanges are editable locally. QR labels encode SKUs and support batch selection and printing. Settings include branding, themes, tax defaults, invoice numbering, UPI, print width, JSON backup/restore, and reset.

All store records persist in `localStorage` under `urban-pos-v1`. The production service worker caches the app shell and all built chunks. Sample photography and the optional Inter web font require connectivity; uploaded images are saved with local records. Camera access requires localhost or HTTPS and browser permission. Hardware camera/torch and physical printer behavior depend on the device.

## Scope and limitations

This is demo authentication and local payment recording, with no backend or automatic payment verification. Admin and Cashier are simulated personas, not access controls. Invoice sharing uses a text summary; the downloadable PDF is separate. GST reporting is indicative; returns and exchange differences are separate records for manual settlement. There is no multi-device synchronization. Browser storage limits apply, especially with uploaded photographs; export backups before clearing browser data. The current open cart is session state; use Hold to persist unfinished bills. The app's existing per-product GST rates are retained when changing the default for new products.

## Verification

Production TypeScript/build and six billing/data tests pass. Browser checks covered product creation, QR label preview, SKU entry, item and bill discounts, tax/round-off, checkout, invoice, refresh persistence, stock deduction, and return restoration. Responsive layout checks cover the requested 320, 375, 390, 430, 768, 1024, 1440, and 1920px widths. Camera hardware and physical printing were not exercised.
