begin;

create function public.onboard_business(
  p_business_name text,
  p_first_name text,
  p_last_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_email text;
  v_business_id integer;
  v_user_id integer;
  v_branch_id integer;
  v_owner_role_id integer;
begin
  -- Identity comes from the authenticated request,
  -- never from a user ID supplied in form data.
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  -- Require an existing, email-confirmed Auth account.
  select lower(trim(u.email))
  into v_email
  from auth.users as u
  where u.id = v_auth_id
    and u.email_confirmed_at is not null;

  if v_email is null or v_email = '' then
    raise exception using
      errcode = 'PT403',
      message = 'Confirm your email before creating a business.';
  end if;

  -- These limits also apply to direct RPC calls.
  if p_business_name is null
     or length(trim(p_business_name)) not between 1 and 200
     or p_first_name is null
     or length(trim(p_first_name)) not between 1 and 100
     or p_last_name is null
     or length(trim(p_last_name)) not between 1 and 100
  then
    raise exception using
      errcode = 'PT400',
      message = 'Provide a business name and your first and last name.';
  end if;

  -- The current ERD allows one business per application user.
  if exists (
    select 1
    from public.system_user
    where auth_user_id = v_auth_id
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'Your account already belongs to a business.';
  end if;

  select role_id
  into v_owner_role_id
  from public.role
  where role_name = 'Business Owner';

  if v_owner_role_id is null then
    raise exception using
      errcode = 'PT500',
      message = 'Business Owner role is not configured.';
  end if;

  insert into public.business (business_name)
  values (trim(p_business_name))
  returning business_id into v_business_id;

  insert into public.system_user (
    business_id,
    auth_user_id,
    first_name,
    last_name,
    email
  )
  values (
    v_business_id,
    v_auth_id,
    trim(p_first_name),
    trim(p_last_name),
    v_email
  )
  returning user_id into v_user_id;

  insert into public.user_role (user_id, role_id)
  values (v_user_id, v_owner_role_id);

  insert into public.branch (business_id, branch_name)
  values (v_business_id, 'Main Branch')
  returning branch_id into v_branch_id;

  insert into public.branch_user (
    business_id,
    branch_id,
    user_id
  )
  values (
    v_business_id,
    v_branch_id,
    v_user_id
  );

  return jsonb_build_object(
    'business', jsonb_build_object(
      'business_id', v_business_id,
      'business_name', trim(p_business_name)
    ),
    'user', jsonb_build_object(
      'user_id', v_user_id,
      'first_name', trim(p_first_name),
      'last_name', trim(p_last_name),
      'email', v_email
    ),
    'role', 'Business Owner',
    'branch', jsonb_build_object(
      'branch_id', v_branch_id,
      'branch_name', 'Main Branch'
    )
  );
end;
$$;

-- Only authenticated callers may execute this operation.
revoke all on function public.onboard_business(text, text, text)
from public, anon, authenticated;

grant execute on function public.onboard_business(text, text, text)
to authenticated;

commit;