-- ============================================================================
-- Kyntrix POS — Staff Device Store Load, Live Sales & Returns Sync RPCs
-- Paste & run ONCE in Supabase Dashboard -> SQL Editor -> Run
-- Enables Staff mobile phones (without Owner email/password login) to:
--   1. Load store products, customers, settings, sales & returns safely
--   2. Record Staff bills atomically into sales/sale_items/products/customers
--      using real server-side purchase cost for Owner profit reports
--   3. Record Staff returns and restock items immediately in Supabase
-- ============================================================================

create or replace function public.load_store_for_staff(p_owner_id text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_settings jsonb;
  v_products jsonb;
  v_customers jsonb;
  v_staff jsonb;
  v_attendance jsonb;
  v_sales jsonb;
  v_returns jsonb;
  v_seq integer := 1001;
  v_prefix text := 'INV';
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false);
  end if;

  select jsonb_build_object(
    'name', ss.name,
    'address', ss.address,
    'phone', ss.phone,
    'gstin', ss.gstin,
    'prefix', ss.prefix,
    'gst', ss.gst,
    'inclusive', ss.inclusive,
    'upi', ss.upi,
    'accent', ss.accent,
    'theme', ss.theme,
    'policy', ss.policy,
    'logo', ss.logo,
    'printer', ss.printer,
    'currency', ss.currency,
    'next_sequence', ss.next_sequence
  ),
  ss.next_sequence,
  coalesce(nullif(trim(ss.prefix), ''), 'INV')
  into v_settings, v_seq, v_prefix
  from public.store_settings ss
  where ss.owner_id = v_owner_id
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'category', p.category,
    'brand', p.brand,
    'size', p.size,
    'color', p.color,
    'mrp', p.mrp,
    'price', p.price,
    -- Keep supplier purchase cost confidential in public staff payload;
    -- record_staff_sale_from_device fills real unit_cost on the server.
    'cost', 0,
    'max_discount', p.max_discount,
    'gst', p.gst,
    'stock', p.stock,
    'min', p.min,
    'sku', p.sku,
    'image', p.image,
    'supplier', p.supplier,
    'hsn', p.hsn
  ) order by p.created_at asc), '[]'::jsonb)
  into v_products
  from public.products p
  where p.owner_id = v_owner_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'phone', c.phone,
    'email', c.email,
    'address', c.address
  ) order by c.created_at asc), '[]'::jsonb)
  into v_customers
  from public.customers c
  where c.owner_id = v_owner_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', st.id,
    'name', st.name,
    'code', st.code,
    'phone', st.phone,
    'active', st.active,
    'face_enrolled', st.face_enrolled,
    'credential_id', st.credential_id,
    'enrolled_mode', st.enrolled_mode
  ) order by st.created_at desc), '[]'::jsonb)
  into v_staff
  from public.staff_members st
  where st.owner_id = v_owner_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'staff_id', a.staff_id,
    'staff_name', a.staff_name,
    'check_in', a.check_in,
    'check_out', a.check_out,
    'expires_at', a.expires_at,
    'source', a.source
  ) order by a.check_in desc), '[]'::jsonb)
  into v_attendance
  from (
    select * from public.attendance_sessions
    where owner_id = v_owner_id
    order by check_in desc
    limit 100
  ) a;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'date', s.date,
    'customer', s.customer,
    'mrpTotal', s.mrp_total,
    'subtotal', s.subtotal,
    'discount', s.discount,
    'afterDiscount', s.after_discount,
    'tax', s.tax,
    'total', s.total,
    'payment', s.payment,
    'cashier', s.cashier,
    'staffId', s.staff_id,
    'returned', coalesce(s.returned, '{}'::jsonb),
    'sale_items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', si.id,
        'product_id', si.product_id,
        'product_name', si.product_name,
        'sku', si.sku,
        'size', si.size,
        'color', si.color,
        'qty', si.qty,
        'unit_mrp', si.unit_mrp,
        'unit_price', si.unit_price,
        'unit_cost', 0,
        'discount', si.discount,
        'gst', si.gst
      ))
      from public.sale_items si
      where si.sale_id = s.id
    ), '[]'::jsonb)
  ) order by s.date desc), '[]'::jsonb)
  into v_sales
  from (
    select * from public.sales
    where owner_id = v_owner_id
    order by date desc
    limit 400
  ) s;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'invoice', r.invoice,
    'date', r.date,
    'productId', r.product_id,
    'product', r.product,
    'sku', r.sku,
    'qty', r.qty,
    'reason', r.reason,
    'refund', r.refund,
    'mrp', r.mrp,
    'discount', r.discount,
    'salePrice', r.sale_price,
    'sellable', r.sellable,
    'method', r.method
  ) order by r.date desc), '[]'::jsonb)
  into v_returns
  from (
    select * from public.returns
    where owner_id = v_owner_id
    order by date desc
    limit 400
  ) r;

  return jsonb_build_object(
    'ok', true,
    'owner_id', v_owner_id,
    'settings', v_settings,
    'sequence', coalesce(v_seq, 1001),
    'products', v_products,
    'customers', v_customers,
    'staff', v_staff,
    'attendance', v_attendance,
    'sales', v_sales,
    'returns', v_returns
  );
