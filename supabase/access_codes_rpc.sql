-- ============================================================================
-- Kyntrix POS — Owner Permanent Secret Code & Daily Morning Staff Code RPCs
-- Paste & run in Supabase Dashboard -> SQL Editor -> Run
-- Syncs Owner's permanent secret code & today's staff morning verification code
-- cleanly across Owner laptop and Staff phones without exposing them publicly.
-- ============================================================================

alter table public.store_settings
  add column if not exists owner_secret_code text not null default '',
  add column if not exists daily_staff_code text not null default '',
  add column if not exists daily_staff_code_date text not null default '';

create or replace function public.save_store_access_codes(
  p_owner_id text,
  p_owner_secret_code text default null,
  p_daily_staff_code text default null,
  p_daily_staff_code_date text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_store_owner(p_owner_id) then
    raise exception 'Not authorized for this store';
  end if;

  update public.store_settings
  set
    owner_secret_code = coalesce(p_owner_secret_code, owner_secret_code),
    daily_staff_code = coalesce(p_daily_staff_code, daily_staff_code),
    daily_staff_code_date = coalesce(p_daily_staff_code_date, daily_staff_code_date),
    updated_at = now()
  where owner_id = p_owner_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_store_access_codes(p_owner_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  if not public.is_store_owner(p_owner_id) then
    return jsonb_build_object('ok', false);
  end if;

  select owner_secret_code, daily_staff_code, daily_staff_code_date
  into v_row
  from public.store_settings
  where owner_id = p_owner_id
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'owner_secret_code', coalesce(v_row.owner_secret_code, ''),
    'daily_staff_code', coalesce(v_row.daily_staff_code, ''),
    'daily_staff_code_date', coalesce(v_row.daily_staff_code_date, '')
  );
end;
$$;

create or replace function public.verify_daily_staff_code(
  p_owner_id text default '',
  p_code text default '',
  p_date text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_row record;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false, 'has_custom', false);
  end if;

  select daily_staff_code, daily_staff_code_date
  into v_row
  from public.store_settings
  where owner_id = v_owner_id
  limit 1;

  if coalesce(v_row.daily_staff_code_date, '') = coalesce(p_date, '')
     and length(trim(coalesce(v_row.daily_staff_code, ''))) >= 4 then
    return jsonb_build_object(
      'ok', trim(coalesce(p_code, '')) = trim(v_row.daily_staff_code),
      'has_custom', true,
      'owner_id', v_owner_id
    );
  end if;

  return jsonb_build_object(
    'ok', false,
    'has_custom', false,
    'owner_id', v_owner_id
  );
end;
$$;

create or replace function public.verify_owner_secret_code(
  p_owner_id text default '',
  p_secret text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_secret text;
  v_owner record;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false);
  end if;

  select owner_secret_code
  into v_secret
  from public.store_settings
  where owner_id = v_owner_id
  limit 1;

  if length(trim(coalesce(v_secret, ''))) >= 4
     and trim(coalesce(p_secret, '')) = trim(v_secret) then
    select id, name, store_name, email, phone
    into v_owner
    from public.owners
    where id = v_owner_id
    limit 1;

    return jsonb_build_object(
      'ok', true,
      'owner_id', v_owner_id,
      'owner', jsonb_build_object(
        'id', v_owner.id,
        'name', v_owner.name,
        'storeName', v_owner.store_name,
        'email', v_owner.email,
        'phone', v_owner.phone
      )
    );
  end if;

  return jsonb_build_object('ok', false, 'owner_id', v_owner_id);
end;
$$;

grant execute on function public.save_store_access_codes(text, text, text, text) to authenticated;
grant execute on function public.get_store_access_codes(text) to authenticated;
grant execute on function public.verify_daily_staff_code(text, text, text) to anon, authenticated;
grant execute on function public.verify_owner_secret_code(text, text) to anon, authenticated;
