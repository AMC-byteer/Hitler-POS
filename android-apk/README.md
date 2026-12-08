# Hitler Mens Wear POS - Android APK

Android application for https://hitler-pos.vercel.app/. Version 1.0.1 bundles the corrected web client and serves it under the existing HTTPS origin, with the same configured Supabase project and authenticated Owner access. No database is copied into the APK. This avoids relying on the older website client or a stale service-worker cache. Later frontend changes require an APK rebuild; cloud records still come directly from Supabase. The live Vercel website has not been redeployed by this change.

## Install

Copy `output/android/Hitler-Mens-Wear-POS-v1.0.1.apk` to an Android phone, open it, and permit installation from that file source if Android asks. Install over version 1.0.0 without uninstalling: the package and signing certificate are unchanged and versionCode is increased to 2. Android 8.0 or newer is required. Open **Hitler Mens Wear POS**, connect to the internet, and sign in using the same Owner account as the website. App storage is separate from Chrome; existing browser-local records do not automatically migrate. A visible cloud-loading/error banner explains failed requests; use Retry cloud load or sign out/in for an expired session. Automatic uploads stay paused after a failed/partial load.

## Android integration

- HTTPS-only in-app navigation restricted to the exact hosted POS origin.
- Camera access requested only when the site starts its scanner, and only after Android runtime permission.
- File picker for product photographs and backup imports.
- Blob/data downloads such as invoice PDFs and CSV/JSON exports use Android's Save document dialog (20 MB limit).
- `window.print()` opens the Android print dialog, including Save as PDF when supported.
- External HTTPS, telephone, email, and UPI links launch a compatible external app after a user tap.
- Back navigation, persistent website storage, loading indicator, and retry screen.
- No backend secrets, passwords, payment keys, or broad storage permissions are bundled.

The shell does not add native face recognition or passkey support; browser-only WebAuthn features may need a separate native integration. Sharing uses whatever web fallback the site provides. Camera scanning, downloaded files, UPI apps, and printer hardware should be checked on the shop's actual phone. A site-origin change requires rebuilding. The APK is for direct installation; this is not a Play Store submission or an Android App Bundle.

## Build and signing

Run `npm run build`, then `python android-apk/build_apk.py` with Android SDK build-tools 36.0.0, platform android-35, and Android Studio's JBR installed. Override `ANDROID_HOME` and `JAVA_HOME` if needed. Only public VITE Supabase configuration belongs in the client build; never use a service-role key. No Gradle dependency download is used.

The release signing key and its password are in `android-apk/private/`, excluded from Git and source exports. Back up that folder privately. Future APK updates must use the same package ID and signing key with an increased versionCode. Do not send the signing folder to customers or commit it to a repository. The APK itself contains only the public signing certificate.

## Version 1.0.2 - purchase QR labels

The newest APK is `output/android/Hitler-Mens-Wear-POS-v1.0.2.apk` (versionCode 3), signed with the same release key. It adds automatic size-wise purchase QR previews and opens a quantity-matched print batch after saving. For S 10, M 6, L 3 and XL 7, the batch contains 26 labels. Turn off "Open QR print preview after saving this purchase" to save without preparing a print batch. The web source contains the same change; the Vercel website requires its own redeployment.

## Version 1.0.3 - multiple products, one purchase and one QR print

Use **Add product to purchase list** to collect products and their size-wise quantities. Each product retains its own purchase price and tax. Edit or remove products in the list, then choose **Save all products & prepare ... QR labels** once at the end. The currently entered product is also included in the final save. Stock changes only on that save. The print preview combines all purchased products and uses one label per new piece. Shared purchase date, supplier and paid/unpaid status apply to all lines.

Newest package: `output/android/Hitler-Mens-Wear-POS-v1.0.3.apk`, versionCode 4. Install over the existing app using the same signing identity. Source tests and isolated browser workflow checks cover multiple products, independent costs/taxes, editing, removal, combined labels and stock updates. Physical printing remains a device check.

## Version 1.0.4 - live purchase stock total

The purchase size table now shows **Stock**, **New Quantity**, and **Current Stock** (Stock + New Quantity) before Line Total. For example, 6 + 10 shows 16, updating as quantities change. This is a preview; inventory is still updated only on the final purchase save. Newest package: `output/android/Hitler-Mens-Wear-POS-v1.0.4.apk`, versionCode 5, signed with the existing key.

## Version 1.0.5 - purchase navigation

Purchase Entries now appears directly after Products in the sidebar and owner module list. Package: `output/android/Hitler-Mens-Wear-POS-v1.0.5.apk`, versionCode 6; install over the existing app.

## Version 1.0.6 - purchase date calendar and historical reports

Open **Purchase calendar** from Purchase Entries. Select a recorded year and month, then a highlighted purchase date. Only dates with purchases are selectable. Other search/date/payment filters do not hide the calendar archive. Choosing a date resets search/payment filters, filters the report to that business day, and expands the date's itemized purchases. **Show all dates** returns to the archive. Month arrows skip months without purchases, and **Jump to latest purchase month** returns to the newest records.

Cloud purchase loading now fetches every page, so older years are not hidden by the database API's default row limit. Local business-day matching includes early morning and late night purchases correctly. No database migration is needed.

Package: `output/android/Hitler-Mens-Wear-POS-v1.0.6.apk`, versionCode 7, same signing key. Install over the previous app.

## Version 1.0.7 - sales navigation

Sales History now appears directly after Purchase Entries in the sidebar and owner module list. Package: `output/android/Hitler-Mens-Wear-POS-v1.0.7.apk`, versionCode 8; install over the existing app.

## Version 1.0.8 - purchase entry and live stock quantities

The main Purchase Entries Table renames Qty to Last Update Qty (the quantity recorded in that purchase entry) and adds Total Qty (today's available stock for the linked product/size). Mobile cards and CSV exports include both fields. The stock footer counts each linked product variant once even if it appears in several purchase rows. Deleted or unlinked products display an unavailable stock value instead of an invented zero. This display change does not change purchase amounts or stored purchase quantities.

Package: `output/android/Hitler-Mens-Wear-POS-v1.0.8.apk`, versionCode 9; install over the existing app.
