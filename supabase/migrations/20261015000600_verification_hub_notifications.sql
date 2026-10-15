begin;

-- ============================================================================
-- VERIFICATION HUB — PHASE 5D OWNER-ONLY NOTIFICATIONS
-- ============================================================================
-- In-app reminders for simulated Verification Hub records.
-- These never represent real authority approval or legal certification.
-- ============================================================================

do $$
begin
  if to_regclass(
    'public.verification_submission'
  ) is null
  or to_regclass(
    'public.verification_review'
  ) is null
  or to_regclass(
    'public.verification_corrective_action'
  ) is null then
    raise exception
      'Apply Verification Hub Phase 1–4 migrations first.';
  end if;

  if to_regclass('public.notification') is null then
    raise exception
      'Apply the notifications foundation migration first.';
  end if;

  if to_regprocedure(
    'vision_private.has_permission(integer,text)'
  ) is null then
    raise exception
      'The shared permission helper is missing.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Extend the notification record contract.
-- ---------------------------------------------------------------------------

alter table public.notification
  drop constraint if exists notification_category_check;

alter table public.notification
  add constraint notification_category_check
  check (
    category in (
      'compliance',
      'actions',
      'projects',
      'finance',
      'crm',
      'administration',
      'verification',
      'system'
    )
  );

alter table public.notification
  drop constraint if exists notification_entity_name_check;

alter table public.notification
  add constraint notification_entity_name_check
  check (
    entity_name in (
      'compliance_requirement',
      'corrective_action',
      'project',
      'task',
      'financial_transaction',
      'customer',
      'system_user',
      'verification_submission',
      'verification_corrective_action'
    )
  );

-- ---------------------------------------------------------------------------
-- Preserve existing notification access rules and add owner-only
-- Verification Hub visibility.
-- ---------------------------------------------------------------------------

