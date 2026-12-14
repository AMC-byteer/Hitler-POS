-- ============================================================================
-- Kyntrix POS — Staff Face ID Sign Up, Login & Attendance Cloud Sync RPCs
-- Paste & run in Supabase Dashboard -> SQL Editor so Staff phones can sign up,
-- enroll 5-angle Camera Face ID, verify Face ID, and record 5h shifts directly
-- into public.staff_members & public.attendance_sessions without requiring an
-- Owner email/password login on every staff phone.
-- ============================================================================

create or replace function public.resolve_store_owner_id(p_owner_id text default '')
returns text
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select id from public.owners where id = nullif(trim(p_owner_id), '') limit 1),
    (select id from public.owners order by created_at asc limit 1)
  );
$$;

create or replace function public.list_staff_for_login(p_owner_id text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_staff jsonb;
  v_att jsonb;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('owner_id', null, 'staff', '[]'::jsonb, 'attendance', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'code', s.code,
    'phone', s.phone,
    'active', s.active,
    'faceEnrolled', s.face_enrolled,
    'credentialId', s.credential_id,
    'enrolledMode', s.enrolled_mode
  ) order by s.created_at desc), '[]'::jsonb)
  into v_staff
  from public.staff_members s
  where s.owner_id = v_owner_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'staffId', a.staff_id,
    'staffName', a.staff_name,
    'checkIn', a.check_in,
    'checkOut', a.check_out,
    'expiresAt', a.expires_at,
    'source', a.source
  ) order by a.check_in desc), '[]'::jsonb)
  into v_att
  from (
    select * from public.attendance_sessions
    where owner_id = v_owner_id
    order by check_in desc
    limit 100
  ) a;

  return jsonb_build_object(
    'owner_id', v_owner_id,
    'staff', v_staff,
    'attendance', v_att
  );
end;
$$;

create or replace function public.enroll_staff_from_device(
  p_owner_id text,
  p_staff_id text,
  p_name text,
  p_code text,
  p_phone text,
  p_credential_id text,
  p_enrolled_mode text default 'demo'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_staff_id text;
  v_mode text := case when p_enrolled_mode in ('webauthn', 'demo') then p_enrolled_mode else 'demo' end;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    raise exception 'No store owner found in public.owners';
  end if;

  -- Check if staff code already exists for this owner; reuse its id cleanly if so
  select id into v_staff_id
  from public.staff_members
  where owner_id = v_owner_id and upper(code) = upper(trim(p_code))
  limit 1;

  if v_staff_id is null then
    v_staff_id := coalesce(nullif(trim(p_staff_id), ''), 'st-' || substr(gen_random_uuid()::text, 1, 8));
    insert into public.staff_members (
      id, owner_id, name, code, phone, active, face_enrolled, credential_id, enrolled_mode
    )
    values (
      v_staff_id, v_owner_id, trim(p_name), upper(trim(p_code)), coalesce(trim(p_phone), ''), true, true, p_credential_id, v_mode
    )
    on conflict (id) do update
      set name = excluded.name,
          code = excluded.code,
          phone = excluded.phone,
          active = true,
          face_enrolled = true,
          credential_id = excluded.credential_id,
          enrolled_mode = excluded.enrolled_mode,
          updated_at = now();
  else
    update public.staff_members
    set name = trim(p_name),
        phone = coalesce(trim(p_phone), ''),
        active = true,
        face_enrolled = true,
        credential_id = p_credential_id,
        enrolled_mode = v_mode,
        updated_at = now()
    where id = v_staff_id and owner_id = v_owner_id;
  end if;

  return jsonb_build_object('owner_id', v_owner_id, 'staff_id', v_staff_id);
end;
$$;

create or replace function public.record_staff_attendance_from_device(
  p_owner_id text,
  p_session_id text,
  p_staff_id text,
  p_staff_name text,
  p_check_in timestamptz,
  p_check_out timestamptz,
  p_expires_at timestamptz,
  p_source text default 'face-id'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id text;
  v_src text := case when p_source in ('face-id', 're-checkin', 'manual') then p_source else 'face-id' end;
begin
  v_owner_id := public.resolve_store_owner_id(p_owner_id);
  if v_owner_id is null then
    return jsonb_build_object('ok', false);
  end if;

  -- Close any prior open shifts if checking in fresh
  if p_check_out is null then
    update public.attendance_sessions
    set check_out = p_check_in
    where owner_id = v_owner_id
      and staff_id = p_staff_id
      and check_out is null
      and id <> p_session_id;
  end if;

  insert into public.attendance_sessions (
    id, owner_id, staff_id, staff_name, check_in, check_out, expires_at, source
  )
  values (
    p_session_id, v_owner_id, p_staff_id, p_staff_name, p_check_in, p_check_out, p_expires_at, v_src
  )
  on conflict (id) do update
    set check_out = excluded.check_out,
        expires_at = excluded.expires_at;

  return jsonb_build_object('ok', true, 'owner_id', v_owner_id);
end;
$$;

grant execute on function public.resolve_store_owner_id(text) to anon, authenticated;
grant execute on function public.list_staff_for_login(text) to anon, authenticated;
grant execute on function public.enroll_staff_from_device(text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.record_staff_attendance_from_device(text, text, text, text, timestamptz, timestamptz, timestamptz, text) to anon, authenticated;
