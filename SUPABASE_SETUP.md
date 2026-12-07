# Supabase Setup Guide — URBAN POS / KyntrixBilling

All database schemas, RPC functions, RLS policies, storage bucket setup, environment templates, and TypeScript table mappers are prepared for connecting this POS app to Supabase.

## Files Created
- [`supabase/schema.sql`](./supabase/schema.sql) — Full Postgres schema (14 tables, indexes, triggers, 3 RPCs, RLS policies, and `pos-media` storage bucket).
- [`supabase/seed.sql`](./supabase/seed.sql) — Clean seed with **Owner login & store settings only** (no dummy data).
- [`supabase/reset_dummy_data.sql`](./supabase/reset_dummy_data.sql) — Deletes any previously seeded dummy rows while preserving Owner login & store settings.
- [`.env.example`](./.env.example) — Vite environment variables template (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_OWNER_ID`).
- [`src/lib/supabase.ts`](./src/lib/supabase.ts) — Typed Supabase config check, REST helper, `testSupabaseConnection()`, and snake_case <-> camelCase mappers.

---

## Tables Included (`supabase/schema.sql`)
1. `owners` — Store owner profiles linked to `auth.users(id)`.
2. `store_settings` — Business name, GSTIN, invoice prefix (`INV`), `next_sequence`, tax mode, UPI ID, printer width, receipt policy.
3. `staff_members` — Staff directory (`code`, `phone`, `active`, `face_enrolled`, `credential_id`, `enrolled_mode`, `face_reset_at`).
4. `attendance_sessions` — 5-hour Face ID attendance cycle (`check_in`, `check_out`, `expires_at = now() + 5h`, `source`).
5. `suppliers` — Vendor directory with GSTIN.
6. `products` — Catalog items with `mrp`, `price`, `cost` (purchase price), **`max_discount`** (owner discount cap per unit), `gst`, `stock`, `min`, `sku`, `hsn`, `image`.
7. `customers` — Customer directory.
8. `sales` & `sale_items` — Invoices and line items storing MRP, discount, after-discount sale price, purchase cost, GST, and returns map.
9. `returns` — Itemized return/refund log with restock (`sellable`) flag.
10. `expenses` — Daily/monthly shop expenses.
11. `stock_movements` — Inventory adjustment & sale deduction ledger.
12. `purchases` — Purchase entries & unpaid payables tracking.
13. `held_bills` — Parked carts.

---

## Step-by-Step Setup

### 1. Create Supabase Project & Run Schema
1. Create a project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Open **SQL Editor → New Query**.
3. Paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql) and click **Run**.
4. *(Optional)* Run [`supabase/seed.sql`](./supabase/seed.sql) to insert starter sample rows.

### 2. Configure Authentication & Link Owner User
1. In **Authentication → Providers**, enable **Email** (disable email confirmation temporarily if testing fast locally).
2. Create an Owner user in **Authentication → Users** (or sign up from the app), then copy their User `UUID`.
3. Run in SQL Editor to link your seeded owner row to that Auth UUID (required for RLS):
   ```sql
   update public.owners
   set auth_user_id = '<YOUR_AUTH_USER_UUID>'
   where id = 'own1';
   ```

### 3. Set Local Environment Variables
1. Copy `.env.example` to `.env.local` (`.env.local` is already ignored in `.gitignore`):
   ```bash
   cp .env.example .env.local
   ```
2. Fill in values from **Supabase Dashboard → Project Settings → API**:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   VITE_SUPABASE_OWNER_ID=own1
   ```

### 4. *(Optional)* Install Official JS Client
[`src/lib/supabase.ts`](./src/lib/supabase.ts) works right away using `fetch` with zero dependencies. When you are ready for realtime subscriptions or Supabase Auth helpers, install:
```bash
npm install @supabase/supabase-js
```
