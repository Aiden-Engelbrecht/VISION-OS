begin;


/* ============================================================
 * EMPLOYEE DIRECTORY → TEAM WORK SYNCHRONIZATION
 *
 * public.employee.manager_user_id is the authoritative current
 * manager assignment.
 *
 * public.employee_manager stores the corresponding Team Work
 * relationship and its history.
 * ========================================================== */


create or replace function
  vision_private.sync_employee_manager_from_directory()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_user_id integer;
begin
  /*
   * Resolve the VISION-OS user performing the Employee directory
   * change. During account-linking operations, fall back to the
   * employee record creator when necessary.
   */
  select su.user_id
  into actor_user_id
  from public.system_user as su
  where su.auth_user_id = auth.uid()
    and su.business_id = new.business_id
    and su.is_active
  limit 1;

  actor_user_id := coalesce(
    actor_user_id,
    new.created_by,
    new.manager_user_id,
    new.linked_user_id
  );


  /*
   * If the linked VISION-OS account changed, close the Team Work
   * relationship belonging to the previously linked account.
   */
  if tg_op = 'UPDATE'
     and old.linked_user_id is not null
     and old.linked_user_id
       is distinct from new.linked_user_id
  then
    update public.employee_manager as em
    set
      relationship_status = 'ended',
      ended_at = clock_timestamp(),
      end_reason =
        'The employee account link changed in the Employee directory.',
      revision = em.revision + 1,
      updated_at = clock_timestamp()
    where em.business_id = old.business_id
      and em.employee_user_id = old.linked_user_id
      and em.relationship_status = 'active';
  end if;


  /*
   * Close an active relationship that no longer agrees with the
   * current Employee directory record.
   */
  if new.linked_user_id is not null then
    update public.employee_manager as em
    set
      relationship_status = 'ended',
      ended_at = clock_timestamp(),
      end_reason =
        case
          when new.employment_status <> 'active' then
            'The employee is no longer active in the Employee directory.'
          when new.manager_user_id is null then
            'The employee no longer has an assigned manager.'
          else
            'The employee manager assignment changed.'
        end,
      revision = em.revision + 1,
      updated_at = clock_timestamp()
    where em.business_id = new.business_id
      and em.employee_user_id = new.linked_user_id
      and em.relationship_status = 'active'
      and (
        new.employment_status <> 'active'
        or new.manager_user_id is null
        or em.manager_user_id <> new.manager_user_id
      );
  end if;


  /*
   * Create the derived Team Work relationship only when:
   *
   * - the employee record is active;
   * - the employee has a linked active VISION-OS account;
   * - the selected manager is active;
   * - the selected manager has the Manager role;
   * - the relationship does not already exist.
   */
  if new.employment_status = 'active'
     and new.linked_user_id is not null
     and new.manager_user_id is not null
     and actor_user_id is not null
     and exists (
       select 1
       from public.system_user as employee_user
       where employee_user.user_id = new.linked_user_id
         and employee_user.business_id = new.business_id
         and employee_user.is_active
     )
     and exists (
       select 1
       from public.system_user as manager_user
       join public.user_role as manager_role
         on manager_role.user_id = manager_user.user_id
       join public.role as role_record
         on role_record.role_id = manager_role.role_id
       where manager_user.user_id = new.manager_user_id
         and manager_user.business_id = new.business_id
         and manager_user.is_active
         and role_record.role_name = 'Manager'
     )
     and not exists (
       select 1
       from public.employee_manager as em
       where em.business_id = new.business_id
         and em.employee_user_id = new.linked_user_id
         and em.manager_user_id = new.manager_user_id
         and em.relationship_status = 'active'
     )
  then
    insert into public.employee_manager (
      business_id,
      employee_user_id,
      manager_user_id,
      assigned_by_user_id,
      relationship_status
    )
    values (
      new.business_id,
      new.linked_user_id,
      new.manager_user_id,
      actor_user_id,
      'active'
    );
  end if;

  return new;
end;
$function$;


revoke all
on function
  vision_private.sync_employee_manager_from_directory()
from public, anon, authenticated, service_role;


comment on function
  vision_private.sync_employee_manager_from_directory()
is
  'Internal trigger handler that synchronizes Team Work manager history from the authoritative Employee directory.';


/* ============================================================
 * DIRECTORY AUTHORITY GUARD
 *
 * Prevent public.employee_manager from containing an active
 * relationship that disagrees with public.employee.
 * ========================================================== */


