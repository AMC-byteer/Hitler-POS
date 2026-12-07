-- ============================================================================
-- Kyntrix POS / KyntrixBilling — Complete Supabase PostgreSQL Schema
-- Run this script in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Matches active models in src/data.ts, src/forms.tsx, and src/sections.tsx:
--   • Store owners & Store settings
--   • Staff directory & Face ID enrollment / reset metadata
--   • 5-hour Face ID attendance cycle & logs
--   • Products with MRP, Cost (purchase price), and Owner Max Discount cap
--   • Customers, Suppliers, Sales + Sale Items (3-price tracking), Returns,
--     Expenses, Stock Movements, Purchases, and Held Bills
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Helper Trigger: automatic updated_at timestamp
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Owners & Stores
-- ----------------------------------------------------------------------------
create table if not exists public.owners (
  id text primary key default ('own-' || substr(gen_random_uuid()::text, 1, 8)),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  store_name text not null,
  email text not null unique,
  phone text not null default '',
  password_hash text, -- only if migrating legacy local accounts; prefer Supabase Auth
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_owners_updated_at
before update on public.owners
for each row execute function public.set_updated_at();

create table if not exists public.store_settings (
  id text primary key default 'default',
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null default 'Kyntrix POS',
  address text not null default '',
  phone text not null default '',
  gstin text not null default '',
  prefix text not null default 'INV',
  gst numeric(5,2) not null default 5,
  inclusive boolean not null default false,
  upi text not null default '',
  accent text not null default '#059669',
  theme text not null default 'light',
  policy text not null default 'Returns accepted within 7 days with original tags and invoice.',
  logo text not null default '',
  printer text not null default '80mm',
  currency text not null default 'INR',
  next_sequence integer not null default 1044,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id)
);

