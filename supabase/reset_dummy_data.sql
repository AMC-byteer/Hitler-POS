-- ============================================================================
-- Cleanup Script — Delete all dummy/sample records, keep Owner Login ONLY
-- Run this in Supabase SQL Editor if you previously ran sample seeds.
-- ============================================================================

delete from public.sale_items;
delete from public.returns;
delete from public.sales;
delete from public.stock_movements;
delete from public.purchases;
delete from public.expenses;
delete from public.held_bills;
delete from public.attendance_sessions;
delete from public.staff_members;
delete from public.products;
delete from public.customers;
delete from public.suppliers;

-- Reset invoice sequence to start clean
update public.store_settings
set next_sequence = 1001
where id = 'default';