create or replace function
  vision_private.enforce_employee_manager_directory_authority()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  /*
   * An active Team Work relationship is valid only when the
   * Employee directory contains the same current assignment.
   */
  if new.relationship_status = 'active'
     and not exists (
       select 1
       from public.employee as employee_record
       where employee_record.business_id = new.business_id
         and employee_record.linked_user_id =
           new.employee_user_id
         and employee_record.manager_user_id =
           new.manager_user_id
         and employee_record.employment_status = 'active'
     )
  then
    raise sqlstate 'PT409'
      using message =
        'Assign the employee manager from the Employees section.';
  end if;


  /*
   * A caller may not end the current relationship while the
   * Employee directory still records that assignment.
   *
   * The directory synchronization trigger first changes the
   * Employee record, so valid directory-driven changes pass.
   */
  if tg_op = 'UPDATE'
     and old.relationship_status = 'active'
     and new.relationship_status = 'ended'
     and exists (
       select 1
       from public.employee as employee_record
       where employee_record.business_id = old.business_id
         and employee_record.linked_user_id =
           old.employee_user_id
         and employee_record.manager_user_id =
           old.manager_user_id
         and employee_record.employment_status = 'active'
     )
  then
    raise sqlstate 'PT409'
      using message =
        'Change the employee manager from the Employees section.';
  end if;

  return new;
end;
$function$;


revoke all
on function
  vision_private.enforce_employee_manager_directory_authority()
from public, anon, authenticated, service_role;


comment on function
  vision_private.enforce_employee_manager_directory_authority()
is
  'Internal trigger handler that prevents Team Work manager relationships from disagreeing with the Employee directory.';


/* ============================================================
 * TRIGGERS
 * ========================================================== */


drop trigger if exists
  synchronize_employee_manager_from_directory
on public.employee;


create trigger
  synchronize_employee_manager_from_directory
after insert or update of
  linked_user_id,
  manager_user_id,
  employment_status
on public.employee
for each row
execute function
  vision_private.sync_employee_manager_from_directory();


drop trigger if exists
  enforce_employee_manager_directory_authority
on public.employee_manager;


create trigger
  enforce_employee_manager_directory_authority
before insert or update
on public.employee_manager
for each row
execute function
  vision_private.enforce_employee_manager_directory_authority();


/* ============================================================
 * EXISTING-DATA RECONCILIATION
 *
 * Preserve incorrect or obsolete relationships as history,
 * but end them so they cannot authorize future task assignment.
 * ========================================================== */


update public.employee_manager as em
set
  relationship_status = 'ended',
  ended_at = clock_timestamp(),
  end_reason =
    'Reconciled with the authoritative Employee directory.',
  revision = em.revision + 1,
  updated_at = clock_timestamp()
where em.relationship_status = 'active'
  and not exists (
    select 1
    from public.employee as employee_record
    where employee_record.business_id = em.business_id
      and employee_record.linked_user_id =
        em.employee_user_id
      and employee_record.manager_user_id =
        em.manager_user_id
      and employee_record.employment_status = 'active'
  );


/*
 * Create missing active Team Work relationships from valid,
 * linked Employee directory records.
 */
insert into public.employee_manager (
  business_id,
  employee_user_id,
  manager_user_id,
  assigned_by_user_id,
  relationship_status
)
select
  employee_record.business_id,
  employee_record.linked_user_id,
  employee_record.manager_user_id,
  employee_record.created_by,
  'active'
from public.employee as employee_record
join public.system_user as employee_user
  on employee_user.user_id =
    employee_record.linked_user_id
 and employee_user.business_id =
    employee_record.business_id
 and employee_user.is_active
join public.system_user as manager_user
  on manager_user.user_id =
    employee_record.manager_user_id
 and manager_user.business_id =
    employee_record.business_id
 and manager_user.is_active
join public.user_role as manager_role
  on manager_role.user_id =
    manager_user.user_id
join public.role as role_record
  on role_record.role_id =
    manager_role.role_id
 and role_record.role_name = 'Manager'
where employee_record.employment_status = 'active'
  and employee_record.linked_user_id is not null
  and employee_record.manager_user_id is not null
  and not exists (
    select 1
    from public.employee_manager as em
    where em.business_id =
        employee_record.business_id
      and em.employee_user_id =
        employee_record.linked_user_id
      and em.manager_user_id =
        employee_record.manager_user_id
      and em.relationship_status = 'active'
  );


commit;