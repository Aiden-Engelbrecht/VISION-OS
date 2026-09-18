begin;

create function vision_private.generate_compliance_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date :=
    (now() at time zone 'Africa/Johannesburg')::date;

  inserted integer;

begin
  perform pg_advisory_xact_lock(
    hashtextextended(
      'vision-compliance-reminder-job',
      0
    )
  );

  with targets as (
    select
      f.business_id,
      ar.automation_rule_id,
      'compliance_requirement'::text as entity_name,
      r.requirement_id as entity_id,
      r.next_due_date as due_date,
      r.requirement_title as title,
      null::integer as assignee

    from public.compliance_requirement r
    join public.compliance_framework f
      using (framework_id)
    join public.business b
      using (business_id)
    join public.automation_rule ar
      using (business_id)

    where b.is_active
      and f.is_active
      and ar.is_active
      and ar.trigger_type = 'compliance_deadlines'
      and r.next_due_date <= today + ar.reminder_days

    union all

    select
      f.business_id,
      ar.automation_rule_id,
      'corrective_action',
      a.action_id,
      a.due_date,
      a.action_title,
      a.assigned_user_id

    from public.corrective_action a
    join public.compliance_check cc
      using (check_id)
    join public.compliance_requirement r
      using (requirement_id)
    join public.compliance_framework f
      using (framework_id)
    join public.business b
      using (business_id)
    join public.automation_rule ar
      using (business_id)

    where b.is_active
      and f.is_active
      and ar.is_active
      and ar.trigger_type = 'compliance_deadlines'
      and a.status <> 'completed'
      and a.due_date <= today + ar.reminder_days
  ),

  recipients as (
    select
      t.*,
      su.user_id,

      case
        when t.due_date < today then 'overdue'
        when t.due_date = today then 'due'
        else 'upcoming'
      end as stage

    from targets t
    join public.system_user su
      on su.business_id = t.business_id
     and su.is_active

    where vision_private.has_permission(
      su.user_id,
      'notifications.read'
    )
    and (
      (
        t.entity_name = 'compliance_requirement'
        and vision_private.has_permission(
          su.user_id,
          'compliance.frameworks.read'
        )
      )
      or (
        t.entity_name = 'corrective_action'
        and vision_private.has_permission(
          su.user_id,
          'corrective_actions.read'
        )
        and (
          vision_private.has_permission(
            su.user_id,
            'corrective_actions.manage'
          )
          or t.assignee = su.user_id
        )
      )
    )
  )

  insert into public.notification (
    business_id,
    user_id,
    automation_rule_id,
    notification_type,
    title,
    message,
    scheduled_at,
    entity_name,
    entity_id,
    due_date,
    reminder_stage
  )

  select
    business_id,
    user_id,
    automation_rule_id,
    'compliance_deadline',

    left(
      initcap(stage) || ': ' || title,
      200
    ),

    title
      || ' has a due date of '
      || due_date::text
      || '. Open VISION-OS to review its current status.',

    clock_timestamp(),
    entity_name,
    entity_id,
    due_date,
    stage

  from recipients

  on conflict (
    user_id,
    entity_name,
    entity_id,
    due_date,
    reminder_stage
  )
  do nothing;

  get diagnostics inserted = row_count;

  return inserted;
end
$$;

revoke all
on function vision_private.generate_compliance_reminders()
from public, anon, authenticated;

commit;