begin;

-- ============================================================================
-- EMPLOYEE INVITATION ONBOARDING
-- ============================================================================
-- This migration separates the two invitation workflows:
--
-- 1. Settings:
--    Business Owners may invite Managers.
--
-- 2. Employees:
--    Business Owners may invite Managers or Operations Staff.
--    Managers may invite Operations Staff assigned to their team.
--
-- Employee invitations are connected directly to an employee record.
-- Existing invitations remain valid because employee_id is nullable.
-- ============================================================================


-- ============================================================================
-- LINK INVITATIONS TO EMPLOYEES
-- ============================================================================

alter table public.business_invitation
  add column if not exists employee_id integer;

alter table public.business_invitation
  drop constraint if exists
    business_invitation_business_employee_fkey;

alter table public.business_invitation
  add constraint
    business_invitation_business_employee_fkey
  foreign key (
    business_id,
    employee_id
  )
  references public.employee(
    business_id,
    employee_id
  )
  on delete restrict;

create index if not exists
  business_invitation_employee_idx
on public.business_invitation(
  business_id,
  employee_id,
  created_at desc
)
where employee_id is not null;

create unique index if not exists
  business_invitation_pending_employee_idx
on public.business_invitation(
  business_id,
  employee_id
)
where
  employee_id is not null
  and status = 'pending';


-- ============================================================================
-- SETTINGS INVITATION PERMISSION
-- ============================================================================
-- Settings invitations are owner-only. Managers continue to create staff
-- invitations through the Employees module.

delete from public.role_permission as rp
using
  public.role as r,
  public.permission as p
where rp.role_id = r.role_id
  and rp.permission_id = p.permission_id
  and r.role_name = 'Manager'
  and p.permission_code = 'users.invite';


-- ============================================================================
-- CENTRAL INVITATION GUARD
-- ============================================================================
-- This trigger protects both the existing Settings invitation function and
-- the new employee invitation function.
--
-- A Settings invitation has no employee_id and may create a Manager only.
-- An Employee invitation has an employee_id and must match that employee's
-- business and email address.

create or replace function
vision_private.guard_business_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_inviter public.system_user%rowtype;
  v_role_name text;
  v_is_owner boolean;
  v_is_manager boolean;
  v_employee public.employee%rowtype;
begin
  select *
  into v_inviter
  from public.system_user
  where user_id = new.invited_by_user_id
    and is_active = true;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'The inviting user is not active.';
  end if;

  if v_inviter.business_id <> new.business_id then
    raise exception using
      errcode = 'PT403',
      message =
        'Invitations may be created only for the current business.';
  end if;

  select role_name
  into v_role_name
  from public.role
  where role_id = new.role_id;

  if v_role_name is null then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid role.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id = v_inviter.user_id
      and r.role_name = 'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id = v_inviter.user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  if new.employee_id is null then
    -- Settings may be used only by a Business Owner to invite a Manager.
    if not v_is_owner then
      raise exception using
        errcode = 'PT403',
        message =
          'Only Business Owners may send invitations from Settings.';
    end if;

    if v_role_name <> 'Manager' then
      raise exception using
        errcode = 'PT403',
        message =
          'Settings may be used only to invite Managers.';
    end if;

    return new;
  end if;

  select *
  into v_employee
  from public.employee
  where employee_id = new.employee_id
    and business_id = new.business_id;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Employee not found.';
  end if;

  if v_employee.employment_status = 'terminated' then
    raise exception using
      errcode = 'PT409',
      message =
        'A former employee cannot receive a new account invitation.';
  end if;

  if v_employee.linked_user_id is not null then
    raise exception using
      errcode = 'PT409',
      message =
        'This employee already has a linked VISION-OS account.';
  end if;

  if v_employee.email is null
     or lower(trim(v_employee.email)) = ''
  then
    raise exception using
      errcode = 'PT400',
      message =
        'Add a work email before inviting this employee.';
  end if;

  if lower(trim(new.email))
     <> lower(trim(v_employee.email))
  then
    raise exception using
      errcode = 'PT400',
      message =
        'The invitation email must match the employee work email.';
  end if;

  if v_is_owner then
    if v_role_name not in (
      'Manager',
      'Operations Staff'
    ) then
      raise exception using
        errcode = 'PT403',
        message =
          'Business Owners may invite Managers or Operations Staff.';
    end if;

    return new;
  end if;

  if v_is_manager then
    if v_role_name <> 'Operations Staff' then
      raise exception using
        errcode = 'PT403',
        message =
          'Managers may invite Operations Staff only.';
    end if;

    if v_employee.manager_user_id
       is distinct from v_inviter.user_id
    then
      raise exception using
        errcode = 'PT403',
        message =
          'Managers may invite only employees assigned to their team.';
    end if;

    return new;
  end if;

  raise exception using
    errcode = 'PT403',
    message =
      'You do not have permission to invite this employee.';
