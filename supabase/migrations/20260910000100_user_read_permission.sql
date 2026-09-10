begin;

-- Confirm the required role definitions exist.
do $$
begin
  if (
    select count(*)
    from public.role
    where role_name in (
      'Business Owner',
      'Manager',
      'Operations Staff'
    )
  ) <> 3 then
    raise exception 'Required application roles are missing.';
  end if;
end;
$$;

-- First implemented permission.
insert into public.permission (
  permission_code,
  description
)
values (
  'users.read',
  'View application users within your own business.'
)
on conflict (permission_code) do nothing;

-- Owners and Managers receive users.read.
-- Operations Staff receive no mapping for this permission.
insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in ('Business Owner', 'Manager')
  and p.permission_code = 'users.read'
on conflict (role_id, permission_id) do nothing;

-- Protected, paginated user directory.
create function public.get_business_members(
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_user public.system_user%rowtype;
  v_business_active boolean;
  v_members jsonb;
  v_total bigint;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_user
  from public.system_user
  where auth_user_id = v_auth_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  if not v_user.is_active then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id = v_user.business_id;

  if v_business_active is distinct from true then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  -- Check current database role assignments on every request.
  if not exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_user.user_id
      and p.permission_code = 'users.read'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to view business users.';
  end if;

  if p_limit is null
     or p_limit not between 1 and 100
     or p_offset is null
     or p_offset not between 0 and 1000000
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid pagination values.';
  end if;

  select count(*)
  into v_total
  from public.system_user
  where business_id = v_user.business_id;

  select coalesce(
    jsonb_agg(to_jsonb(m) order by m.user_id),
    '[]'::jsonb
  )
  into v_members
  from (
    select
      user_id,
      first_name,
      last_name,
      email,
      is_active
    from public.system_user
    where business_id = v_user.business_id
    order by user_id
    limit p_limit
    offset p_offset
  ) as m;

  return jsonb_build_object(
    'business_id', v_user.business_id,
    'members', v_members,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

revoke all on function public.get_business_members(integer, integer)
from public, anon, authenticated;

grant execute on function public.get_business_members(integer, integer)
to authenticated;

commit;