end;
$$;

create or replace function public.record_staff_sale_from_device(
  p_owner_id text,
  p_sale jsonb,
  p_customer jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_staff_id text;
  v_sale_id text;
  v_sale_date timestamptz;
  v_customer_name text;
  v_customer_phone text;
  v_customer_id text;
  v_prefix text := 'INV';
  v_seq integer := 1001;
  v_existing record;
  v_item jsonb;
  v_prod_id text;
  v_qty integer;
  v_real_cost numeric(12,2);
  v_item_id uuid;
  v_line_mrp numeric(12,2);
  v_line_price numeric(12,2);
  v_line_disc numeric(12,2);
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false, 'error', 'No store owner');
  end if;

  v_staff_id := nullif(trim(coalesce(p_sale->>'staffId', '')), '');
  if v_staff_id is null or not exists (
    select 1 from public.staff_members
    where id = v_staff_id and owner_id = v_owner_id and active = true
  ) then
    return jsonb_build_object('ok', false, 'error', 'Active staff member required');
  end if;

  v_sale_id := trim(coalesce(p_sale->>'id', ''));
  v_sale_date := coalesce(nullif(p_sale->>'date', '')::timestamptz, now());
  v_customer_name := coalesce(nullif(trim(p_sale->>'customer'), ''), 'Walk-in customer');
  v_customer_phone := trim(coalesce(p_customer->>'phone', p_sale->>'customerPhone', ''));

  select coalesce(nullif(trim(prefix), ''), 'INV'), coalesce(next_sequence, 1001)
  into v_prefix, v_seq
  from public.store_settings
  where owner_id = v_owner_id
  limit 1;

  if v_sale_id = '' then
    v_sale_id := v_prefix || '-' || v_seq;
  end if;

  -- Check for exact retry vs cross-device sequence collision
  select id, date, total, customer into v_existing
  from public.sales
  where id = v_sale_id and owner_id = v_owner_id
  limit 1;

  if v_existing.id is not null then
    if abs(extract(epoch from (v_existing.date - v_sale_date))) < 5
       and coalesce(v_existing.total, 0) = coalesce((p_sale->>'total')::numeric, 0)
       and coalesce(v_existing.customer, '') = v_customer_name then
      return jsonb_build_object(
        'ok', true,
        'owner_id', v_owner_id,
        'sale_id', v_sale_id,
        'next_sequence', v_seq
      );
    end if;

    select greatest(
      coalesce(v_seq, 1001),
      coalesce((
        select max((regexp_replace(id, '.*?(\d+)$', '\1'))::integer) + 1
        from public.sales
        where owner_id = v_owner_id
          and id like v_prefix || '-%'
          and regexp_replace(id, '.*?(\d+)$', '\1') ~ '^\d+$'
      ), 1001)
    ) into v_seq;

    while exists (select 1 from public.sales where owner_id = v_owner_id and id = v_prefix || '-' || v_seq) loop
      v_seq := v_seq + 1;
    end loop;
    v_sale_id := v_prefix || '-' || v_seq;
  end if;

  -- Upsert customer by id/phone if provided
  if v_customer_phone <> '' then
    select id into v_customer_id
    from public.customers
    where owner_id = v_owner_id
      and (regexp_replace(phone, '\D', '', 'g') = regexp_replace(v_customer_phone, '\D', '', 'g')
           or lower(name) = lower(v_customer_name))
    limit 1;

    if v_customer_id is null then
      v_customer_id := coalesce(nullif(trim(p_customer->>'id'), ''), 'cust-' || substr(gen_random_uuid()::text, 1, 8));
      insert into public.customers (id, owner_id, name, phone, email, address)
      values (
        v_customer_id,
        v_owner_id,
        coalesce(nullif(trim(p_customer->>'name'), ''), v_customer_name),
        v_customer_phone,
        coalesce(p_customer->>'email', ''),
        coalesce(p_customer->>'address', '')
      )
      on conflict (id) do nothing;
    else
      update public.customers
      set phone = case when coalesce(phone, '') = '' then v_customer_phone else phone end
      where id = v_customer_id and owner_id = v_owner_id;
    end if;
  end if;

  insert into public.sales (
    id, owner_id, customer_id, customer, date, mrp_total, subtotal, discount,
    after_discount, tax, total, payment, cashier, staff_id, returned
  )
  values (
    v_sale_id,
    v_owner_id,
    v_customer_id,
    v_customer_name,
    v_sale_date,
    coalesce((p_sale->>'mrpTotal')::numeric, (p_sale->>'subtotal')::numeric, 0),
    coalesce((p_sale->>'subtotal')::numeric, 0),
    coalesce((p_sale->>'discount')::numeric, 0),
    coalesce((p_sale->>'afterDiscount')::numeric, (p_sale->>'total')::numeric, 0),
    coalesce((p_sale->>'tax')::numeric, 0),
    coalesce((p_sale->>'total')::numeric, 0),
    coalesce(nullif(p_sale->>'payment', ''), 'Cash'),
    coalesce(p_sale->>'cashier', 'Staff'),
    v_staff_id,
    coalesce(p_sale->'returned', '{}'::jsonb)
  );

  for v_item in select * from jsonb_array_elements(coalesce(p_sale->'items', '[]'::jsonb)) loop
    v_prod_id := nullif(trim(coalesce(v_item->'product'->>'id', '')), '');
    v_qty := greatest(1, floor(coalesce((v_item->>'qty')::numeric, 1))::integer);
    v_line_mrp := coalesce((v_item->'product'->>'mrp')::numeric, (v_item->'product'->>'price')::numeric, 0);
    v_line_price := coalesce((v_item->'product'->>'price')::numeric, v_line_mrp);
    v_line_disc := coalesce((v_item->>'discount')::numeric, 0);

    select cost into v_real_cost
    from public.products
    where id = v_prod_id and owner_id = v_owner_id
    limit 1;

    if not found then
      v_prod_id := null;
      v_real_cost := coalesce((v_item->'product'->>'cost')::numeric, 0);
    else
      update public.products
      set stock = greatest(0, stock - v_qty),
          updated_at = now()
      where id = v_prod_id and owner_id = v_owner_id;

      insert into public.stock_movements (id, owner_id, product_id, product, quantity, reason, date)
      values (
        'mov-' || substr(gen_random_uuid()::text, 1, 12),
        v_owner_id,
        v_prod_id,
        coalesce(v_item->'product'->>'name', 'Item'),
        -v_qty,
        v_sale_id,
        v_sale_date
      );
    end if;

    v_item_id := coalesce(
      nullif(trim(coalesce(v_item->>'id', '')), '')::uuid,
      gen_random_uuid()
    );

    insert into public.sale_items (
      id, sale_id, product_id, product_name, sku, size, color, qty,
      unit_mrp, unit_price, unit_cost, discount, gst, line_total
    )
    values (
      v_item_id,
      v_sale_id,
      v_prod_id,
      coalesce(v_item->'product'->>'name', 'Item'),
      coalesce(v_item->'product'->>'sku', ''),
      coalesce(v_item->'product'->>'size', ''),
      coalesce(v_item->'product'->>'color', ''),
      v_qty,
      v_line_mrp,
      v_line_price,
      coalesce(v_real_cost, 0),
      v_line_disc,
      coalesce((v_item->'product'->>'gst')::numeric, 0),
      greatest(0, (v_line_price - v_line_disc) * v_qty)
    )
    on conflict (id) do nothing;
  end loop;

  if regexp_replace(v_sale_id, '.*?(\d+)$', '\1') ~ '^\d+$' then
    v_seq := greatest(
      coalesce(v_seq, 1001),
      (regexp_replace(v_sale_id, '.*?(\d+)$', '\1'))::integer + 1
    );
    update public.store_settings
    set next_sequence = greatest(next_sequence, v_seq),
        updated_at = now()
    where owner_id = v_owner_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'owner_id', v_owner_id,
    'sale_id', v_sale_id,
    'next_sequence', v_seq
  );