end;
$function$;

revoke all
on function
  vision_private.guard_business_invitation()
from public, anon, authenticated;

drop trigger if exists
  guard_business_invitation
on public.business_invitation;

create trigger guard_business_invitation
before insert or update of
  business_id,
  invited_by_user_id,
  email,
  role_id,
  employee_id
on public.business_invitation
for each row
execute function
  vision_private.guard_business_invitation();


-- ============================================================================
-- CREATE EMPLOYEE INVITATION
-- ============================================================================

create or replace function
public.create_employee_invitation(
  p_employee_id integer,
  p_role_name text,
  p_branch_ids integer[] default '{}'::integer[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_employee public.employee%rowtype;
  v_business_active boolean;
  v_is_owner boolean;
  v_is_manager boolean;
  v_can_manage_employees boolean;
  v_role_id integer;
  v_role_name text;
  v_email text;
  v_branch_ids integer[];
  v_valid_branch_count integer;
  v_invitation_id integer;
  v_expires_at timestamptz;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  if p_employee_id is null
     or p_employee_id <= 0
  then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid employee.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id
    and is_active = true;

  if not found then
    raise exception using
      errcode = 'PT403',
      message =
        'Complete business onboarding first.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id =
    v_current_user.business_id;

  if v_business_active is distinct from true then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role_permission rp
      on rp.role_id = ur.role_id
    join public.permission p
      on p.permission_id =
        rp.permission_id
    where ur.user_id =
      v_current_user.user_id
      and p.permission_code in (
        'employees.manage',
        'employees.manage_team'
      )
  )
  into v_can_manage_employees;

  if not v_can_manage_employees then
    raise exception using
      errcode = 'PT403',
      message =
        'Employee management permission is required.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name =
        'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  if not v_is_owner
     and not v_is_manager
  then
    raise exception using
      errcode = 'PT403',
      message =
        'You do not have permission to invite employees.';
  end if;

  select *
  into v_employee
  from public.employee
  where employee_id = p_employee_id
    and business_id =
      v_current_user.business_id
  for update;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Employee not found.';
  end if;

  if not v_is_owner
     and v_employee.manager_user_id
       is distinct from
         v_current_user.user_id
  then
    raise exception using
      errcode = 'PT403',
      message =
        'Managers may invite only employees assigned to their team.';
  end if;

  if v_employee.employment_status =
     'terminated'
  then
    raise exception using
      errcode = 'PT409',
      message =
        'A former employee cannot receive an account invitation.';
  end if;

  if v_employee.linked_user_id
     is not null
  then
    raise exception using
      errcode = 'PT409',
      message =
        'This employee already has a linked VISION-OS account.';
  end if;

  v_email :=
    lower(trim(coalesce(
      v_employee.email,
      ''
    )));

  if v_email = ''
     or v_email !~
       '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  then
    raise exception using
      errcode = 'PT400',
      message =
        'Add a valid work email before inviting this employee.';
  end if;

  if exists (
    select 1
    from public.system_user
    where lower(email) = v_email
  ) then
    raise exception using
      errcode = 'PT409',
      message =
        'This email already belongs to a VISION-OS account.';
  end if;

  v_role_name :=
    trim(coalesce(p_role_name, ''));

  select role_id
  into v_role_id
  from public.role
  where role_name = v_role_name;

  if v_role_id is null then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid role.';
  end if;

  if v_is_owner
     and v_role_name not in (
       'Manager',
       'Operations Staff'
     )
  then
    raise exception using
      errcode = 'PT403',
      message =
        'Business Owners may invite Managers or Operations Staff.';
  end if;

  if not v_is_owner
     and v_is_manager
     and v_role_name <>
       'Operations Staff'
  then
    raise exception using
      errcode = 'PT403',
      message =
        'Managers may invite Operations Staff only.';
  end if;

  v_branch_ids :=
    coalesce(
      p_branch_ids,
      '{}'::integer[]
    );

  if cardinality(v_branch_ids) <> (
    select count(
      distinct requested.branch_id
    )
    from unnest(v_branch_ids)
      as requested(branch_id)
  ) then
    raise exception using
      errcode = 'PT400',
      message =
        'Each branch may be selected only once.';
  end if;

  select count(*)
  into v_valid_branch_count
  from public.branch
  where business_id =
      v_current_user.business_id
    and is_active = true
    and branch_id =
      any(v_branch_ids);

  if v_valid_branch_count
     <> cardinality(v_branch_ids)
  then
    raise exception using
      errcode = 'PT400',
      message =
        'Select active branches from your business only.';
  end if;

  -- Expire old pending invitations for this employee.
  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id =
      v_current_user.business_id
    and employee_id =
      v_employee.employee_id
    and status = 'pending'
    and expires_at <= now();

  -- Expire old pending invitations for the same email.
  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id =
      v_current_user.business_id
    and email = v_email
    and status = 'pending'
    and expires_at <= now();

  if exists (
    select 1
    from public.business_invitation
    where business_id =
        v_current_user.business_id
      and employee_id =
        v_employee.employee_id
      and status = 'pending'
      and expires_at > now()
  ) then
    raise exception using
      errcode = 'PT409',
      message =
        'This employee already has a pending invitation.';
  end if;

  if exists (
    select 1
    from public.business_invitation
    where business_id =
        v_current_user.business_id
      and email = v_email
      and status = 'pending'
      and expires_at > now()
  ) then
    raise exception using
      errcode = 'PT409',
      message =
        'A pending invitation already exists for this email address.';
  end if;

  insert into public.business_invitation (
    business_id,
    invited_by_user_id,
    employee_id,
    email,
    role_id
  )
  values (
    v_current_user.business_id,
    v_current_user.user_id,
    v_employee.employee_id,
    v_email,
    v_role_id
  )
  returning
    invitation_id,
    expires_at
  into
    v_invitation_id,
    v_expires_at;

  insert into
    public.business_invitation_branch (
      invitation_id,
      branch_id
    )
  select
    v_invitation_id,
    requested.branch_id
  from unnest(v_branch_ids)
    as requested(branch_id);

  return jsonb_build_object(
    'invitation',
    jsonb_build_object(
      'invitation_id',
        v_invitation_id,
      'employee_id',
        v_employee.employee_id,
      'email',
        v_email,
      'role_name',
        v_role_name,
      'status',
        'pending',
      'expires_at',
        v_expires_at
    )
  );
end;
$function$;

revoke all
on function
  public.create_employee_invitation(
    integer,
    text,
    integer[]
  )
from public, anon, authenticated;

grant execute
on function
  public.create_employee_invitation(
    integer,
    text,
    integer[]
  )
to authenticated;


-- ============================================================================
-- GET EMPLOYEE INVITATION
-- ============================================================================

create or replace function
public.get_employee_invitation(
  p_employee_id integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_employee public.employee%rowtype;
  v_is_owner boolean;
  v_is_manager boolean;
  v_invitation jsonb;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id
    and is_active = true;

  if not found then
    raise exception using
      errcode = 'PT403',
      message =
        'Complete business onboarding first.';
  end if;

  select *
  into v_employee
  from public.employee
  where employee_id = p_employee_id
    and business_id =
      v_current_user.business_id;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Employee not found.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name =
        'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  if not v_is_owner
     and not (
       v_is_manager
       and v_employee.manager_user_id =
         v_current_user.user_id
     )
     and v_employee.linked_user_id
       is distinct from
         v_current_user.user_id
  then
    raise exception using
      errcode = 'PT403',
      message =
        'You cannot view this employee invitation.';
  end if;

  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id =
      v_current_user.business_id
    and employee_id =
      v_employee.employee_id
    and status = 'pending'
    and expires_at <= now();

  select jsonb_build_object(
    'invitation_id',
      i.invitation_id,
    'employee_id',
      i.employee_id,
    'email',
      i.email,
    'role_name',
      r.role_name,
    'status',
      i.status,
    'expires_at',
      i.expires_at,
    'created_at',
      i.created_at
  )
  into v_invitation
  from public.business_invitation i
  join public.role r
    on r.role_id = i.role_id
  where i.business_id =
      v_current_user.business_id
    and i.employee_id =
      v_employee.employee_id
  order by i.created_at desc
  limit 1;

  return jsonb_build_object(
    'employee_id',
      v_employee.employee_id,
    'linked_user_id',
      v_employee.linked_user_id,
    'invitation',
      v_invitation
  );
end;
$function$;

revoke all
on function
  public.get_employee_invitation(integer)
from public, anon, authenticated;

grant execute
on function
  public.get_employee_invitation(integer)
to authenticated;


-- ============================================================================
-- REVOKE EMPLOYEE INVITATION
-- ============================================================================

create or replace function
public.revoke_employee_invitation(
  p_employee_id integer,
  p_invitation_id integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_employee public.employee%rowtype;
  v_invitation public.business_invitation%rowtype;
  v_is_owner boolean;
  v_is_manager boolean;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id
    and is_active = true;

  if not found then
    raise exception using
      errcode = 'PT403',
      message =
        'Complete business onboarding first.';
  end if;

  select *
  into v_employee
  from public.employee
  where employee_id = p_employee_id
    and business_id =
      v_current_user.business_id;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Employee not found.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name =
        'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id =
      v_current_user.user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  if not v_is_owner
     and not (
       v_is_manager
       and v_employee.manager_user_id =
         v_current_user.user_id
     )
  then
    raise exception using
      errcode = 'PT403',
      message =
        'You cannot revoke this employee invitation.';
  end if;

  select *
  into v_invitation
  from public.business_invitation
  where invitation_id =
      p_invitation_id
    and employee_id =
      v_employee.employee_id
    and business_id =
      v_current_user.business_id
  for update;

  if not found then
    raise exception using
      errcode = 'PT404',
      message =
        'Employee invitation not found.';
  end if;

  if v_invitation.status <>
     'pending'
  then
    raise exception using
      errcode = 'PT409',
      message =
        'Only pending invitations can be revoked.';
  end if;

  update public.business_invitation
  set
    status = 'revoked',
    updated_at = now()
  where invitation_id =
    v_invitation.invitation_id;

  return jsonb_build_object(
    'employee_id',
      v_employee.employee_id,
    'invitation_id',
      v_invitation.invitation_id,
    'status',
      'revoked'
  );
end;
$function$;

revoke all
on function
  public.revoke_employee_invitation(
    integer,
    integer
  )
from public, anon, authenticated;

grant execute
on function
  public.revoke_employee_invitation(
    integer,
    integer
  )
to authenticated;


-- ============================================================================
-- INCLUDE EMPLOYEE LINK IN SETTINGS INVITATION RESULTS
-- ============================================================================
-- Replace only the invitation-list function so Settings can distinguish
-- Manager invitations from employee onboarding invitations.

create or replace function
public.get_business_invitations()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_business_active boolean;
  v_invitations jsonb;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message =
        'Complete business onboarding first.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id =
    v_current_user.business_id;

  if not v_current_user.is_active
     or v_business_active
       is distinct from true
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  if not exists (
    select 1
    from public.user_role ur
    join public.role_permission rp
      on rp.role_id = ur.role_id
    join public.permission p
      on p.permission_id =
        rp.permission_id
    where ur.user_id =
      v_current_user.user_id
      and p.permission_code =
        'users.read'
  ) then
    raise exception using
      errcode = 'PT403',
      message =
        'You do not have permission to view business users.';
  end if;

  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id =
      v_current_user.business_id
    and status = 'pending'
    and expires_at <= now();

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'invitation_id',
          i.invitation_id,
        'employee_id',
          i.employee_id,
        'email',
          i.email,
        'role_name',
          r.role_name,
        'status',
          i.status,
        'expires_at',
          i.expires_at,
        'created_at',
          i.created_at,
        'invited_by',
          jsonb_build_object(
            'user_id',
              invited_by.user_id,
            'first_name',
              invited_by.first_name,
            'last_name',
              invited_by.last_name
          ),
        'branches',
          coalesce(
            (
              select jsonb_agg(
                jsonb_build_object(
                  'branch_id',
                    b.branch_id,
                  'branch_name',
                    b.branch_name
                )
                order by b.branch_name
              )
              from
                public.business_invitation_branch ib
              join public.branch b
                on b.branch_id =
                  ib.branch_id
              where ib.invitation_id =
                i.invitation_id
            ),
            '[]'::jsonb
          )
      )
      order by
        case
          when i.status = 'pending'
            then 0
          else 1
        end,
        i.created_at desc
    ),
    '[]'::jsonb
  )
  into v_invitations
  from public.business_invitation i
  join public.role r
    on r.role_id = i.role_id
  join public.system_user invited_by
    on invited_by.user_id =
      i.invited_by_user_id
  where i.business_id =
    v_current_user.business_id;

  return jsonb_build_object(
    'invitations',
    v_invitations
  );
end;
$function$;

revoke all
on function
  public.get_business_invitations()
from public, anon, authenticated;

grant execute
on function
  public.get_business_invitations()
to authenticated;


-- ============================================================================
-- SAFETY CHECK
-- ============================================================================

do $function$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name =
        'business_invitation'
      and column_name = 'employee_id'
  ) then
    raise exception
      'Employee invitation linkage was not created.';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n
      on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname =
        'create_employee_invitation'
  ) then
    raise exception
      'Employee invitation function was not created.';
  end if;
end;
$function$;

commit;