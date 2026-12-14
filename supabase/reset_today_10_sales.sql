-- ============================================================================
-- Kyntrix POS — Delete Previous Sales/Returns & Seed 10 Clean Today Sales Only
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

do $$
declare
  v_owner_id text;
  v_today    date := current_date;
  v_st1      text;
  v_st2      text;
  v_c1       text;
  v_c2       text;
  v_c3       text;
  v_c4       text;
begin
  select id into v_owner_id
  from public.owners
  order by created_at asc
  limit 1;

  if v_owner_id is null then
    raise exception 'No owner found in public.owners. Sign up as Owner first.';
  end if;

  -- 1. Remove ALL previous sales, sale_items, returns, and invoice/return movements
  delete from public.sale_items
  where sale_id in (select id from public.sales where owner_id = v_owner_id);

  delete from public.returns
  where owner_id = v_owner_id;

  delete from public.sales
  where owner_id = v_owner_id;

  delete from public.stock_movements
  where owner_id = v_owner_id
    and (reason like 'INV-%' or reason like 'Return %' or reason like 'Exchange %');

  -- Remove legacy seeded demo staff profiles & demo attendance sessions
  delete from public.attendance_sessions
  where owner_id = v_owner_id
    and staff_id in ('st-001', 'st-002', 'st-003');

  delete from public.staff_members
  where owner_id = v_owner_id
    and id in ('st-001', 'st-002', 'st-003');

  -- 2. Resolve optional staff & customer IDs (creates 4 mobile customers if missing)
  select id into v_st1 from public.staff_members where owner_id = v_owner_id order by created_at asc limit 1 offset 0;
  select id into v_st2 from public.staff_members where owner_id = v_owner_id order by created_at asc limit 1 offset 1;

  select id into v_c1 from public.customers where owner_id = v_owner_id order by created_at asc limit 1 offset 0;
  select id into v_c2 from public.customers where owner_id = v_owner_id order by created_at asc limit 1 offset 1;
  select id into v_c3 from public.customers where owner_id = v_owner_id order by created_at asc limit 1 offset 2;
  select id into v_c4 from public.customers where owner_id = v_owner_id order by created_at asc limit 1 offset 3;

  if v_c1 is null then
    v_c1 := 'cust-001';
    insert into public.customers (id, owner_id, name, phone) values (v_c1, v_owner_id, 'Rohan Kapoor', '9876543210') on conflict (id) do nothing;
  end if;
  if v_c2 is null then
    v_c2 := 'cust-002';
    insert into public.customers (id, owner_id, name, phone) values (v_c2, v_owner_id, 'Meera Iyer', '9876501234') on conflict (id) do nothing;
  end if;
  if v_c3 is null then
    v_c3 := 'cust-003';
    insert into public.customers (id, owner_id, name, phone) values (v_c3, v_owner_id, 'Siddharth Nair', '9845011223') on conflict (id) do nothing;
  end if;
  if v_c4 is null then
    v_c4 := 'cust-004';
    insert into public.customers (id, owner_id, name, phone) values (v_c4, v_owner_id, 'Ananya Rao', '9900112233') on conflict (id) do nothing;
  end if;

  -- 3. Insert 10 clean sales for TODAY only (INV-1001 .. INV-1010)
  -- Totals: MRP = 24,589 | Discount = 1,200 | After Discount = 23,389 | Cost = 8,010 | Gross Profit = +15,379
  insert into public.sales (
    id, owner_id, customer_id, customer, date, mrp_total, subtotal, discount, after_discount, tax, total, payment, cashier, staff_id, returned
  )
  values
    ('INV-1001', v_owner_id, v_c1, 'Rohan Kapoor',   v_today + interval '09 hours 35 minutes', 1999, 1999, 100, 1899,  94.95, 1994, 'UPI',                 'Store Owner', null,  '{}'::jsonb),
    ('INV-1002', v_owner_id, v_c2, 'Meera Iyer',     v_today + interval '10 hours 10 minutes', 2499, 2499, 150, 2349, 117.45, 2466, 'Cash',                'Store Owner', null,  '{}'::jsonb),
    ('INV-1003', v_owner_id, v_c3, 'Siddharth Nair', v_today + interval '10 hours 45 minutes', 1998, 1998, 100, 1898,  94.90, 1993, 'Card',                'Store Owner', null,  '{}'::jsonb),
    ('INV-1004', v_owner_id, v_c4, 'Ananya Rao',     v_today + interval '11 hours 20 minutes', 2999, 2999, 200, 2799, 335.88, 3135, 'UPI',                 'Store Owner', null,  '{}'::jsonb),
    ('INV-1005', v_owner_id, v_c1, 'Rohan Kapoor',   v_today + interval '12 hours 05 minutes', 4499, 4499, 300, 4199, 503.88, 4703, 'Cash',                'Store Owner', null,  '{}'::jsonb),
    ('INV-1006', v_owner_id, v_c2, 'Meera Iyer',     v_today + interval '13 hours 15 minutes', 2499, 2499, 150, 2349, 281.88, 2631, 'UPI',                 'Store Owner', null,  '{}'::jsonb),
    ('INV-1007', v_owner_id, v_c3, 'Siddharth Nair', v_today + interval '14 hours 25 minutes', 2299, 2299, 100, 2199, 263.88, 2463, 'Split (cash ₹1,000)', 'Store Owner', null,  '{}'::jsonb),
    ('INV-1008', v_owner_id, v_c4, 'Ananya Rao',     v_today + interval '15 hours 40 minutes', 1699, 1699,  50, 1649,  82.45, 1731, 'Card',                'Store Owner', null,  '{}'::jsonb),
    ('INV-1009', v_owner_id, v_c1, 'Rohan Kapoor',   v_today + interval '16 hours 55 minutes', 2599, 2599,   0, 2599, 311.88, 2911, 'Credit',              'Store Owner', null,  '{}'::jsonb),
    ('INV-1010', v_owner_id, v_c2, 'Meera Iyer',     v_today + interval '18 hours 10 minutes', 1499, 1499,  50, 1449, 260.82, 1710, 'UPI',                 'Store Owner', null,  '{}'::jsonb);

  -- 4. Exact 1-to-1 line items (10 rows matching the 10 invoices)
  insert into public.sale_items (
    id, sale_id, product_id, product_name, sku, size, color, qty, unit_mrp, unit_price, unit_cost, discount, gst, line_total
  )
  values
    ('22222222-2222-4222-8222-000000001001', 'INV-1001', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0001' limit 1), 'Oxford Essential Shirt',   'KYN-0001', 'M',    'Cloud white',   1, 1999, 1999,  650, 100,  5, 1899),
    ('22222222-2222-4222-8222-000000001002', 'INV-1002', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0002' limit 1), 'Linen Resort Shirt',       'KYN-0002', 'L',    'Sage green',    1, 2499, 2499,  800, 150,  5, 2349),
    ('22222222-2222-4222-8222-000000001003', 'INV-1003', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0003' limit 1), 'Everyday Oversized Tee',   'KYN-0003', 'XL',   'Midnight blue', 2,  999,  999,  300,  50,  5, 1898),
    ('22222222-2222-4222-8222-000000001004', 'INV-1004', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0004' limit 1), 'Slim Fit Denim',           'KYN-0004', '32',   'Indigo',        1, 2999, 2999,  950, 200, 12, 2799),
    ('22222222-2222-4222-8222-000000001005', 'INV-1005', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0005' limit 1), 'Urban Utility Jacket',     'KYN-0005', 'L',    'Charcoal',      1, 4499, 4499, 1500, 300, 12, 4199),
    ('22222222-2222-4222-8222-000000001006', 'INV-1006', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0006' limit 1), 'Signature Crew Hoodie',    'KYN-0006', 'M',    'Stone beige',   1, 2499, 2499,  850, 150, 12, 2349),
    ('22222222-2222-4222-8222-000000001007', 'INV-1007', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0007' limit 1), 'Tailored Chino',           'KYN-0007', '34',   'Khaki',         1, 2299, 2299,  750, 100, 12, 2199),
    ('22222222-2222-4222-8222-000000001008', 'INV-1008', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0008' limit 1), 'Classic Cotton Polo',      'KYN-0008', 'L',    'Black',         1, 1699, 1699,  550,  50,  5, 1649),
    ('22222222-2222-4222-8222-000000001009', 'INV-1009', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0009' limit 1), 'Essential Formal Trouser', 'KYN-0009', '32',   'Charcoal',      1, 2599, 2599,  880,   0, 12, 2599),
    ('22222222-2222-4222-8222-000000001010', 'INV-1010', (select id from public.products where owner_id = v_owner_id and sku = 'KYN-0010' limit 1), 'Bifold Leather Wallet',    'KYN-0010', 'Free', 'Dark brown',    1, 1499, 1499,  480,  50, 18, 1449);

  -- 5. Reset & insert today's clean expenses (total ₹9,000 so Profit stays positive +₹6,379)
  delete from public.expenses
  where owner_id = v_owner_id;

  insert into public.expenses (id, owner_id, name, category, amount, date)
  values
    ('exp-001', v_owner_id, 'Shop rent',               'Shop rent',      6000, v_today),
    ('exp-002', v_owner_id, 'Store electricity bill',  'Electricity',    1500, v_today),
    ('exp-003', v_owner_id, 'Shopping bags & tags',    'Packaging',       800, v_today),
    ('exp-004', v_owner_id, 'Local courier & transport','Transportation', 700, v_today);

  -- 6. Advance next invoice sequence to 1011
  update public.store_settings
  set next_sequence = 1011
  where owner_id = v_owner_id;
end $$;
