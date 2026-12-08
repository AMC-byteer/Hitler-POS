-- ============================================================================
-- Kyntrix POS — Multiple Sizes & Quantities Product Seed (public.products)
-- Run in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Updates stock/prices if SKU already exists (safe to re-run & edit quantities).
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
    raise exception 'No owner found in public.owners. Sign up as Owner first.';
  end if;

  insert into public.products (
    id, owner_id, name, category, brand, size, color, mrp, price, cost, max_discount, gst, stock, min, sku, image, supplier, hsn
  )
  values
    -- 1. CHECKED SHIRT (S, M, L, XL, XXL)
    ('prod-chk-s',   v_owner_id, 'CHECKED SHIRT',          'Formal shirts', '', 'S',   '', 1499, 1499, 450, 100, 5,  8, 5, 'CHK-S',   '', '', ''),
    ('prod-chk-m',   v_owner_id, 'CHECKED SHIRT',          'Formal shirts', '', 'M',   '', 1499, 1499, 450, 100, 5, 12, 5, 'CHK-M',   '', '', ''),
    ('prod-chk-l',   v_owner_id, 'CHECKED SHIRT',          'Formal shirts', '', 'L',   '', 1499, 1499, 450, 100, 5, 10, 5, 'CHK-L',   '', '', ''),
    ('prod-chk-xl',  v_owner_id, 'CHECKED SHIRT',          'Formal shirts', '', 'XL',  '', 1499, 1499, 450, 100, 5,  6, 5, 'CHK-XL',  '', '', ''),
    ('prod-chk-xxl', v_owner_id, 'CHECKED SHIRT',          'Formal shirts', '', 'XXL', '', 1599, 1599, 480, 100, 5,  0, 5, 'CHK-XXL', '', '', ''),

    -- 2. Oxford Essential Shirt (S, M, L, XL)
    ('prod-oxf-s',   v_owner_id, 'Oxford Essential Shirt', 'Formal shirts', 'Urban Essentials', 'S',  'Cloud white', 1999, 1999, 650, 150, 5,  6, 5, 'KYN-0001-S',  '', '', ''),
    ('prod-001',     v_owner_id, 'Oxford Essential Shirt', 'Formal shirts', 'Urban Essentials', 'M',  'Cloud white', 1999, 1999, 650, 150, 5, 18, 5, 'KYN-0001',    '', '', ''),
    ('prod-oxf-l',   v_owner_id, 'Oxford Essential Shirt', 'Formal shirts', 'Urban Essentials', 'L',  'Cloud white', 1999, 1999, 650, 150, 5,  9, 5, 'KYN-0001-L',  '', '', ''),
    ('prod-oxf-xl',  v_owner_id, 'Oxford Essential Shirt', 'Formal shirts', 'Urban Essentials', 'XL', 'Cloud white', 1999, 1999, 650, 150, 5,  4, 5, 'KYN-0001-XL', '', '', ''),

    -- 3. Slim Fit Denim (30, 32, 34, 36)
    ('prod-den-30',  v_owner_id, 'Slim Fit Denim',         'Jeans',         'Deccan Denim',     '30', 'Indigo',      2999, 2999, 950, 250, 12,  7, 5, 'KYN-0004-30', '', '', ''),
    ('prod-004',     v_owner_id, 'Slim Fit Denim',         'Jeans',         'Deccan Denim',     '32', 'Indigo',      2999, 2999, 950, 250, 12, 11, 5, 'KYN-0004',    '', '', ''),
    ('prod-den-34',  v_owner_id, 'Slim Fit Denim',         'Jeans',         'Deccan Denim',     '34', 'Indigo',      2999, 2999, 950, 250, 12,  8, 5, 'KYN-0004-34', '', '', ''),
    ('prod-den-36',  v_owner_id, 'Slim Fit Denim',         'Jeans',         'Deccan Denim',     '36', 'Indigo',      2999, 2999, 950, 250, 12,  3, 5, 'KYN-0004-36', '', '', ''),

    -- 4. Classic Cotton Polo (S, M, L, XL)
    ('prod-pol-s',   v_owner_id, 'Classic Cotton Polo',    'Polos',         'Urban Essentials', 'S',  'Black',       1699, 1699, 550, 100, 5,  5, 5, 'KYN-0008-S',  '', '', ''),
    ('prod-pol-m',   v_owner_id, 'Classic Cotton Polo',    'Polos',         'Urban Essentials', 'M',  'Black',       1699, 1699, 550, 100, 5, 10, 5, 'KYN-0008-M',  '', '', ''),
    ('prod-008',     v_owner_id, 'Classic Cotton Polo',    'Polos',         'Urban Essentials', 'L',  'Black',       1699, 1699, 550, 100, 5,  0, 5, 'KYN-0008',    '', '', ''),
    ('prod-pol-xl',  v_owner_id, 'Classic Cotton Polo',    'Polos',         'Urban Essentials', 'XL', 'Black',       1699, 1699, 550, 100, 5,  6, 5, 'KYN-0008-XL', '', '', '')
  on conflict (owner_id, sku) do update
    set stock        = excluded.stock,
        cost         = excluded.cost,
        mrp          = excluded.mrp,
        price        = excluded.price,
        max_discount = excluded.max_discount,
        size         = excluded.size;
end $$;
