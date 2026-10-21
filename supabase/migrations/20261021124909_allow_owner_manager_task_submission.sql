begin;

-- ============================================================
-- VISION-OS
-- Allow managers to submit tasks assigned by Business Owners
-- ============================================================
--
-- Valid submission relationships:
--
-- 1. Manager assigns work to an employee:
--    - employee_manager must contain an active relationship.
--
-- 2. Business Owner assigns work to a manager:
--    - the task assigner and reviewer must be the owner;
--    - the assignee must currently have the Manager role.
--
-- Existing submission integrity, evidence and version controls
-- remain unchanged.
-- ============================================================

create or replace function
  vision_private.guard_task_completion_submission()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  task_record public.task%rowtype;
  expected_version integer;
  ready_evidence_count integer;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise sqlstate 'PT400'
        using message =
          'A completion submission must begin as a draft.';
    end if;

    select *
    into task_record
    from public.task
    where task_id = new.task_id
      and business_id = new.business_id
    for share;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Task not found.';
    end if;

    if task_record.assigned_user_id
         is distinct from new.employee_user_id
       or task_record.review_manager_user_id
         is distinct from new.manager_user_id
    then
      raise sqlstate 'PT400'
        using message =
          'The submission does not match the task assignment.';
    end if;

    if task_record.status not in (
      'todo',
      'in_progress'
    ) then
      raise sqlstate 'PT409'
        using message =
          'This task cannot accept a new completion submission.';
    end if;

    /*
     * Accept either:
     *
     * - a current manager-to-employee relationship; or
     * - a Business Owner task directly assigned to a Manager.
     */
    if not exists (
      select 1
      from public.employee_manager relation
      where relation.business_id =
          new.business_id
        and relation.employee_user_id =
          new.employee_user_id
        and relation.manager_user_id =
          new.manager_user_id
        and relation.relationship_status =
          'active'
    )
    and not (
      task_record.assigned_by_user_id
        is not distinct from new.manager_user_id

      and task_record.review_manager_user_id
        is not distinct from new.manager_user_id

      and exists (
        select 1
        from public.system_user owner_user
        join public.user_role owner_role
          on owner_role.user_id =
            owner_user.user_id
        join public.role owner_role_record
          on owner_role_record.role_id =
            owner_role.role_id
        where owner_user.user_id =
            new.manager_user_id
          and owner_user.business_id =
            new.business_id
          and owner_user.is_active
          and owner_role_record.role_name =
            'Business Owner'
      )

      and exists (
        select 1
        from public.system_user manager_user
        join public.user_role manager_role
          on manager_role.user_id =
            manager_user.user_id
        join public.role manager_role_record
          on manager_role_record.role_id =
            manager_role.role_id
        where manager_user.user_id =
            new.employee_user_id
          and manager_user.business_id =
            new.business_id
          and manager_user.is_active
          and manager_role_record.role_name =
            'Manager'
      )
    )
    then
      raise sqlstate 'PT409'
        using message =
          'The task assignee is not currently assigned to this reviewer.';
    end if;

    select
      coalesce(
        max(existing.version_number),
        0
      ) + 1
    into expected_version
    from public.task_completion_submission existing
    where existing.task_id = new.task_id;

    if new.version_number
         <> expected_version
    then
      raise sqlstate 'PT409'
        using message =
          'Invalid completion submission version.';
    end if;

    new.submitted_at := null;
    new.decided_at := null;
    new.revision := 1;
    new.created_at := clock_timestamp();
    new.updated_at := new.created_at;

    return new;
  end if;

  /*
   * Submission identity fields are immutable after creation.
   */
  if old.task_completion_submission_id
       <> new.task_completion_submission_id
     or old.business_id
       <> new.business_id
     or old.task_id
       <> new.task_id
     or old.employee_user_id
       <> new.employee_user_id
     or old.manager_user_id
       <> new.manager_user_id
     or old.version_number
       <> new.version_number
  then
    raise sqlstate 'PT409'
      using message =
        'Submission identity fields cannot be changed.';
  end if;

  if old.status = new.status then
    if old.status <> 'draft' then
      raise sqlstate 'PT409'
        using message =
          'A submitted completion record is immutable.';
    end if;

    new.submitted_at := null;
    new.decided_at := null;

  elsif old.status = 'draft'
        and new.status = 'submitted'
  then
    if new.completion_note is null
       or length(
         btrim(new.completion_note)
       ) = 0
    then
      raise sqlstate 'PT400'
        using message =
          'Describe the work completed before submitting.';
    end if;

    select count(*)
    into ready_evidence_count
    from public.task_completion_evidence evidence
    where evidence.task_completion_submission_id =
        old.task_completion_submission_id
      and evidence.business_id =
        old.business_id
      and evidence.upload_state = 'ready';

    if ready_evidence_count < 1 then
      raise sqlstate 'PT400'
        using message =
          'Add at least one completed evidence file before submitting.';
    end if;

    new.submitted_at := clock_timestamp();
    new.decided_at := null;

  elsif old.status = 'submitted'
        and new.status in (
          'returned',
          'approved'
        )
  then
    new.submitted_at := old.submitted_at;
    new.decided_at := clock_timestamp();

  else
    raise sqlstate 'PT409'
      using message =
        'Invalid completion submission status change.';
  end if;

  new.revision := old.revision + 1;
  new.created_at := old.created_at;
  new.updated_at := clock_timestamp();

  return new;
end;
$function$;

revoke all
on function
  vision_private.guard_task_completion_submission()
from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;