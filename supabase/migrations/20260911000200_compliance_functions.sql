begin;

-- Internal helper.
-- Checks identity, active status and current permission mappings.
-- It is not directly executable by application client roles.

create function public.require_compliance_business(
  p_permission text
)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user public.system_user%rowtype;
begin
  if auth.uid() is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_user
  from public.system_user
  where auth_user_id = auth.uid();

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  if not v_user.is_active
     or not exists (
       select 1
       from public.business
       where business_id = v_user.business_id
         and is_active
     )
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  if not exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_user.user_id
      and p.permission_code = p_permission
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission for this action.';
  end if;

  return v_user.business_id;
end;
$$;

revoke all on function public.require_compliance_business(text)
from public, anon, authenticated;

-- CREATE FRAMEWORK

create function public.create_compliance_framework(
  p_framework_name text,
  p_authority text,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_framework public.compliance_framework%rowtype;
begin
  v_business_id := public.require_compliance_business(
    'compliance.frameworks.manage'
  );

  if p_framework_name is null
     or length(trim(p_framework_name)) not between 1 and 200
     or length(p_authority) > 200
     or length(p_description) > 10000
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid framework details.';
  end if;

  insert into public.compliance_framework (
    business_id,
    framework_name,
    authority,
    description
  )
  values (
    v_business_id,
    trim(p_framework_name),
    nullif(trim(p_authority), ''),
    nullif(trim(p_description), '')
  )
  returning * into v_framework;

  return jsonb_build_object('framework', to_jsonb(v_framework));
end;
$$;

-- LIST FRAMEWORKS

create function public.list_compliance_frameworks(
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_frameworks jsonb;
  v_total bigint;
begin
  v_business_id := public.require_compliance_business(
    'compliance.frameworks.read'
  );

  if p_limit is null
     or p_limit not between 1 and 100
     or p_offset is null
     or p_offset not between 0 and 1000000
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid pagination.';
  end if;

  select count(*)
  into v_total
  from public.compliance_framework
  where business_id = v_business_id;

  select coalesce(
    jsonb_agg(to_jsonb(f) order by f.framework_id),
    '[]'::jsonb
  )
  into v_frameworks
  from (
    select *
    from public.compliance_framework
    where business_id = v_business_id
    order by framework_id
    limit p_limit offset p_offset
  ) as f;

  return jsonb_build_object(
    'frameworks', v_frameworks,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

-- FRAMEWORK DETAIL WITH PAGINATED REQUIREMENTS

create function public.get_compliance_framework(
  p_framework_id integer,
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_framework public.compliance_framework%rowtype;
  v_requirements jsonb;
  v_total bigint;
begin
  v_business_id := public.require_compliance_business(
    'compliance.frameworks.read'
  );

  if p_framework_id is null or p_framework_id < 1
     or p_limit is null or p_limit not between 1 and 100
     or p_offset is null or p_offset not between 0 and 1000000
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid framework ID or pagination.';
  end if;

  select *
  into v_framework
  from public.compliance_framework
  where framework_id = p_framework_id
    and business_id = v_business_id;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Framework not found.';
  end if;

  select count(*)
  into v_total
  from public.compliance_requirement
  where framework_id = v_framework.framework_id;

  select coalesce(
    jsonb_agg(to_jsonb(r) order by r.requirement_id),
    '[]'::jsonb
  )
  into v_requirements
  from (
    select *
    from public.compliance_requirement
    where framework_id = v_framework.framework_id
    order by requirement_id
    limit p_limit offset p_offset
  ) as r;

  return jsonb_build_object(
    'framework', to_jsonb(v_framework),
    'requirements', v_requirements,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

-- ADD REQUIREMENT

create function public.create_compliance_requirement(
  p_framework_id integer,
  p_requirement_title text,
  p_description text,
  p_frequency text,
  p_next_due_date date,
  p_priority text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_framework public.compliance_framework%rowtype;
  v_requirement public.compliance_requirement%rowtype;
begin
  v_business_id := public.require_compliance_business(
    'compliance.frameworks.manage'
  );

  if p_framework_id is null or p_framework_id < 1 then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid framework ID.';
  end if;

  select *
  into v_framework
  from public.compliance_framework
  where framework_id = p_framework_id
    and business_id = v_business_id
  for share;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Framework not found.';
  end if;

  if not v_framework.is_active then
    raise exception using
      errcode = 'PT409',
      message = 'Cannot add requirements to an inactive framework.';
  end if;

  if p_requirement_title is null
     or length(trim(p_requirement_title)) not between 1 and 200
     or length(p_description) > 10000
     or length(p_frequency) > 50
     or p_priority is null
     or p_priority not in ('low', 'medium', 'high', 'critical')
     or (
       p_next_due_date is not null
       and p_next_due_date not between date '1900-01-01'
                                  and date '9999-12-31'
     )
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid requirement details.';
  end if;

  insert into public.compliance_requirement (
    framework_id,
    requirement_title,
    description,
    frequency,
    next_due_date,
    priority
  )
  values (
    v_framework.framework_id,
    trim(p_requirement_title),
    nullif(trim(p_description), ''),
    nullif(trim(p_frequency), ''),
    p_next_due_date,
    p_priority
  )
  returning * into v_requirement;

  return jsonb_build_object('requirement', to_jsonb(v_requirement));
end;
$$;

-- Restrict public functions to authenticated callers.
-- Each function independently checks business permissions.

revoke all on function
  public.create_compliance_framework(text, text, text),
  public.list_compliance_frameworks(integer, integer),
  public.get_compliance_framework(integer, integer, integer),
  public.create_compliance_requirement(integer, text, text, text, date, text)
from public, anon, authenticated;

grant execute on function
  public.create_compliance_framework(text, text, text),
  public.list_compliance_frameworks(integer, integer),
  public.get_compliance_framework(integer, integer, integer),
  public.create_compliance_requirement(integer, text, text, text, date, text)
to authenticated;

commit;