end;
$$;

create or replace function public.record_staff_return_from_device(
  p_owner_id text,
  p_staff_id text,
  p_invoice_id text,
  p_returned jsonb,
  p_returns jsonb,
  p_stock_deltas jsonb default '[]'::jsonb,
  p_movements jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_entry jsonb;
  v_delta jsonb;
  v_mov jsonb;
  v_prod_id text;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false);
  end if;

  if nullif(trim(coalesce(p_staff_id, '')), '') is null or not exists (
    select 1 from public.staff_members
    where id = p_staff_id and owner_id = v_owner_id and active = true
  ) then
    return jsonb_build_object('ok', false, 'error', 'Active staff member required');
  end if;

  update public.sales
  set returned = coalesce(p_returned, '{}'::jsonb)
  where id = p_invoice_id and owner_id = v_owner_id;

  for v_entry in select * from jsonb_array_elements(coalesce(p_returns, '[]'::jsonb)) loop
    v_prod_id := nullif(trim(coalesce(v_entry->>'productId', '')), '');
    if v_prod_id is not null and not exists (
      select 1 from public.products where id = v_prod_id and owner_id = v_owner_id
    ) then
      v_prod_id := null;
    end if;

    insert into public.returns (
      id, owner_id, invoice, date, product_id, product, sku, qty, reason,
      refund, mrp, discount, sale_price, sellable, method
    )
    values (
      v_entry->>'id',
      v_owner_id,
      coalesce(v_entry->>'invoice', p_invoice_id),
      coalesce(nullif(v_entry->>'date', '')::timestamptz, now()),
      v_prod_id,
      coalesce(v_entry->>'product', ''),
      coalesce(v_entry->>'sku', ''),
      greatest(1, floor(coalesce((v_entry->>'qty')::numeric, 1))::integer),
      coalesce(v_entry->>'reason', ''),
      coalesce((v_entry->>'refund')::numeric, 0),
      coalesce((v_entry->>'mrp')::numeric, 0),
      coalesce((v_entry->>'discount')::numeric, 0),
      coalesce((v_entry->>'salePrice')::numeric, 0),
      coalesce((v_entry->>'sellable')::boolean, true),
      coalesce(v_entry->>'method', 'Cash')
    )
    on conflict (id) do nothing;
  end loop;

  for v_delta in select * from jsonb_array_elements(coalesce(p_stock_deltas, '[]'::jsonb)) loop
    v_prod_id := nullif(trim(coalesce(v_delta->>'productId', '')), '');
    if v_prod_id is not null then
      update public.products
      set stock = greatest(0, stock + coalesce((v_delta->>'delta')::integer, 0)),
          updated_at = now()
      where id = v_prod_id and owner_id = v_owner_id;
    end if;
  end loop;

  for v_mov in select * from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) loop
    v_prod_id := nullif(trim(coalesce(v_mov->>'productId', '')), '');
    if v_prod_id is not null and not exists (
      select 1 from public.products where id = v_prod_id and owner_id = v_owner_id
    ) then
      v_prod_id := null;
    end if;
    insert into public.stock_movements (id, owner_id, product_id, product, quantity, reason, date)
    values (
      coalesce(v_mov->>'id', 'mov-' || substr(gen_random_uuid()::text, 1, 12)),
      v_owner_id,
      v_prod_id,
      coalesce(v_mov->>'product', ''),
      coalesce((v_mov->>'quantity')::integer, 0),
      coalesce(v_mov->>'reason', ''),
      coalesce(nullif(v_mov->>'date', '')::timestamptz, now())
    )
    on conflict (id) do nothing;
  end loop;

  return jsonb_build_object('ok', true, 'owner_id', v_owner_id);
end;
$$;

grant execute on function public.load_store_for_staff(text) to anon, authenticated;
grant execute on function public.record_staff_sale_from_device(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.record_staff_return_from_device(text, text, text, jsonb, jsonb, jsonb, jsonb) to anon, authenticated;