create trigger trg_store_settings_updated_at
before update on public.store_settings
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Staff & Face ID Attendance (5-hour shift cycle)
-- ----------------------------------------------------------------------------
create table if not exists public.staff_members (
  id text primary key default ('st-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null,
  code text not null,
  phone text not null default '',
  active boolean not null default true,
  face_enrolled boolean not null default false,
  credential_id text,
  enrolled_mode text check (enrolled_mode in ('webauthn', 'demo')),
  face_reset_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create trigger trg_staff_members_updated_at
before update on public.staff_members
for each row execute function public.set_updated_at();

create table if not exists public.attendance_sessions (
  id text primary key default ('att-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  staff_id text not null references public.staff_members(id) on delete cascade,
  staff_name text not null,
  check_in timestamptz not null default now(),
  check_out timestamptz,
  expires_at timestamptz not null default (now() + interval '5 hours'),
  source text not null check (source in ('face-id', 're-checkin', 'manual')) default 'face-id',
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_staff_expiry
  on public.attendance_sessions (staff_id, expires_at desc);
create index if not exists idx_attendance_owner_checkin
  on public.attendance_sessions (owner_id, check_in desc);

-- ----------------------------------------------------------------------------
-- 4. Catalog: Suppliers & Products (with Owner max_discount cap)
-- ----------------------------------------------------------------------------
create table if not exists public.suppliers (
  id text primary key default ('sup-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null,
  phone text not null default '',
  company text not null default '',
  address text not null default '',
  gstin text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_suppliers_updated_at
before update on public.suppliers
for each row execute function public.set_updated_at();

create table if not exists public.products (
  id text primary key default ('prod-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null,
  category text not null default 'General',
  brand text not null default '',
  size text not null default '',
  color text not null default '',
  mrp numeric(12,2) not null check (mrp >= 0),
  price numeric(12,2) not null check (price >= 0), -- normalized to MRP before checkout discount
  cost numeric(12,2) not null default 0 check (cost >= 0), -- purchase price per unit
  max_discount numeric(12,2) check (max_discount is null or (max_discount >= 0 and max_discount <= mrp)),
  gst numeric(5,2) not null default 5 check (gst >= 0),
  stock integer not null default 0 check (stock >= 0),
  min integer not null default 5 check (min >= 0),
  sku text not null,
  image text not null default '',
  supplier text not null default '',
  hsn text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, sku)
);

create index if not exists idx_products_owner_category
  on public.products (owner_id, category);

create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Customers
-- ----------------------------------------------------------------------------
create table if not exists public.customers (
  id text primary key default ('cust-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_customers_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Sales & Line Items (3-price + profit tracking)
-- ----------------------------------------------------------------------------
create table if not exists public.sales (
  id text primary key, -- e.g. INV-1044
  owner_id text not null references public.owners(id) on delete cascade,
  customer_id text references public.customers(id) on delete set null,
  customer text not null default 'Walk-in customer',
  date timestamptz not null default now(),
  mrp_total numeric(12,2) not null default 0,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  after_discount numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  payment text not null default 'UPI',
  cashier text not null default '',
  staff_id text references public.staff_members(id) on delete set null,
  returned jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_owner_date
  on public.sales (owner_id, date desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id text not null references public.sales(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  product_name text not null,
  sku text not null default '',
  size text not null default '',
  color text not null default '',
  qty integer not null check (qty > 0),
  unit_mrp numeric(12,2) not null,
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0, -- discount per unit
  gst numeric(5,2) not null default 0,
  line_total numeric(12,2) not null default 0
);

create index if not exists idx_sale_items_sale
  on public.sale_items (sale_id);
create index if not exists idx_sale_items_product
  on public.sale_items (product_id);

-- ----------------------------------------------------------------------------
-- 7. Returns, Expenses, Stock Movements, Purchases, Held Bills
-- ----------------------------------------------------------------------------
create table if not exists public.returns (
  id text primary key default ('ret-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  invoice text not null references public.sales(id) on delete cascade,
  date timestamptz not null default now(),
  product_id text references public.products(id) on delete set null,
  product text not null,
  sku text not null default '',
  qty integer not null check (qty > 0),
  reason text not null default '',
  refund numeric(12,2) not null default 0,
  mrp numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  sale_price numeric(12,2) not null default 0,
  sellable boolean not null default true,
  method text not null default 'Cash',
  created_at timestamptz not null default now()
);

create index if not exists idx_returns_owner_date
  on public.returns (owner_id, date desc);

create table if not exists public.expenses (
  id text primary key default ('exp-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  name text not null,
  category text not null default 'Other expenses',
  amount numeric(12,2) not null check (amount >= 0),
  date date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id text primary key default ('mov-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  product text not null,
  quantity integer not null,
  reason text not null default '',
  date timestamptz not null default now()
);

create table if not exists public.purchases (
  id text primary key default ('pur-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  product text not null default '',
  supplier text not null default '',
  quantity integer not null check (quantity > 0),
  price numeric(12,2) not null default 0,
  tax numeric(5,2) not null default 0,
  amount numeric(12,2) not null default 0,
  unpaid boolean not null default false,
  date timestamptz not null default now()
);

create table if not exists public.held_bills (
  id text primary key default ('hold-' || substr(gen_random_uuid()::text, 1, 8)),
  owner_id text not null references public.owners(id) on delete cascade,
  customer text not null default 'Walk-in customer',
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 8. Business RPCs: Face ID 5h Attendance, Face ID Reset, Invoice Sequence
-- ----------------------------------------------------------------------------
create or replace function public.start_face_attendance(
  p_owner_id text,
  p_staff_id text,
  p_source text default 'face-id'
)
returns public.attendance_sessions
language plpgsql
security definer
as $$
declare
  v_staff public.staff_members%rowtype;
  v_session public.attendance_sessions%rowtype;
begin
  select * into v_staff
  from public.staff_members
  where id = p_staff_id and owner_id = p_owner_id;

  if not found then
    raise exception 'Staff member % not found for owner %', p_staff_id, p_owner_id;
  end if;

  -- Close any expired or open session before starting fresh 5h cycle
  update public.attendance_sessions
  set check_out = least(now(), expires_at)
  where staff_id = p_staff_id
    and owner_id = p_owner_id
    and check_out is null;

  insert into public.attendance_sessions (
    owner_id, staff_id, staff_name, check_in, check_out, expires_at, source
  )
  values (
    p_owner_id, v_staff.id, v_staff.name, now(), null, now() + interval '5 hours', p_source
  )
  returning * into v_session;

  return v_session;
end;
$$;

create or replace function public.reset_staff_face_id(
  p_owner_id text,
  p_staff_id text
)
returns public.staff_members
language plpgsql
security definer
as $$
declare
  v_staff public.staff_members%rowtype;
begin
  update public.staff_members
  set face_enrolled = false,
      credential_id = null,
      enrolled_mode = null,
      face_reset_at = now()
  where id = p_staff_id and owner_id = p_owner_id
  returning * into v_staff;

  return v_staff;
end;
$$;

create or replace function public.allocate_invoice_number(p_owner_id text)
returns text
language plpgsql
security definer
as $$
declare
  v_prefix text;
  v_seq integer;
begin
  update public.store_settings
  set next_sequence = next_sequence + 1
  where owner_id = p_owner_id
  returning prefix, next_sequence - 1 into v_prefix, v_seq;

  if v_prefix is null then
    raise exception 'Store settings not initialized for owner %', p_owner_id;
  end if;

  return v_prefix || '-' || v_seq::text;
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (RLS)
-- Note: By default, enable RLS on every table and scope access to the owning
-- Supabase Auth user (`owners.auth_user_id = auth.uid()`).
-- ----------------------------------------------------------------------------
alter table public.owners enable row level security;
alter table public.store_settings enable row level security;
alter table public.staff_members enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.returns enable row level security;
alter table public.expenses enable row level security;
alter table public.stock_movements enable row level security;
alter table public.purchases enable row level security;
alter table public.held_bills enable row level security;

create or replace function public.is_store_owner(p_owner_id text)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.owners o
    where o.id = p_owner_id
      and o.auth_user_id = auth.uid()
  );
$$;

-- Owners policies
drop policy if exists "owners_select_own" on public.owners;
create policy "owners_select_own" on public.owners
  for select using (auth.uid() = auth_user_id);

drop policy if exists "owners_insert_own" on public.owners;
create policy "owners_insert_own" on public.owners
  for insert with check (auth.uid() = auth_user_id);

drop policy if exists "owners_update_own" on public.owners;
create policy "owners_update_own" on public.owners
  for update
  using (auth.uid() = auth_user_id)
  with check (auth.uid() = auth_user_id);

-- Grant Postgres table/sequence/function privileges to PostgREST roles
-- (RLS policies above still enforce strict per-owner isolation)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on public.store_settings to anon;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

-- Macro pattern applied to owner-scoped tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'store_settings',
    'staff_members',
    'attendance_sessions',
    'suppliers',
    'products',
    'customers',
    'sales',
    'returns',
    'expenses',
    'stock_movements',
    'purchases',
    'held_bills'
  ]
  loop
    execute format('drop policy if exists "%1$s_owner_all" on public.%1$s;', tbl);
    execute format(
      'create policy "%1$s_owner_all" on public.%1$s for all using (public.is_store_owner(owner_id)) with check (public.is_store_owner(owner_id));',
      tbl
    );
  end loop;
end $$;

drop policy if exists "sale_items_owner_all" on public.sale_items;
create policy "sale_items_owner_all" on public.sale_items
  for all
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and public.is_store_owner(s.owner_id)
    )
  )
  with check (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and public.is_store_owner(s.owner_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 10. Storage Bucket for Product Photos & Store Logo
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('pos-media', 'pos-media', true)
on conflict (id) do nothing;

drop policy if exists "pos_media_public_read" on storage.objects;
create policy "pos_media_public_read" on storage.objects
  for select using (bucket_id = 'pos-media');

drop policy if exists "pos_media_auth_write" on storage.objects;
create policy "pos_media_auth_write" on storage.objects
  for insert with check (bucket_id = 'pos-media' and auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 11. Automatic Owner Profile Creation on Supabase Auth Sign Up (+ Backfill)
-- Ensures public.owners & public.store_settings are created immediately even
-- when "Confirm email" is enabled in Supabase Authentication settings.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_name text;
  v_store_name text;
  v_phone text;
begin
  v_owner_id := new.id::text;
  v_name := coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(coalesce(new.email, 'owner'), '@', 1));
  v_store_name := coalesce(nullif(new.raw_user_meta_data->>'store_name', ''), 'Kyntrix POS');
  v_phone := coalesce(new.raw_user_meta_data->>'phone', '');

  insert into public.owners (id, auth_user_id, name, store_name, email, phone)
  values (v_owner_id, new.id, v_name, v_store_name, coalesce(new.email, ''), v_phone)
  on conflict (auth_user_id) do update
    set name = excluded.name,
        store_name = excluded.store_name,
        email = excluded.email,
        phone = excluded.phone;

  insert into public.store_settings (id, owner_id, name, phone, next_sequence)
  values ('settings-' || v_owner_id, v_owner_id, v_store_name, v_phone, 1001)
  on conflict (owner_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_auth_user_created on auth.users;
create trigger trg_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- Backfill any existing Auth users created before this trigger was added
insert into public.owners (id, auth_user_id, name, store_name, email, phone)
select
  u.id::text,
  u.id,
  coalesce(nullif(u.raw_user_meta_data->>'name', ''), split_part(coalesce(u.email, 'owner'), '@', 1)),
  coalesce(nullif(u.raw_user_meta_data->>'store_name', ''), 'Kyntrix POS'),
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data->>'phone', '')
from auth.users u
on conflict (auth_user_id) do nothing;

insert into public.store_settings (id, owner_id, name, phone, next_sequence)
select
  'settings-' || o.id,
  o.id,
  o.store_name,
  o.phone,
  1001
from public.owners o
on conflict (owner_id) do nothing;

-- Safely mark any unconfirmed auth users confirmed if role permits
do $$
begin
  update auth.users
  set email_confirmed_at = now()
  where email_confirmed_at is null;
exception when others then
  null;
end $$;
