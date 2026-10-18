begin;

-- One employee profile may be connected to only one VISION-OS account,
-- and one VISION-OS account may represent only one employee.
create unique index if not exists employee_linked_user_unique
  on public.employee (linked_user_id)
  where linked_user_id is not null;

-- Matching by email must be unambiguous inside one business.
create unique index if not exists employee_business_email_unique
  on public.employee (
    business_id,
    lower(email)
  )
  where email is not null;


create or replace function vision_private.sync_employee_account(
  p_user_id integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user public.system_user%rowtype;
  v_role_name text;
  v_employee_id integer;
  v_existing_linked_user_id integer;
begin
  select *
  into v_user
  from public.system_user
  where user_id = p_user_id
    and is_active;

  if not found then
    return null;
  end if;

  select r.role_name
  into v_role_name
  from public.user_role ur
  join public.role r
    on r.role_id = ur.role_id
  where ur.user_id = p_user_id
    and r.role_name in (
      'Manager',
      'Operations Staff'
    )
  order by
    case r.role_name
      when 'Manager' then 1
      else 2
    end
  limit 1;

  if v_role_name is null then
    return null;
  end if;

  select
    e.employee_id,
    e.linked_user_id
  into
    v_employee_id,
    v_existing_linked_user_id
  from public.employee e
  where e.business_id = v_user.business_id
    and e.email is not null
    and lower(e.email) = lower(v_user.email)
  for update;

  if found then
    if v_existing_linked_user_id is not null
       and v_existing_linked_user_id <> p_user_id
    then
      raise exception using
        errcode = '23505',
        message =
          'This employee profile is already linked to another VISION-OS account.';
    end if;

    update public.employee
    set
      linked_user_id = p_user_id,
      revision = revision + 1,
      updated_at = clock_timestamp()
    where employee_id = v_employee_id
      and business_id = v_user.business_id;

    return v_employee_id;
  end if;

  insert into public.employee (
    business_id,
    first_name,
    last_name,
    email,
    job_title,
    employment_status,
    linked_user_id,
    created_by
  )
  values (
    v_user.business_id,
    v_user.first_name,
    v_user.last_name,
    lower(v_user.email),
    case
      when v_role_name = 'Manager'
        then 'Manager'
      else 'Operations Staff'
    end,
    'active',
    p_user_id,
    p_user_id
  )
  returning employee_id
  into v_employee_id;

  return v_employee_id;
end;
$function$;

revoke all
on function vision_private.sync_employee_account(integer)
from public, anon, authenticated;


create or replace function vision_private.sync_employee_account_from_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform vision_private.sync_employee_account(
    new.user_id
  );

  return new;
end;
$function$;

revoke all
on function vision_private.sync_employee_account_from_role()
from public, anon, authenticated;


drop trigger if exists sync_employee_account_from_role
on public.user_role;

create trigger sync_employee_account_from_role
after insert or update of role_id
on public.user_role
for each row
execute function
  vision_private.sync_employee_account_from_role();


-- Backfill existing Manager and Operations Staff accounts.
do $function$
declare
  v_user_id integer;
begin
  for v_user_id in
    select distinct su.user_id
    from public.system_user su
    join public.user_role ur
      on ur.user_id = su.user_id
    join public.role r
      on r.role_id = ur.role_id
    where su.is_active
      and su.auth_user_id is not null
      and r.role_name in (
        'Manager',
        'Operations Staff'
      )
  loop
    perform vision_private.sync_employee_account(
      v_user_id
    );
  end loop;
end;
$function$;


-- The current payslip function also allows a manager to read payslips
-- belonging to direct reports. Remove that condition so an employee or
-- manager sees only the payslips attached to their own linked profile.
do $function$
declare
  v_definition text;
  v_old_condition constant text :=
    'or (v_is_manager and e.manager_user_id = v_user_id)';
begin
  select pg_get_functiondef(p.oid)
  into v_definition
  from pg_proc p
  join pg_namespace n
    on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname =
      'employee_payslip_workspace'
    and pg_get_function_identity_arguments(p.oid) =
      'p_operation text, p_input jsonb';

  if v_definition is null then
    raise exception
      'employee_payslip_workspace(text, jsonb) was not found';
  end if;

  if position(v_old_condition in v_definition) > 0 then
    v_definition := replace(
      v_definition,
      v_old_condition,
      'or false'
    );

    execute v_definition;
  end if;
end;
$function$;

commit;