-- ============================================================================
-- Kyntrix POS — Clear Entire Database & Keep ONLY Owner User(s)
-- Paste into Supabase Dashboard -> SQL Editor -> Run
--
-- Keeps:
--   - auth.users (Owner Supabase Auth account)
--   - public.owners (Owner profile)
--   - public.store_settings (Store details & Owner secret code, sequence reset to 1001)
--
-- Deletes ALL records from:
--   - sale_items, returns, sales
--   - purchases, stock_movements, expenses, held_bills
--   - products, customers, suppliers
--   - attendance_sessions, staff_members
-- ============================================================================

begin;

-- 1. Clear transactions & child tables first (foreign-key safe order)
delete from public.sale_items;
delete from public.returns;
delete from public.sales;

-- 2. Clear inventory, purchase, expense & held-bill records
delete from public.purchases;
delete from public.stock_movements;
delete from public.expenses;
delete from public.held_bills;
delete from public.products;

-- 3. Clear parties & staff records (staff accounts + face descriptors + shifts)
delete from public.customers;
delete from public.suppliers;
delete from public.attendance_sessions;
delete from public.staff_members;

-- 4. Reset invoice sequence back to 1001 (keep store settings & owner_secret_code)
update public.store_settings
set next_sequence = 1001,
    updated_at = now();

-- 5. Reset daily staff code if access_codes_rpc.sql columns exist
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'store_settings'
      and column_name = 'daily_staff_code'
  ) then
    execute 'update public.store_settings set daily_staff_code = '''', daily_staff_code_date = ''''';
  end if;
end $$;

commit;

-- 6. Verification summary: confirm Owner remains and all other tables are empty
select 'owners' as table_name, count(*) as remaining_rows from public.owners
union all
select 'store_settings', count(*) from public.store_settings
union all
select 'staff_members', count(*) from public.staff_members
union all
select 'attendance_sessions', count(*) from public.attendance_sessions
union all
select 'products', count(*) from public.products
union all
select 'suppliers', count(*) from public.suppliers
union all
select 'customers', count(*) from public.customers
union all
select 'sales', count(*) from public.sales
union all
select 'sale_items', count(*) from public.sale_items
union all
select 'returns', count(*) from public.returns
union all
select 'purchases', count(*) from public.purchases
union all
select 'stock_movements', count(*) from public.stock_movements
union all
select 'expenses', count(*) from public.expenses
union all
select 'held_bills', count(*) from public.held_bills;
