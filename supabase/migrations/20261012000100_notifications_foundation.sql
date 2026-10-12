begin;

alter table public.notification
  add column if not exists category text,
  add column if not exists severity text,
  add column if not exists action_path text,
  add column if not exists dedupe_key text,
  add column if not exists read_at timestamptz;

alter table public.notification
  alter column due_date drop not null,
  alter column reminder_stage drop not null;

alter table public.notification
  drop constraint if exists notification_entity_name_check;

alter table public.notification
  drop constraint if exists notification_reminder_stage_check;

update public.notification
set
  category = case
    when entity_name = 'corrective_action'
      then 'actions'
    else 'compliance'
  end,

  severity = case
    when reminder_stage = 'overdue'
      then 'critical'
    when reminder_stage = 'due'
      then 'attention'
    else 'info'
  end,

  action_path = case
    when entity_name = 'corrective_action'
      then '/actions/' || entity_id::text
    else '/compliance'
  end,

  dedupe_key =
    entity_name
    || ':'
    || entity_id::text
    || ':deadline:'
    || coalesce(due_date::text, 'none')
    || ':'
    || coalesce(reminder_stage, 'event'),

  read_at = case
    when is_read then coalesce(read_at, sent_at)
    else null
  end
where
  category is null
  or severity is null
  or action_path is null
  or dedupe_key is null
  or (is_read and read_at is null);

alter table public.notification
  alter column category set not null,
  alter column category set default 'system',
  alter column severity set not null,
  alter column severity set default 'info',
  alter column dedupe_key set not null;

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
      'system'
    )
  );

alter table public.notification
  add constraint notification_severity_check
  check (
    severity in (
      'info',
      'attention',
      'critical'
    )
  );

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
      'system_user'
    )
  );

alter table public.notification
  add constraint notification_reminder_stage_check
  check (
    reminder_stage is null
    or reminder_stage in (
      'upcoming',
      'due',
      'overdue'
    )
  );

alter table public.notification
  add constraint notification_action_path_check
  check (
    action_path is null
    or (
      length(action_path) between 1 and 500
      and action_path like '/%'
      and action_path not like '//%'
    )
  );

create unique index if not exists notification_user_dedupe
  on public.notification(user_id, dedupe_key);

create index if not exists notification_user_unread
  on public.notification(
    business_id,
    user_id,
    is_read,
    notification_id desc
  );

create index if not exists notification_user_category
  on public.notification(
    business_id,
    user_id,
    category,
    notification_id desc
  );

create function vision_private.sync_notification_read_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_read then
    new.read_at := coalesce(
      new.read_at,
      clock_timestamp()
    );
  else
    new.read_at := null;
  end if;

  return new;
end
$$;

