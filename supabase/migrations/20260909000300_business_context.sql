begin;

create function public.get_business_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_user public.system_user%rowtype;
  v_business public.business%rowtype;
  v_roles jsonb;
  v_permissions jsonb;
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
    return jsonb_build_object(
      'onboarding_required', true,
      'business', null,
      'user', null,
      'roles', '[]'::jsonb,
      'permissions', '[]'::jsonb
    );
  end if;

  if not v_user.is_active then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  select *
  into v_business
  from public.business
  where business_id = v_user.business_id;

  if not found then
    raise exception using
      errcode = 'PT500',
      message = 'Business record is missing.';
  end if;

  if not v_business.is_active then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  select coalesce(
    jsonb_agg(r.role_name order by r.role_name),
    '[]'::jsonb
  )
  into v_roles
  from public.user_role as ur
  join public.role as r
    on r.role_id = ur.role_id
  where ur.user_id = v_user.user_id;

  select coalesce(
    jsonb_agg(p.permission_code order by p.permission_code),
    '[]'::jsonb
  )
  into v_permissions
  from (
    select distinct pe.permission_code
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as pe
      on pe.permission_id = rp.permission_id
    where ur.user_id = v_user.user_id
  ) as p;

  return jsonb_build_object(
    'onboarding_required', false,
    'business', jsonb_build_object(
      'business_id', v_business.business_id,
      'business_name', v_business.business_name
    ),
    'user', jsonb_build_object(
      'user_id', v_user.user_id,
      'first_name', v_user.first_name,
      'last_name', v_user.last_name,
      'email', v_user.email
    ),
    'roles', v_roles,
    'permissions', v_permissions
  );
end;
$$;

revoke all on function public.get_business_context()
from public, anon, authenticated;

grant execute on function public.get_business_context()
to authenticated;

commit;