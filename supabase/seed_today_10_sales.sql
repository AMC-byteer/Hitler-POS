-- ============================================================================
-- Kyntrix POS — 10 Today's Sales Invoices (public.sales + public.sale_items)
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- Change `v_today` below to any manual date (defaults to current_date).
-- Safe to re-run (updates date/totals cleanly if INV-1012..INV-1021 exist).
-- ============================================================================

do $$
declare
  v_owner_id text;
  v_today    date := current_date; -- Change to e.g. '2026-12-08'::date if updating manually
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

  -- Optional foreign keys (resolves cleanly to NULL if not seeded)
  select id into v_st1 from public.staff_members where owner_id = v_owner_id and id = 'st-001' limit 1;
  select id into v_st2 from public.staff_members where owner_id = v_owner_id and id = 'st-002' limit 1;
  select id into v_c1  from public.customers     where owner_id = v_owner_id and id = 'cust-001' limit 1;
  select id into v_c2  from public.customers     where owner_id = v_owner_id and id = 'cust-002' limit 1;
  select id into v_c3  from public.customers     where owner_id = v_owner_id and id = 'cust-003' limit 1;
  select id into v_c4  from public.customers     where owner_id = v_owner_id and id = 'cust-004' limit 1;

  -- 10 Today Sales (INV-1012 .. INV-1021)
  insert into public.sales (
    id, owner_id, customer_id, customer, date, mrp_total, subtotal, discount, after_discount, tax, total, payment, cashier, staff_id, returned
  )
  values
    ('INV-1012', v_owner_id, v_c1,   'Rohan Kapoor',     v_today + interval '09 hours 35 minutes', 1999, 1999, 100, 1899,  94.95, 1994, 'UPI',                 'Kiran Gowda',  v_st1, '{}'::jsonb),
    ('INV-1013', v_owner_id, v_c2,   'Meera Iyer',       v_today + interval '09 hours 58 minutes', 2499, 2499, 150, 2349, 117.45, 2466, 'Cash',                'Kiran Gowda',  v_st1, '{}'::jsonb),
    ('INV-1014', v_owner_id, null,   'Walk-in customer', v_today + interval '10 hours 15 minutes', 1998, 1998, 100, 1898,  94.90, 1993, 'Card',                'Deepak Verma', v_st2, '{}'::jsonb),
    ('INV-1015', v_owner_id, v_c3,   'Siddharth Nair',   v_today + interval '10 hours 42 minutes', 2999, 2999, 200, 2799, 335.88, 3135, 'UPI',                 'Store Owner',  null,  '{}'::jsonb),
    ('INV-1016', v_owner_id, v_c4,   'Ananya Rao',       v_today + interval '11 hours 10 minutes', 4499, 4499, 300, 4199, 503.88, 4703, 'Cash',                'Kiran Gowda',  v_st1, '{}'::jsonb),
    ('INV-1017', v_owner_id, v_c1,   'Rohan Kapoor',     v_today + interval '11 hours 38 minutes', 2499, 2499, 150, 2349, 281.88, 2631, 'UPI',                 'Deepak Verma', v_st2, '{}'::jsonb),
    ('INV-1018', v_owner_id, null,   'Walk-in customer', v_today + interval '12 hours 04 minutes', 2299, 2299, 100, 2199, 263.88, 2463, 'Split (cash ₹1,000)', 'Kiran Gowda',  v_st1, '{}'::jsonb),
    ('INV-1019', v_owner_id, v_c2,   'Meera Iyer',       v_today + interval '12 hours 25 minutes', 1699, 1699,  50, 1649,  82.45, 1731, 'Card',                'Store Owner',  null,  '{}'::jsonb),
    ('INV-1020', v_owner_id, v_c3,   'Siddharth Nair',   v_today + interval '12 hours 48 minutes', 2599, 2599,   0, 2599, 311.88, 2911, 'Credit',              'Deepak Verma', v_st2, '{}'::jsonb),
    ('INV-1021', v_owner_id, v_c4,   'Ananya Rao',       v_today + interval '13 hours 05 minutes', 3498, 3498, 150, 3348, 362.27, 3710, 'UPI',                 'Kiran Gowda',  v_st1, '{}'::jsonb)
  on conflict (id) do update
    set date           = excluded.date,
        mrp_total      = excluded.mrp_total,
        subtotal       = excluded.subtotal,
        discount       = excluded.discount,
        after_discount = excluded.after_discount,
        tax            = excluded.tax,
        total          = excluded.total,
        payment        = excluded.payment;

  -- Line items (each with unit_mrp, unit_price, unit_cost for Purchase price & Profit reports)
  insert into public.sale_items (
    id, sale_id, product_id, product_name, sku, size, color, qty, unit_mrp, unit_price, unit_cost, discount, gst, line_total
  )
  values
    ('22222222-2222-4222-8222-000000001012', 'INV-1012', (select id from public.products where owner_id = v_owner_id and id = 'prod-001' limit 1), 'Oxford Essential Shirt',   'KYN-0001', 'M',    'Cloud white',   1, 1999, 1999,  650, 100,  5, 1899),
    ('22222222-2222-4222-8222-000000001013', 'INV-1013', (select id from public.products where owner_id = v_owner_id and id = 'prod-002' limit 1), 'Linen Resort Shirt',       'KYN-0002', 'L',    'Sage green',    1, 2499, 2499,  800, 150,  5, 2349),
    ('22222222-2222-4222-8222-000000001014', 'INV-1014', (select id from public.products where owner_id = v_owner_id and id = 'prod-003' limit 1), 'Everyday Oversized Tee',   'KYN-0003', 'XL',   'Midnight blue', 2,  999,  999,  300,  50,  5, 1898),
    ('22222222-2222-4222-8222-000000001015', 'INV-1015', (select id from public.products where owner_id = v_owner_id and id = 'prod-004' limit 1), 'Slim Fit Denim',           'KYN-0004', '32',   'Indigo',        1, 2999, 2999,  950, 200, 12, 2799),
    ('22222222-2222-4222-8222-000000001016', 'INV-1016', (select id from public.products where owner_id = v_owner_id and id = 'prod-005' limit 1), 'Urban Utility Jacket',     'KYN-0005', 'L',    'Charcoal',      1, 4499, 4499, 1500, 300, 12, 4199),
    ('22222222-2222-4222-8222-000000001017', 'INV-1017', (select id from public.products where owner_id = v_owner_id and id = 'prod-006' limit 1), 'Signature Crew Hoodie',    'KYN-0006', 'M',    'Stone beige',   1, 2499, 2499,  850, 150, 12, 2349),
    ('22222222-2222-4222-8222-000000001018', 'INV-1018', (select id from public.products where owner_id = v_owner_id and id = 'prod-007' limit 1), 'Tailored Chino',           'KYN-0007', '34',   'Khaki',         1, 2299, 2299,  750, 100, 12, 2199),
    ('22222222-2222-4222-8222-000000001019', 'INV-1019', (select id from public.products where owner_id = v_owner_id and id = 'prod-008' limit 1), 'Classic Cotton Polo',      'KYN-0008', 'L',    'Black',         1, 1699, 1699,  550,  50,  5, 1649),
    ('22222222-2222-4222-8222-000000001020', 'INV-1020', (select id from public.products where owner_id = v_owner_id and id = 'prod-009' limit 1), 'Essential Formal Trouser', 'KYN-0009', '32',   'Charcoal',      1, 2599, 2599,  880,   0, 12, 2599),
    ('22222222-2222-4222-8222-000000001021', 'INV-1021', (select id from public.products where owner_id = v_owner_id and id = 'prod-001' limit 1), 'Oxford Essential Shirt',   'KYN-0001', 'M',    'Cloud white',   1, 1999, 1999,  650, 150,  5, 1849),
    ('22222222-2222-4222-8222-000000001022', 'INV-1021', (select id from public.products where owner_id = v_owner_id and id = 'prod-010' limit 1), 'Bifold Leather Wallet',    'KYN-0010', 'Free', 'Dark brown',    1, 1499, 1499,  480,   0, 18, 1499)
  on conflict (id) do nothing;

  -- Advance next invoice sequence past INV-1021
  update public.store_settings
  set next_sequence = greatest(next_sequence, 1022)
  where owner_id = v_owner_id;
end $$;