create trigger notification_read_state
before insert or update of is_read
on public.notification
for each row
execute function vision_private.sync_notification_read_state();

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
        from public.compliance_requirement r
        join public.compliance_framework f
          using (framework_id)
        where r.requirement_id = id
          and f.business_id = b
      )

    when entity = 'corrective_action' then
      vision_private.has_permission(
        u,
        'corrective_actions.read'
      )
      and exists (
        select 1
        from public.corrective_action a
        join public.compliance_check cc
          using (check_id)
        join public.compliance_requirement r
          using (requirement_id)
        join public.compliance_framework f
          using (framework_id)
        where a.action_id = id
          and f.business_id = b
          and (
            a.assigned_user_id = u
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
        from public.task t
        where t.task_id = id
          and t.business_id = b
          and (
            t.assigned_user_id = u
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
        from public.project p
        where p.project_id = id
          and p.business_id = b
          and (
            vision_private.has_permission(
              u,
              'projects.manage'
            )
            or exists (
              select 1
              from public.task t
              where t.project_id = p.project_id
                and t.business_id = p.business_id
                and t.assigned_user_id = u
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
        from public.financial_transaction t
        where t.transaction_id = id
          and t.business_id = b
      )

    when entity = 'customer' then
      vision_private.has_permission(
        u,
        'crm.read'
      )
      and exists (
        select 1
        from public.customer c
        where c.customer_id = id
          and c.business_id = b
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
        from public.system_user su
        where su.user_id = id
          and su.business_id = b
      )

    else false
  end
$$;

create function vision_private.notification_json(
  n public.notification
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'notification_id',
    n.notification_id,

    'notification_type',
    n.notification_type,

    'category',
    n.category,

    'severity',
    n.severity,

    'title',
    n.title,

    'message',
    n.message,

    'is_read',
    n.is_read,

    'read_at',
    n.read_at,

    'sent_at',
    n.sent_at,

    'entity_name',
    n.entity_name,

    'entity_id',
    n.entity_id,

    'action_path',
    n.action_path,

    'due_date',
    n.due_date,

    'reminder_stage',
    n.reminder_stage
  )
$$;

create function public.list_notifications(
  p_status text default 'all',
  p_category text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c jsonb;
  b integer;
  u integer;
  result jsonb;
begin
  c := vision_private.context(
    'notifications.read'
  );

  b := (c ->> 'business_id')::integer;
  u := (c ->> 'user_id')::integer;

  if p_status not in ('all', 'unread') then
    raise sqlstate 'PT400'
      using message =
        'Notification status must be all or unread.';
  end if;

  if p_category is not null
     and p_category not in (
       'compliance',
       'actions',
       'projects',
       'finance',
       'crm',
       'administration',
       'system'
     ) then
    raise sqlstate 'PT400'
      using message = 'Invalid notification category.';
  end if;

  if p_limit < 1 or p_limit > 50 then
    raise sqlstate 'PT400'
      using message =
        'Notification limit must be between 1 and 50.';
  end if;

  if p_offset < 0 or p_offset > 1000000 then
    raise sqlstate 'PT400'
      using message = 'Invalid notification offset.';
  end if;

  with filtered as (
    select n.*
    from public.notification n
    where n.business_id = b
      and n.user_id = u
      and (
        p_status = 'all'
        or not n.is_read
      )
      and (
        p_category is null
        or n.category = p_category
      )
      and vision_private.notification_visible(
        b,
        u,
        n.entity_name,
        n.entity_id
      )
  ),
  notification_page as (
    select n.*
    from filtered n
    order by n.notification_id desc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'notifications',
    coalesce(
      (
        select jsonb_agg(
          vision_private.notification_json(n)
          order by n.notification_id desc
        )
        from notification_page n
      ),
      '[]'::jsonb
    ),

    'pagination',
    jsonb_build_object(
      'limit',
      p_limit,

      'offset',
      p_offset,

      'total',
      (
        select count(*)
        from filtered
      )
    ),

    'unread_count',
    (
      select count(*)
      from public.notification n
      where n.business_id = b
        and n.user_id = u
        and not n.is_read
        and vision_private.notification_visible(
          b,
          u,
          n.entity_name,
          n.entity_id
        )
    )
  )
  into result;

  return result;
end
$$;

create function public.notification_unread_count()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c jsonb;
  b integer;
  u integer;
begin
  c := vision_private.context(
    'notifications.read'
  );

  b := (c ->> 'business_id')::integer;
  u := (c ->> 'user_id')::integer;

  return jsonb_build_object(
    'unread_count',
    (
      select count(*)
      from public.notification n
      where n.business_id = b
        and n.user_id = u
        and not n.is_read
        and vision_private.notification_visible(
          b,
          u,
          n.entity_name,
          n.entity_id
        )
    )
  );
end
$$;

create function public.set_notification_read(
  p_notification_id integer,
  p_is_read boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c jsonb;
  b integer;
  u integer;
  updated public.notification%rowtype;
begin
  c := vision_private.context(
    'notifications.read'
  );

  b := (c ->> 'business_id')::integer;
  u := (c ->> 'user_id')::integer;

  update public.notification n
  set is_read = p_is_read
  where n.notification_id = p_notification_id
    and n.business_id = b
    and n.user_id = u
    and vision_private.notification_visible(
      b,
      u,
      n.entity_name,
      n.entity_id
    )
  returning n.*
  into updated;

  if updated.notification_id is null then
    raise sqlstate 'PT404'
      using message = 'Notification not found.';
  end if;

  return jsonb_build_object(
    'notification',
    vision_private.notification_json(updated)
  );
end
$$;

create function public.mark_all_notifications_read()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c jsonb;
  b integer;
  u integer;
  changed integer;
begin
  c := vision_private.context(
    'notifications.read'
  );

  b := (c ->> 'business_id')::integer;
  u := (c ->> 'user_id')::integer;

  update public.notification n
  set is_read = true
  where n.business_id = b
    and n.user_id = u
    and not n.is_read
    and vision_private.notification_visible(
      b,
      u,
      n.entity_name,
      n.entity_id
    );

  get diagnostics changed = row_count;

  return jsonb_build_object(
    'updated',
    changed
  );
end
$$;

create or replace function
vision_private.generate_compliance_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date :=
    (
      now()
      at time zone 'Africa/Johannesburg'
    )::date;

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
      'compliance_requirement'::text
        as entity_name,
      r.requirement_id as entity_id,
      r.next_due_date as due_date,
      r.requirement_title as record_title,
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
      and ar.trigger_type =
        'compliance_deadlines'
      and r.next_due_date is not null
      and r.next_due_date <=
        today + ar.reminder_days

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
      and ar.trigger_type =
        'compliance_deadlines'
      and a.status <> 'completed'
      and a.due_date <=
        today + ar.reminder_days
  ),
  recipients as (
    select
      t.*,
      su.user_id,

      case
        when t.due_date < today
          then 'overdue'
        when t.due_date = today
          then 'due'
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
        t.entity_name =
          'compliance_requirement'
        and vision_private.has_permission(
          su.user_id,
          'compliance.frameworks.read'
        )
      )
      or
      (
        t.entity_name =
          'corrective_action'
        and vision_private.has_permission(
          su.user_id,
          'corrective_actions.read'
        )
        and (
          t.assignee = su.user_id
          or vision_private.has_permission(
            su.user_id,
            'corrective_actions.manage'
          )
        )
      )
    )
  )
  insert into public.notification (
    business_id,
    user_id,
    automation_rule_id,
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
    automation_rule_id,

    case
      when entity_name =
        'compliance_requirement'
        then 'compliance_deadline'
      else 'corrective_action_deadline'
    end,

    case
      when entity_name =
        'compliance_requirement'
        then 'compliance'
      else 'actions'
    end,

    case
      when stage = 'overdue'
        then 'critical'
      when stage = 'due'
        then 'attention'
      else 'info'
    end,

    left(
      initcap(stage)
      || ': '
      || record_title,
      200
    ),

    record_title
      || ' has a due date of '
      || due_date::text
      || '.',

    clock_timestamp(),

    entity_name,
    entity_id,

    case
      when entity_name =
        'corrective_action'
        then '/actions/' || entity_id::text
      else '/compliance'
    end,

    due_date,
    stage,

    entity_name
      || ':'
      || entity_id::text
      || ':deadline:'
      || due_date::text
      || ':'
      || stage

  from recipients

  on conflict (user_id, dedupe_key)
  do nothing;

  get diagnostics inserted = row_count;

  return inserted;
end
$$;

create function vision_private.notify_task_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assigned_user_id is null
     or new.status in ('done', 'cancelled') then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.assigned_user_id
       is not distinct from old.assigned_user_id then
    return new;
  end if;

  if not exists (
    select 1
    from public.system_user su
    where su.user_id = new.assigned_user_id
      and su.business_id = new.business_id
      and su.is_active
      and vision_private.has_permission(
        su.user_id,
        'notifications.read'
      )
      and vision_private.has_permission(
        su.user_id,
        'projects.read'
      )
  ) then
    return new;
  end if;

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
  values (
    new.business_id,
    new.assigned_user_id,
    'task_assigned',
    'projects',
    'info',
    left('Task assigned: ' || new.task_title, 200),
    'You have been assigned to '
      || new.task_title
      || '.',
    clock_timestamp(),
    'task',
    new.task_id,
    '/projects',
    new.due_date,
    null,
    'task:'
      || new.task_id::text
      || ':assigned:'
      || new.assigned_user_id::text
      || ':revision:'
      || new.revision::text
  )
  on conflict (user_id, dedupe_key)
  do nothing;

  return new;
end
$$;

create trigger task_assignment_notification
after insert or update of assigned_user_id
on public.task
for each row
execute function vision_private.notify_task_assignment();

create function
vision_private.notify_corrective_action_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  b integer;
begin
  if new.assigned_user_id is null
     or new.status = 'completed' then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.assigned_user_id
       is not distinct from old.assigned_user_id then
    return new;
  end if;

  select f.business_id
  into b
  from public.compliance_check cc
  join public.compliance_requirement r
    using (requirement_id)
  join public.compliance_framework f
    using (framework_id)
  where cc.check_id = new.check_id;

  if b is null then
    return new;
  end if;

  if not exists (
    select 1
    from public.system_user su
    where su.user_id = new.assigned_user_id
      and su.business_id = b
      and su.is_active
      and vision_private.has_permission(
        su.user_id,
        'notifications.read'
      )
      and vision_private.has_permission(
        su.user_id,
        'corrective_actions.read'
      )
  ) then
    return new;
  end if;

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
  values (
    b,
    new.assigned_user_id,
    'corrective_action_assigned',
    'actions',
    'info',
    left(
      'Corrective action assigned: '
      || new.action_title,
      200
    ),
    'You have been assigned to '
      || new.action_title
      || '.',
    clock_timestamp(),
    'corrective_action',
    new.action_id,
    '/actions/' || new.action_id::text,
    new.due_date,
    null,
    'corrective-action:'
      || new.action_id::text
      || ':assigned:'
      || new.assigned_user_id::text
      || ':revision:'
      || new.revision::text
  )
  on conflict (user_id, dedupe_key)
  do nothing;

  return new;
end
$$;

create trigger corrective_action_assignment_notification
after insert or update of assigned_user_id
on public.corrective_action
for each row
execute function
  vision_private.notify_corrective_action_assignment();

create function
vision_private.generate_business_notifications()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date :=
    (
      now()
      at time zone 'Africa/Johannesburg'
    )::date;

  compliance_count integer := 0;
  task_count integer := 0;
  project_count integer := 0;
  finance_count integer := 0;
begin
  compliance_count :=
    vision_private.generate_compliance_reminders();

  with task_targets as (
    select
      t.business_id,
      t.task_id,
      t.assigned_user_id,
      t.task_title,
      t.priority,
      t.due_date,

      case
        when t.due_date < today
          then 'overdue'
        when t.due_date = today
          then 'due'
        else 'upcoming'
      end as stage

    from public.task t

    join public.project p
      on p.project_id = t.project_id
     and p.business_id = t.business_id

    where t.status not in ('done', 'cancelled')
      and p.status not in ('completed', 'archived')
      and t.due_date is not null
      and t.due_date <= today + 7
  ),
  task_recipients as (
    select distinct
      t.*,
      su.user_id

    from task_targets t

    join public.system_user su
      on su.business_id = t.business_id
     and su.is_active

    where vision_private.has_permission(
      su.user_id,
      'notifications.read'
    )
    and vision_private.has_permission(
      su.user_id,
      'projects.read'
    )
    and (
      su.user_id = t.assigned_user_id
      or (
        t.stage = 'overdue'
        and t.priority in ('high', 'urgent')
        and vision_private.has_permission(
          su.user_id,
          'projects.manage'
        )
      )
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
    'task_deadline',
    'projects',

    case
      when stage = 'overdue'
        then 'critical'
      when stage = 'due'
        then 'attention'
      else 'info'
    end,

    left(
      initcap(stage)
      || ': '
      || task_title,
      200
    ),

    task_title
      || ' has a due date of '
      || due_date::text
      || '.',

    clock_timestamp(),
    'task',
    task_id,
    '/projects',
    due_date,
    stage,

    'task:'
      || task_id::text
      || ':deadline:'
      || due_date::text
      || ':'
      || stage

  from task_recipients

  on conflict (user_id, dedupe_key)
  do nothing;

  get diagnostics task_count = row_count;

  with project_targets as (
    select
      p.business_id,
      p.project_id,
      p.project_name,
      p.end_date,

      case
        when p.end_date < today
          then 'overdue'
        when p.end_date = today
          then 'due'
        else 'upcoming'
      end as stage

    from public.project p

    where p.status not in ('completed', 'archived')
      and p.end_date is not null
      and p.end_date <= today + 7
  ),
  project_recipients as (
    select
      p.*,
      su.user_id

    from project_targets p

    join public.system_user su
      on su.business_id = p.business_id
     and su.is_active

    where vision_private.has_permission(
      su.user_id,
      'notifications.read'
    )
    and vision_private.has_permission(
      su.user_id,
      'projects.manage'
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
    'project_deadline',
    'projects',

    case
      when stage = 'overdue'
        then 'critical'
      when stage = 'due'
        then 'attention'
      else 'info'
    end,

    left(
      initcap(stage)
      || ': '
      || project_name,
      200
    ),

    project_name
      || ' has an end date of '
      || end_date::text
      || '.',

    clock_timestamp(),
    'project',
    project_id,
    '/projects',
    end_date,
    stage,

    'project:'
      || project_id::text
      || ':deadline:'
      || end_date::text
      || ':'
      || stage

  from project_recipients

  on conflict (user_id, dedupe_key)
  do nothing;

  get diagnostics project_count = row_count;

  with invoice_targets as (
    select
      f.business_id,
      f.transaction_id,
      f.reference_number,
      f.customer_name,
      f.due_date,

      case
        when f.due_date < today
          then 'overdue'
        when f.due_date = today
          then 'due'
        else 'upcoming'
      end as stage

    from vision_private.fin_rows f

    where f.kind = 'invoice'
      and f.status = 'issued'
      and f.due_date is not null
      and f.due_date <= today + 7
      and f.outstanding_amount::numeric > 0
  ),
  invoice_recipients as (
    select
      i.*,
      su.user_id

    from invoice_targets i

    join public.system_user su
      on su.business_id = i.business_id
     and su.is_active

    where vision_private.has_permission(
      su.user_id,
      'notifications.read'
    )
    and vision_private.has_permission(
      su.user_id,
      'finance.read'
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
    'invoice_deadline',
    'finance',

    case
      when stage = 'overdue'
        then 'critical'
      when stage = 'due'
        then 'attention'
      else 'info'
    end,

    left(
      initcap(stage)
      || ': Invoice '
      || reference_number,
      200
    ),

    'Invoice '
      || reference_number
      || case
        when customer_name is not null
          then ' for ' || customer_name
        else ''
      end
      || ' has a due date of '
      || due_date::text
      || '.',

    clock_timestamp(),
    'financial_transaction',
    transaction_id,
    '/finance',
    due_date,
    stage,

    'invoice:'
      || transaction_id::text
      || ':deadline:'
      || due_date::text
      || ':'
      || stage

  from invoice_recipients

  on conflict (user_id, dedupe_key)
  do nothing;

  get diagnostics finance_count = row_count;

  return jsonb_build_object(
    'compliance',
    compliance_count,
    'tasks',
    task_count,
    'projects',
    project_count,
    'finance',
    finance_count,
    'total',
    compliance_count
      + task_count
      + project_count
      + finance_count
  );
end
$$;

revoke all
on function vision_private.sync_notification_read_state()
from public, anon, authenticated;

revoke all
on function vision_private.notification_json(
  public.notification
)
from public, anon, authenticated;

revoke all
on function vision_private.notify_task_assignment()
from public, anon, authenticated;

revoke all
on function
  vision_private.notify_corrective_action_assignment()
from public, anon, authenticated;

revoke all
on function
  vision_private.generate_business_notifications()
from public, anon, authenticated;

revoke all
on function public.list_notifications(
  text,
  text,
  integer,
  integer
)
from public, anon;

revoke all
on function public.notification_unread_count()
from public, anon;

revoke all
on function public.set_notification_read(
  integer,
  boolean
)
from public, anon;

revoke all
on function public.mark_all_notifications_read()
from public, anon;

grant execute
on function public.list_notifications(
  text,
  text,
  integer,
  integer
)
to authenticated;

grant execute
on function public.notification_unread_count()
to authenticated;

grant execute
on function public.set_notification_read(
  integer,
  boolean
)
to authenticated;

grant execute
on function public.mark_all_notifications_read()
to authenticated;

commit;