create or replace function vision_private.notification_visible(
  b integer,
  u integer,
  entity text,
  id integer
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when entity = 'compliance_requirement' then
      vision_private.has_permission(
        u,
        'compliance.frameworks.read'
      )
      and exists (
        select 1
        from public.compliance_requirement as requirement
        join public.compliance_framework as framework
          using (framework_id)
        where requirement.requirement_id = id
          and framework.business_id = b
      )

    when entity = 'corrective_action' then
      vision_private.has_permission(
        u,
        'corrective_actions.read'
      )
      and exists (
        select 1
        from public.corrective_action as action
        join public.compliance_check as check_record
          using (check_id)
        join public.compliance_requirement as requirement
          using (requirement_id)
        join public.compliance_framework as framework
          using (framework_id)
        where action.action_id = id
          and framework.business_id = b
          and (
            action.assigned_user_id = u
            or vision_private.has_permission(
              u,
              'corrective_actions.manage'
            )
          )
      )

    when entity = 'task' then
      vision_private.has_permission(
        u,
        'projects.read'
      )
      and exists (
        select 1
        from public.task as task_record
        where task_record.task_id = id
          and task_record.business_id = b
          and (
            task_record.assigned_user_id = u
            or vision_private.has_permission(
              u,
              'projects.manage'
            )
          )
      )

    when entity = 'project' then
      vision_private.has_permission(
        u,
        'projects.read'
      )
      and exists (
        select 1
        from public.project as project_record
        where project_record.project_id = id
          and project_record.business_id = b
          and (
            vision_private.has_permission(
              u,
              'projects.manage'
            )
            or exists (
              select 1
              from public.task as task_record
              where task_record.project_id =
                project_record.project_id
                and task_record.business_id =
                  project_record.business_id
                and task_record.assigned_user_id = u
            )
          )
      )

    when entity = 'financial_transaction' then
      vision_private.has_permission(
        u,
        'finance.read'
      )
      and exists (
        select 1
        from public.financial_transaction as transaction_record
        where transaction_record.transaction_id = id
          and transaction_record.business_id = b
      )

    when entity = 'customer' then
      vision_private.has_permission(
        u,
        'crm.read'
      )
      and exists (
        select 1
        from public.customer as customer_record
        where customer_record.customer_id = id
          and customer_record.business_id = b
      )

    when entity = 'system_user' then
      (
        u = id
        or vision_private.has_permission(
          u,
          'users.read'
        )
      )
      and exists (
        select 1
        from public.system_user as system_user_record
        where system_user_record.user_id = id
          and system_user_record.business_id = b
      )

    when entity = 'verification_submission' then
      vision_private.has_permission(
        u,
        'verification_hub.read'
      )
      and exists (
        select 1
        from public.verification_submission as submission
        where submission.verification_submission_id = id
          and submission.business_id = b
      )

    when entity = 'verification_corrective_action' then
      vision_private.has_permission(
        u,
        'verification_hub.read'
      )
      and exists (
        select 1
        from public.verification_corrective_action as action
        where action.verification_corrective_action_id = id
          and action.business_id = b
      )

    else false
  end
$$;

revoke all on function
  vision_private.notification_visible(
    integer,
    integer,
    text,
    integer
  )
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Create due, overdue, and upcoming reminders for returned-for-action
-- Verification Hub submissions. Only a Business Owner can receive them.
-- ---------------------------------------------------------------------------

create or replace function
vision_private.generate_verification_hub_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (
    statement_timestamp()
    at time zone 'Africa/Johannesburg'
  )::date;

  inserted integer := 0;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(
      'vision-verification-hub-reminder-job',
      0
    )
  );

  with targets as (
    select
      submission.business_id,
      submission.verification_submission_id,
      submission.current_version,
      submission.submission_reference,
      scheme.scheme_name,

      action.verification_corrective_action_id,

      coalesce(
        action.due_date,
        review.resubmission_due_date
      ) as due_date,

      case
        when action.status = 'in_progress' then
          'The linked corrective action is in progress. Complete it before resubmitting.'
        else
          'Reviewer feedback requires action before this package can be resubmitted.'
      end as notification_message

    from public.verification_submission as submission

    join public.verification_scheme as scheme
      on scheme.verification_scheme_id =
        submission.verification_scheme_id
     and scheme.business_id = submission.business_id

    join public.verification_review as review
      on review.verification_submission_id =
        submission.verification_submission_id
     and review.submission_version =
        submission.current_version
     and review.review_status = 'returned_for_action'

    left join public.verification_corrective_action as action
      on action.verification_submission_id =
        submission.verification_submission_id
     and action.submission_version =
        submission.current_version

    join public.business as business
      on business.business_id = submission.business_id
     and business.is_active

    where submission.status = 'returned_for_action'
      and coalesce(action.status, 'open') <> 'completed'
      and coalesce(
        action.due_date,
        review.resubmission_due_date
      ) is not null
      and coalesce(
        action.due_date,
        review.resubmission_due_date
      ) <= today + 14
  ),

    recipients as (
    select
      target.*,
      user_record.user_id,

      case
        when target.due_date < today
          then 'overdue'
        when target.due_date = today
          then 'due'
        else 'upcoming'
      end as reminder_stage

    from targets as target

    join public.system_user as user_record
      on user_record.business_id = target.business_id
     and user_record.is_active

    where vision_private.has_permission(
      user_record.user_id,
      'notifications.read'
    )
    and vision_private.has_permission(
      user_record.user_id,
      'verification_hub.manage'
    )
  )

  insert into public.notification (
    business_id,
    user_id,
    notification_type,
    category,
    severity,
    title,
    message,
    scheduled_at,
    entity_name,
    entity_id,
    action_path,
    due_date,
    reminder_stage,
    dedupe_key
  )
  select
    business_id,
    user_id,
    'verification_returned_for_action',
    'verification',

    case
      when reminder_stage = 'overdue'
        then 'critical'
      when reminder_stage = 'due'
        then 'attention'
      else 'info'
    end,

    left(
      initcap(reminder_stage)
      || ': Verification action required',
      200
    ),

    left(
      scheme_name
      || ' — '
      || submission_reference
      || '. '
      || notification_message
      || ' Due '
      || due_date::text
      || '. This is a simulated Verification Hub record.',
      2000
    ),

    clock_timestamp(),
    'verification_submission',
    verification_submission_id,
    '/verification-hub',
    due_date,
    reminder_stage,

    'verification-submission:'
      || verification_submission_id::text
      || ':version:'
      || current_version::text
      || ':returned-for-action:'
      || due_date::text
      || ':'
      || reminder_stage

  from recipients

  on conflict (user_id, dedupe_key)
  do nothing;

  get diagnostics inserted = row_count;

  return inserted;
end
$$;

revoke all on function
  vision_private.generate_verification_hub_reminders()
from public, anon, authenticated;

-- Create an immediate notification whenever a reviewer returns a package.
-- The existing corrective-action trigger runs first alphabetically, so the
-- linked action exists before this reminder is generated.
create or replace function
vision_private.notify_verification_returned_for_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review_status = 'returned_for_action'
     and old.review_status is distinct from 'returned_for_action' then
    perform
      vision_private.generate_verification_hub_reminders();
  end if;

  return new;
end
$$;

revoke all on function
  vision_private.notify_verification_returned_for_action()
from public, anon, authenticated;

drop trigger if exists
  verification_review_notification
on public.verification_review;

create trigger verification_review_notification
after update of review_status
on public.verification_review
for each row
execute function
  vision_private.notify_verification_returned_for_action();

-- Run hourly for upcoming, due, and overdue reminders.
-- This is a separate job, so it does not alter existing compliance,
-- project, task, or finance notification generation.
do $$
declare
  job_id bigint;
begin
  select jobid
  into job_id
  from cron.job
  where jobname =
    'vision-verification-hub-reminders'
  limit 1;

  if job_id is not null then
    perform cron.unschedule(job_id);
  end if;

  perform cron.schedule(
    'vision-verification-hub-reminders',
    '0 * * * *',
    $cron$
      select
        vision_private.generate_verification_hub_reminders();
    $cron$
  );
end
$$;

notify pgrst, 'reload schema';

commit;