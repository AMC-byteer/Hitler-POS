-- ============================================================================
-- Kyntrix POS — Sample Schema Seed Data for All Pages
-- Run in: Supabase Dashboard -> SQL Editor -> New Query -> Run
--
-- IMPORTANT: Sign up / create your Owner account first (in the app or Auth)
-- so at least 1 row exists in public.owners, then run this script.
-- Safe to re-run (idempotent via ON CONFLICT DO NOTHING).
-- ============================================================================

do $$
declare
  v_owner_id text;
begin
  select id into v_owner_id
  from public.owners
  order by created_at asc
  limit 1;

  if v_owner_id is null then
    raise exception 'No owner found in public.owners. First create an Owner account via Sign Up, then run seed.sql.';
  end if;

  -- 1. Store Settings
  insert into public.store_settings (
    id, owner_id, name, address, phone, gstin, prefix, gst, inclusive, upi, accent, next_sequence
  )
  values (
    'settings-' || v_owner_id,
    v_owner_id,
    'Kyntrix POS',
    '42, 12th Main, Indiranagar, Bengaluru 560038',
    '+91 80 4567 8900',
    '29ABCDE1234F1Z5',
    'INV',
    5,
    false,
    'kyntrix@upi',
    '#059669',
    1012
  )
  on conflict (owner_id) do update
    set address = case when public.store_settings.address = '' then excluded.address else public.store_settings.address end,
        gstin = case when public.store_settings.gstin = '' then excluded.gstin else public.store_settings.gstin end,
        upi = case when public.store_settings.upi = '' then excluded.upi else public.store_settings.upi end,
        next_sequence = greatest(public.store_settings.next_sequence, excluded.next_sequence);

  -- 2. Staff Members (Face ID + Attendance page)
  insert into public.staff_members (id, owner_id, name, code, phone, active, face_enrolled, enrolled_mode)
  values
    ('st-001', v_owner_id, 'Kiran Gowda', 'STAFF-001', '9845011122', true, true, 'demo'),
    ('st-002', v_owner_id, 'Deepak Verma', 'STAFF-002', '9845033344', true, true, 'demo'),
    ('st-003', v_owner_id, 'Suresh Menon', 'STAFF-003', '9845055566', true, false, null)
  on conflict (owner_id, code) do nothing;

  -- 3. Attendance Sessions (5-hour Face ID cycle)
  insert into public.attendance_sessions (id, owner_id, staff_id, staff_name, check_in, check_out, expires_at, source)
  values
    ('att-001', v_owner_id, 'st-001', 'Kiran Gowda', now() - interval '2 hours', null, now() + interval '3 hours', 'face-id'),
    ('att-002', v_owner_id, 'st-002', 'Deepak Verma', now() - interval '1 day', now() - interval '19 hours', now() - interval '19 hours', 'face-id'),
    ('att-003', v_owner_id, 'st-001', 'Kiran Gowda', now() - interval '2 days', now() - interval '1 day 19 hours', now() - interval '1 day 19 hours', 're-checkin')
  on conflict (id) do nothing;

  -- 4. Suppliers
  insert into public.suppliers (id, owner_id, name, phone, company, address, gstin)
  values
    ('sup-001', v_owner_id, 'Northstar Apparels', '9845012345', 'Northstar Textiles Pvt Ltd', 'Tiruppur, Tamil Nadu', '33AAACN1234F1Z5'),
    ('sup-002', v_owner_id, 'Cotton Collective', '9845067890', 'Cotton Collective LLP', 'Bengaluru, Karnataka', '29AAACC1234F1Z5'),
    ('sup-003', v_owner_id, 'Deccan Denim Mills', '9845077788', 'Deccan Mills Ltd', 'Hyderabad, Telangana', '36AAACD5678F1Z2')
  on conflict (id) do nothing;

  -- 5. Products (includes MRP, Cost, Stock, Low Stock, Out of Stock, and Max Discount Caps)
  insert into public.products (
    id, owner_id, name, category, brand, size, color, mrp, price, cost, max_discount, gst, stock, min, sku, image, supplier, hsn
  )
  values
    ('prod-001', v_owner_id, 'Oxford Essential Shirt', 'Formal shirts', 'Urban Essentials', 'M', 'Cloud white', 1999, 1999, 650, 150, 5, 18, 5, 'KYN-0001', '', 'Cotton Collective', '6205'),
    ('prod-002', v_owner_id, 'Linen Resort Shirt', 'Linen shirts', 'North & Co.', 'L', 'Sage green', 2499, 2499, 800, 200, 5, 14, 5, 'KYN-0002', '', 'Northstar Apparels', '6205'),
    ('prod-003', v_owner_id, 'Everyday Oversized Tee', 'T-shirts', 'Urban Essentials', 'XL', 'Midnight blue', 999, 999, 300, 100, 5, 25, 5, 'KYN-0003', '', 'Cotton Collective', '6109'),
    ('prod-004', v_owner_id, 'Slim Fit Denim', 'Jeans', 'Deccan Denim', '32', 'Indigo', 2999, 2999, 950, 250, 12, 11, 5, 'KYN-0004', '', 'Deccan Denim Mills', '6203'),
    ('prod-005', v_owner_id, 'Urban Utility Jacket', 'Jackets', 'The Modern Man', 'L', 'Charcoal', 4499, 4499, 1500, 400, 12, 3, 5, 'KYN-0005', '', 'Northstar Apparels', '6201'),
    ('prod-006', v_owner_id, 'Signature Crew Hoodie', 'Hoodies', 'North & Co.', 'M', 'Stone beige', 2499, 2499, 850, 200, 12, 9, 4, 'KYN-0006', '', 'Northstar Apparels', '6110'),
    ('prod-007', v_owner_id, 'Tailored Chino', 'Chinos', 'The Modern Man', '34', 'Khaki', 2299, 2299, 750, 150, 12, 16, 5, 'KYN-0007', '', 'Deccan Denim Mills', '6203'),
    ('prod-008', v_owner_id, 'Classic Cotton Polo', 'Polos', 'Urban Essentials', 'L', 'Black', 1699, 1699, 550, 100, 5, 0, 5, 'KYN-0008', '', 'Cotton Collective', '6105'),
    ('prod-009', v_owner_id, 'Essential Formal Trouser', 'Trousers', 'The Modern Man', '32', 'Charcoal', 2599, 2599, 880, 200, 12, 12, 5, 'KYN-0009', '', 'Northstar Apparels', '6203'),
    ('prod-010', v_owner_id, 'Bifold Leather Wallet', 'Accessories', 'North & Co.', 'Free', 'Dark brown', 1499, 1499, 480, 0, 18, 20, 5, 'KYN-0010', '', 'Cotton Collective', '4202')
  on conflict (owner_id, sku) do nothing;

  -- 6. Customers
  insert into public.customers (id, owner_id, name, phone, email, address)
  values
    ('cust-001', v_owner_id, 'Rohan Kapoor', '9876543210', 'rohan@example.com', 'Indiranagar, Bengaluru'),
    ('cust-002', v_owner_id, 'Meera Iyer', '9898765432', 'meera@example.com', 'Koramangala, Bengaluru'),
    ('cust-003', v_owner_id, 'Siddharth Nair', '9812345678', 'siddharth@example.com', 'Whitefield, Bengaluru'),
    ('cust-004', v_owner_id, 'Ananya Rao', '9822334455', 'ananya@example.com', 'HSR Layout, Bengaluru')
  on conflict (id) do nothing;

  -- 7. Sales Invoices (Today & Last 7 days across UPI, Cash, Card, Credit, Split)
  insert into public.sales (
    id, owner_id, customer_id, customer, date, mrp_total, subtotal, discount, after_discount, tax, total, payment, cashier, staff_id, returned
  )
  values
    ('INV-1011', v_owner_id, 'cust-001', 'Rohan Kapoor', now() - interval '35 minutes', 4498, 4498, 250, 4248, 212.40, 4460, 'UPI', 'Kiran Gowda', 'st-001', '{}'::jsonb),
    ('INV-1010', v_owner_id, 'cust-002', 'Meera Iyer', now() - interval '2 hours', 2997, 2997, 150, 2847, 142.35, 2989, 'Card', 'Kiran Gowda', 'st-001', '{"Everyday Oversized Tee": 1}'::jsonb),
    ('INV-1009', v_owner_id, null, 'Walk-in customer', now() - interval '4 hours', 2999, 2999, 200, 2799, 335.88, 3135, 'Cash', 'Store Owner', null, '{}'::jsonb),
    ('INV-1008', v_owner_id, 'cust-003', 'Siddharth Nair', now() - interval '1 day', 4499, 4499, 300, 4199, 503.88, 4703, 'UPI', 'Deepak Verma', 'st-002', '{"Urban Utility Jacket": 1}'::jsonb),
    ('INV-1007', v_owner_id, 'cust-004', 'Ananya Rao', now() - interval '2 days', 4798, 4798, 200, 4598, 390.83, 4989, 'Split (cash ₹1,500)', 'Kiran Gowda', 'st-001', '{}'::jsonb),
    ('INV-1006', v_owner_id, 'cust-001', 'Rohan Kapoor', now() - interval '3 days', 2599, 2599, 0, 2599, 311.88, 2911, 'Credit', 'Store Owner', null, '{}'::jsonb),
    ('INV-1005', v_owner_id, 'cust-002', 'Meera Iyer', now() - interval '5 days', 1999, 1999, 100, 1899, 94.95, 1994, 'Cash', 'Deepak Verma', 'st-002', '{}'::jsonb),
    ('INV-1004', v_owner_id, null, 'Walk-in customer', now() - interval '6 days', 1499, 1499, 0, 1499, 269.82, 1769, 'UPI', 'Kiran Gowda', 'st-001', '{}'::jsonb)
  on conflict (id) do nothing;

  -- 8. Sale Line Items (matches every invoice above)
  insert into public.sale_items (
    id, sale_id, product_id, product_name, sku, size, color, qty, unit_mrp, unit_price, unit_cost, discount, gst, line_total
  )
  values
    ('11111111-1111-1111-1111-111111110001', 'INV-1011', 'prod-001', 'Oxford Essential Shirt', 'KYN-0001', 'M', 'Cloud white', 1, 1999, 1999, 650, 100, 5, 1899),
    ('11111111-1111-1111-1111-111111110002', 'INV-1011', 'prod-002', 'Linen Resort Shirt', 'KYN-0002', 'L', 'Sage green', 1, 2499, 2499, 800, 150, 5, 2349),
    ('11111111-1111-1111-1111-111111110003', 'INV-1010', 'prod-003', 'Everyday Oversized Tee', 'KYN-0003', 'XL', 'Midnight blue', 3, 999, 999, 300, 50, 5, 2847),
    ('11111111-1111-1111-1111-111111110004', 'INV-1009', 'prod-004', 'Slim Fit Denim', 'KYN-0004', '32', 'Indigo', 1, 2999, 2999, 950, 200, 12, 2799),
    ('11111111-1111-1111-1111-111111110005', 'INV-1008', 'prod-005', 'Urban Utility Jacket', 'KYN-0005', 'L', 'Charcoal', 1, 4499, 4499, 1500, 300, 12, 4199),
    ('11111111-1111-1111-1111-111111110006', 'INV-1007', 'prod-006', 'Signature Crew Hoodie', 'KYN-0006', 'M', 'Stone beige', 1, 2499, 2499, 850, 100, 12, 2399),
    ('11111111-1111-1111-1111-111111110007', 'INV-1007', 'prod-007', 'Tailored Chino', 'KYN-0007', '34', 'Khaki', 1, 2299, 2299, 750, 100, 12, 2199),
    ('11111111-1111-1111-1111-111111110008', 'INV-1006', 'prod-009', 'Essential Formal Trouser', 'KYN-0009', '32', 'Charcoal', 1, 2599, 2599, 880, 0, 12, 2599),
    ('11111111-1111-1111-1111-111111110009', 'INV-1005', 'prod-001', 'Oxford Essential Shirt', 'KYN-0001', 'M', 'Cloud white', 1, 1999, 1999, 650, 100, 5, 1899),
    ('11111111-1111-1111-1111-111111110010', 'INV-1004', 'prod-010', 'Bifold Leather Wallet', 'KYN-0010', 'Free', 'Dark brown', 1, 1499, 1499, 480, 0, 18, 1499)
  on conflict (id) do nothing;

  -- 9. Returns & Exchanges
  insert into public.returns (
    id, owner_id, invoice, date, product_id, product, sku, qty, reason, refund, mrp, discount, sale_price, sellable, method
  )
  values
    ('ret-001', v_owner_id, 'INV-1010', now() - interval '45 minutes', 'prod-003', 'Everyday Oversized Tee', 'KYN-0003', 1, 'Size issue', 996, 999, 50, 949, true, 'Cash'),
    ('ret-002', v_owner_id, 'INV-1008', now() - interval '12 hours', 'prod-005', 'Urban Utility Jacket', 'KYN-0005', 1, 'Zipper defect', 4703, 4499, 300, 4199, false, 'UPI')
  on conflict (id) do nothing;

  -- 10. Expenses
  insert into public.expenses (id, owner_id, name, category, amount, date)
  values
    ('exp-001', v_owner_id, 'Monthly shop rent', 'Shop rent', 22000, current_date),
    ('exp-002', v_owner_id, 'Shopping bags & tags', 'Packaging', 1450, current_date),
    ('exp-003', v_owner_id, 'Store electricity bill', 'Electricity', 3400, current_date - 2),
    ('exp-004', v_owner_id, 'Local courier & transport', 'Transportation', 950, current_date - 4)
  on conflict (id) do nothing;

  -- 11. Purchase Entries
  insert into public.purchases (id, owner_id, product_id, product, supplier, quantity, price, tax, amount, unpaid, date)
  values
    ('pur-001', v_owner_id, 'prod-001', 'Oxford Essential Shirt', 'Cotton Collective', 20, 650, 5, 13650, false, now() - interval '6 days'),
    ('pur-002', v_owner_id, 'prod-002', 'Linen Resort Shirt', 'Northstar Apparels', 15, 800, 5, 12600, true, now() - interval '3 days'),
    ('pur-003', v_owner_id, 'prod-004', 'Slim Fit Denim', 'Deccan Denim Mills', 12, 950, 12, 12768, false, now() - interval '2 days')
  on conflict (id) do nothing;

  -- 12. Stock Movements
  insert into public.stock_movements (id, owner_id, product_id, product, quantity, reason, date)
  values
    ('mov-001', v_owner_id, 'prod-001', 'Oxford Essential Shirt', 20, 'Stock addition (Purchase)', now() - interval '6 days'),
    ('mov-002', v_owner_id, 'prod-001', 'Oxford Essential Shirt', -2, 'INV-1011 / INV-1005', now() - interval '35 minutes'),
    ('mov-003', v_owner_id, 'prod-003', 'Everyday Oversized Tee', 1, 'Return restock (INV-1010)', now() - interval '45 minutes'),
    ('mov-004', v_owner_id, 'prod-008', 'Classic Cotton Polo', -2, 'Damaged stock write-off', now() - interval '1 day')
  on conflict (id) do nothing;

  -- 13. Held Bills
  insert into public.held_bills (id, owner_id, customer, items)
  values
    (
      'hold-001',
      v_owner_id,
      'Rohan Kapoor',
      jsonb_build_array(
        jsonb_build_object(
          'qty', 1,
          'discount', 100,
          'product', jsonb_build_object(
            'id', 'prod-007',
            'name', 'Tailored Chino',
            'category', 'Chinos',
            'brand', 'The Modern Man',
            'size', '34',
            'color', 'Khaki',
            'price', 2299,
            'cost', 750,
            'mrp', 2299,
            'maxDiscount', 150,
            'gst', 12,
            'stock', 16,
            'min', 5,
            'sku', 'KYN-0007',
            'image', '',
            'supplier', 'Deccan Denim Mills',
            'hsn', '6203'
          )
        )
      )
    )
  on conflict (id) do nothing;
end $$;
