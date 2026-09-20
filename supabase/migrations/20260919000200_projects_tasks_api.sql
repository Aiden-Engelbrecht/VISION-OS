begin;

create function vision_private.pm_int(
  j jsonb,
  k text,
  minimum integer,
  maximum integer,
  fallback integer default null
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  value numeric;
begin
  if not (j ? k) then
    if fallback is null then
      raise sqlstate 'PT400' using message = k || ' is required.';
    end if;
    return fallback;
  end if;

  if j->k = 'null'::jsonb
     or jsonb_typeof(j->k) not in ('number', 'string')
     or (j->>k) !~ '^[0-9]+$'
     or length(j->>k) > 12 then
    raise sqlstate 'PT400' using message = 'Invalid ' || k;
  end if;

  value := (j->>k)::numeric;

  if value < minimum or value > maximum then
    raise sqlstate 'PT400' using message = 'Invalid ' || k;
  end if;

  return value::integer;
end;
$$;

create function vision_private.pm_choice(
  j jsonb,
  k text,
  choices text[],
  fallback text default null
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  value text;
begin
  if not (j ? k) then
    return fallback;
  end if;

  value := vision_private.txt(j, k, 50, true);

  if not (value = any(choices)) then
    raise sqlstate 'PT400' using message = 'Invalid ' || k;
  end if;

  return value;
end;
$$;

create function vision_private.pm_stamp(j jsonb, k text)
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  value text;
  result timestamptz;
begin
  value := vision_private.txt(j, k, 50, true);

  if value !~
    '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$'
  then
    raise sqlstate 'PT400'
      using message = k || ' must be an ISO timestamp with a timezone.';
  end if;

  begin
    result := value::timestamptz;
  exception when others then
    raise sqlstate 'PT400' using message = 'Invalid ' || k;
  end;

  if result < timestamptz '2000-01-01 00:00:00+00'
     or result > clock_timestamp() then
    raise sqlstate 'PT400'
      using message = k || ' must be between year 2000 and now.';
  end if;

  return result;
end;
$$;

create function public.projects_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable
declare
  b integer;
  u integer;
  manager boolean;
  required_permission text;
  is_write boolean;

  id integer;
  pid integer;
  other_id integer;
  expected integer;

  lim integer;
  offst integer;
  total bigint;
  rows jsonb;
  result jsonb;

  p public.project%rowtype;
  t public.task%rowtype;
  other_task public.task%rowtype;
  d public.task_dependency%rowtype;
  e public.time_entry%rowtype;

  merged jsonb;
  q text;
  state_filter text;
  priority_filter text;
  due_filter text;
  sort_filter text;
  archived_filter text;
  user_filter integer;
  project_filter integer;

  title text;
  description_value text;
  status_value text;
  priority_value text;
  activity_value text;

  start_day date;
  end_day date;
  money numeric;
  assignee integer;
  estimate integer;
  position_value integer;

  start_stamp timestamptz;
  end_stamp timestamptz;
  today date :=
    (current_timestamp at time zone 'Africa/Johannesburg')::date;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401' using message = 'Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400' using message = 'Send a JSON object.';
  end if;

  if p_operation is null or p_operation not in (
    'project.list', 'project.get', 'project.create', 'project.update',
    'task.list', 'task.get', 'task.create', 'task.update', 'task.status',
    'dependency.list', 'dependency.add', 'dependency.remove',
    'time.list', 'time.manual', 'timer.start', 'timer.stop', 'time.void',
    'overview', 'audit.list'
  ) then
    raise sqlstate 'PT400' using message = 'Unknown operation.';
  end if;

  -- Hold active user/business rows for this transaction.
  select su.business_id, su.user_id
  into b, u
  from public.system_user su
  join public.business business
    on business.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and business.is_active
  for share of su, business;

  if u is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  required_permission := case
    when p_operation = 'audit.list' then 'audit.read'
    when p_operation = 'time.list' then 'time.read'
    else 'projects.read'
  end;

  if not vision_private.has_permission(u, required_permission) then
    raise sqlstate 'PT403' using message = 'Access denied.';
  end if;

  manager := vision_private.has_permission(u, 'projects.manage');

  is_write := p_operation in (
    'project.create', 'project.update',
    'task.create', 'task.update', 'task.status',
    'dependency.add', 'dependency.remove',
    'time.manual', 'timer.start', 'timer.stop', 'time.void'
  );

  if p_operation in (
    'project.create', 'project.update',
    'task.create', 'task.update',
    'dependency.list', 'dependency.add', 'dependency.remove'
  ) and not manager then
    raise sqlstate 'PT403' using message = 'Project management permission required.';
  end if;

  if p_operation = 'task.status'
     and not manager
     and not vision_private.has_permission(u, 'tasks.update_assigned')
  then
    raise sqlstate 'PT403' using message = 'Task update permission required.';
  end if;

  if p_operation in (
    'time.manual', 'timer.start', 'timer.stop', 'time.void'
  )
     and not vision_private.has_permission(u, 'time.write')
  then
    raise sqlstate 'PT403' using message = 'Time recording permission required.';
  end if;

  -- Serialize module writes per business:
  -- dependencies, timers and task status checks remain atomic.
  if is_write then
    perform pg_advisory_xact_lock(19092026, b);
  end if;

  lim := vision_private.pm_int(p_input, 'limit', 1, 100, 25);
  offst := vision_private.pm_int(p_input, 'offset', 0, 1000000, 0);

  ------------------------------------------------------------
  -- PROJECT READS
  ------------------------------------------------------------
  if p_operation = 'project.list' then
    perform vision_private.fields(
      p_input, array['limit', 'offset', 'q', 'status']
    );

    q := vision_private.txt(p_input, 'q', 200);
    state_filter := vision_private.pm_choice(
      p_input, 'status',
      array['planned', 'active', 'on_hold', 'completed', 'archived']
    );

    with matching as (
      select x.*
      from public.project x
      where x.business_id = b
        and (
          (state_filter is null and x.status <> 'archived')
          or x.status = state_filter
        )
        and (
          q is null
          or strpos(lower(x.project_name), lower(q)) > 0
        )
        and (
          manager
          or exists (
            select 1 from public.task own
            where own.project_id = x.project_id
              and own.assigned_user_id = u
          )
        )
    ),
    page as (
      select * from matching
      order by project_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            case when manager then to_jsonb(page)
            else to_jsonb(page) - 'budget' end
            order by project_id desc
          )
          from page
        ),
        '[]'::jsonb
      )
    into total, rows;

    return jsonb_build_object(
      'projects', rows,
      'pagination', jsonb_build_object(
        'limit', lim, 'offset', offst, 'total', total
      )
    );
  end if;

  if p_operation = 'project.get' then
    perform vision_private.fields(p_input, array['id']);
    id := vision_private.pm_int(p_input, 'id', 1, 2147483647);

    select * into p from public.project
    where project_id = id and business_id = b;

    if not found or (
      not manager and not exists (
        select 1 from public.task
        where project_id = id and assigned_user_id = u
      )
    ) then
      raise sqlstate 'PT404' using message = 'Project not found.';
    end if;

    select jsonb_build_object(
      'total', count(*),
      'done', count(*) filter(where status = 'done'),
      'cancelled', count(*) filter(where status = 'cancelled'),
      'open', count(*) filter(where status not in ('done', 'cancelled')),
      'blocked', count(*) filter(
        where blocked and status not in ('done', 'cancelled')
      ),
      'overdue', count(*) filter(where overdue)
    )
    into result
    from vision_private.pm_task_rows
    where project_id = id
      and (manager or assigned_user_id = u);

    return jsonb_build_object(
      'project',
      case when manager then to_jsonb(p) else to_jsonb(p) - 'budget' end,
      'summary', result,
      'summary_scope', case when manager then 'project' else 'assigned_tasks' end
    );
  end if;

  ------------------------------------------------------------
  -- PROJECT WRITES
  ------------------------------------------------------------
  if p_operation in ('project.create', 'project.update') then
    if p_operation = 'project.create' then
      perform vision_private.fields(p_input, array[
        'project_name', 'description', 'start_date', 'end_date', 'budget'
      ]);
      merged := p_input;
      status_value := 'planned';
    else
      perform vision_private.fields(p_input, array[
        'id', 'expected_revision', 'project_name', 'description',
        'start_date', 'end_date', 'budget', 'status'
      ]);

      id := vision_private.pm_int(p_input, 'id', 1, 2147483647);
      expected := vision_private.pm_int(
        p_input, 'expected_revision', 1, 2147483647
      );

      select * into p from public.project
      where project_id = id and business_id = b
      for update;

      if not found then
        raise sqlstate 'PT404' using message = 'Project not found.';
      end if;

      if p.revision <> expected then
        raise sqlstate 'PT409'
          using message = 'Project changed. Refresh before saving.';
      end if;

      merged := to_jsonb(p) || p_input;
      status_value := vision_private.pm_choice(
        merged, 'status',
        array['planned', 'active', 'on_hold', 'completed', 'archived']
      );
    end if;

    title := vision_private.txt(merged, 'project_name', 200, true);
    description_value := vision_private.txt(merged, 'description', 10000);
    start_day := vision_private.day(merged, 'start_date');
    end_day := vision_private.day(merged, 'end_date');

    if start_day is not null and end_day is not null
       and end_day < start_day then
      raise sqlstate 'PT400'
        using message = 'Project end date must not precede its start date.';
    end if;

    money := null;

    if merged ? 'budget' and merged->'budget' <> 'null'::jsonb then
      if jsonb_typeof(merged->'budget') not in ('number', 'string')
         or length(merged->>'budget') > 16
         or (merged->>'budget') !~ '^[0-9]+([.][0-9]{1,2})?$'
      then
        raise sqlstate 'PT400'
          using message = 'Budget must be a non-negative amount with up to two decimals.';
      end if;

      money := (merged->>'budget')::numeric;

      if money > 999999999999.99 then
        raise sqlstate 'PT400' using message = 'Budget is too large.';
      end if;
    end if;

    if p_operation = 'project.create' then
      insert into public.project(
        business_id, project_name, description,
        start_date, end_date, budget, status
      )
      values (
        b, title, description_value,
        start_day, end_day, money, 'planned'
      )
      returning * into p;
    else
      if status_value in ('completed', 'archived') and exists (
        select 1
        from public.time_entry te
        join public.task task_row on task_row.task_id = te.task_id
        where task_row.project_id = id
          and te.end_time is null
          and te.voided_at is null
      ) then
        raise sqlstate 'PT409'
          using message = 'Stop running project timers first.';
      end if;

      if status_value = 'completed' and exists (
        select 1 from public.task
        where project_id = id
          and status not in ('done', 'cancelled')
      ) then
        raise sqlstate 'PT409'
          using message = 'Finish or cancel the remaining tasks first.';
      end if;

      update public.project
      set project_name = title,
          description = description_value,
          start_date = start_day,
          end_date = end_day,
          budget = money,
          status = status_value
      where project_id = id
      returning * into p;
    end if;

    return jsonb_build_object('project', to_jsonb(p));
  end if;

  ------------------------------------------------------------
  -- TASK READS
  ------------------------------------------------------------
  if p_operation = 'task.list' then
    perform vision_private.fields(p_input, array[
      'limit', 'offset', 'project_id', 'assigned_user_id', 'q',
      'status', 'priority', 'due', 'sort', 'include_archived'
    ]);

    project_filter := case when p_input ? 'project_id'
      then vision_private.pm_int(p_input, 'project_id', 1, 2147483647)
      else null end;

    user_filter := case when p_input ? 'assigned_user_id'
      then vision_private.pm_int(p_input, 'assigned_user_id', 1, 2147483647)
      else null end;

    q := vision_private.txt(p_input, 'q', 200);

    state_filter := vision_private.pm_choice(
      p_input, 'status',
      array['todo', 'in_progress', 'in_review', 'done', 'cancelled']
    );

    priority_filter := vision_private.pm_choice(
      p_input, 'priority', array['low', 'medium', 'high', 'urgent']
    );

    due_filter := vision_private.pm_choice(
      p_input, 'due', array['overdue', 'today', 'upcoming', 'undated']
    );

    sort_filter := vision_private.pm_choice(
      p_input, 'sort', array['board', 'due', 'newest'], 'board'
    );

    archived_filter := vision_private.pm_choice(
      p_input, 'include_archived', array['true', 'false'], 'false'
    );

    with matching as (
      select x.*
      from vision_private.pm_task_rows x
      where x.business_id = b
        and (manager or x.assigned_user_id = u)
        and (project_filter is null or x.project_id = project_filter)
        and (user_filter is null or x.assigned_user_id = user_filter)
        and (q is null or strpos(lower(x.task_title), lower(q)) > 0)
        and (state_filter is null or x.status = state_filter)
        and (priority_filter is null or x.priority = priority_filter)
        and (archived_filter = 'true' or x.project_status <> 'archived')
        and (
          due_filter is null
          or (due_filter = 'undated' and x.due_date is null)
          or (
            x.status not in ('done', 'cancelled')
            and (
              (due_filter = 'overdue' and x.due_date < today)
              or (due_filter = 'today' and x.due_date = today)
              or (
                due_filter = 'upcoming'
                and x.due_date between today and today + 7
              )
            )
          )
        )
    ),
    page as (
      select * from matching
      order by
        case when sort_filter = 'board' then sort_order end,
        case when sort_filter = 'due' then due_date end nulls last,
        case when sort_filter = 'newest' then task_id end desc,
        task_id
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by
              case when sort_filter = 'board' then sort_order end,
              case when sort_filter = 'due' then due_date end nulls last,
              case when sort_filter = 'newest' then task_id end desc,
              task_id
          )
          from page
        ),
        '[]'::jsonb
      )
    into total, rows;

    return jsonb_build_object(
      'tasks', rows,
      'pagination', jsonb_build_object(
        'limit', lim, 'offset', offst, 'total', total
      )
    );
  end if;

  if p_operation = 'task.get' then
    perform vision_private.fields(p_input, array['id']);
    id := vision_private.pm_int(p_input, 'id', 1, 2147483647);

    select to_jsonb(x) into result
    from vision_private.pm_task_rows x
    where x.task_id = id
      and x.business_id = b
      and (manager or x.assigned_user_id = u);

    if result is null then
      raise sqlstate 'PT404' using message = 'Task not found.';
    end if;

    return jsonb_build_object('task', result);
  end if;

  ------------------------------------------------------------
  -- TASK CREATE / EDIT
  ------------------------------------------------------------
  if p_operation in ('task.create', 'task.update') then
    if p_operation = 'task.create' then
      perform vision_private.fields(p_input, array[
        'project_id', 'assigned_user_id', 'task_title', 'description',
        'priority', 'start_date', 'due_date',
        'sort_order', 'estimated_minutes'
      ]);

      pid := vision_private.pm_int(p_input, 'project_id', 1, 2147483647);

      merged := jsonb_build_object(
        'priority', 'medium',
        'sort_order', 0
      ) || p_input;
    else
      perform vision_private.fields(p_input, array[
        'id', 'expected_revision', 'assigned_user_id', 'task_title',
        'description', 'priority', 'start_date', 'due_date',
        'sort_order', 'estimated_minutes'
      ]);

      id := vision_private.pm_int(p_input, 'id', 1, 2147483647);
      expected := vision_private.pm_int(
        p_input, 'expected_revision', 1, 2147483647
      );

      select * into t from public.task
      where task_id = id and business_id = b
      for update;

      if not found then
        raise sqlstate 'PT404' using message = 'Task not found.';
      end if;

      if t.revision <> expected then
        raise sqlstate 'PT409'
          using message = 'Task changed. Refresh before saving.';
      end if;

      if t.status in ('done', 'cancelled') then
        raise sqlstate 'PT409'
          using message = 'Reopen the task before editing its details.';
      end if;

      pid := t.project_id;
      merged := to_jsonb(t) || p_input;
    end if;

    select * into p from public.project
    where project_id = pid and business_id = b;

    if not found then
      raise sqlstate 'PT404' using message = 'Project not found.';
    end if;

    if p.status in ('completed', 'archived') then
      raise sqlstate 'PT409' using message = 'Reopen the project first.';
    end if;

    title := vision_private.txt(merged, 'task_title', 200, true);
    description_value := vision_private.txt(merged, 'description', 10000);

    priority_value := vision_private.pm_choice(
      merged, 'priority', array['low', 'medium', 'high', 'urgent']
    );

    start_day := vision_private.day(merged, 'start_date');
    end_day := vision_private.day(merged, 'due_date');

    if start_day is not null and end_day is not null
       and end_day < start_day then
      raise sqlstate 'PT400'
        using message = 'Task due date must not precede its start date.';
    end if;

    assignee := case
      when not (merged ? 'assigned_user_id')
        or merged->'assigned_user_id' = 'null'::jsonb
      then null
      else vision_private.pm_int(
        merged, 'assigned_user_id', 1, 2147483647
      )
    end;

    if assignee is not null and not exists (
      select 1 from public.system_user
      where user_id = assignee
        and business_id = b
        and is_active
    ) then
      raise sqlstate 'PT400'
        using message = 'Choose an active member of your business.';
    end if;

    estimate := case
      when not (merged ? 'estimated_minutes')
        or merged->'estimated_minutes' = 'null'::jsonb
      then null
      else vision_private.pm_int(
        merged, 'estimated_minutes', 1, 1000000
      )
    end;

    position_value := vision_private.pm_int(
      merged, 'sort_order', 0, 1000000, 0
    );

    if p_operation = 'task.create' then
      insert into public.task(
        business_id, project_id, assigned_user_id,
        task_title, description, priority,
        start_date, due_date, sort_order, estimated_minutes
      )
      values (
        b, pid, assignee,
        title, description_value, priority_value,
        start_day, end_day, position_value, estimate
      )
      returning * into t;
    else
      if assignee is distinct from t.assigned_user_id and exists (
        select 1 from public.time_entry
        where task_id = id and end_time is null and voided_at is null
      ) then
        raise sqlstate 'PT409'
          using message = 'Stop the task timer before reassigning it.';
      end if;

      update public.task
      set assigned_user_id = assignee,
          task_title = title,
          description = description_value,
          priority = priority_value,
          start_date = start_day,
          due_date = end_day,
          sort_order = position_value,
          estimated_minutes = estimate
      where task_id = id
      returning * into t;
    end if;

    return jsonb_build_object('task', to_jsonb(t));
  end if;

  ------------------------------------------------------------
  -- TASK STATUS / BOARD MOVE
  ------------------------------------------------------------
  if p_operation = 'task.status' then
    perform vision_private.fields(p_input, array[
      'id', 'expected_revision', 'status', 'sort_order'
    ]);

    id := vision_private.pm_int(p_input, 'id', 1, 2147483647);
    expected := vision_private.pm_int(
      p_input, 'expected_revision', 1, 2147483647
    );

    status_value := vision_private.pm_choice(
      p_input, 'status',
      array['todo', 'in_progress', 'in_review', 'done', 'cancelled']
    );

    if status_value is null then
      raise sqlstate 'PT400' using message = 'status is required.';
    end if;

    select * into t from public.task
    where task_id = id and business_id = b
      and (manager or assigned_user_id = u)
    for update;

    if not found then
      raise sqlstate 'PT404' using message = 'Task not found.';
    end if;

    if t.revision <> expected then
      raise sqlstate 'PT409'
        using message = 'Task changed. Refresh before moving it.';
    end if;

    select * into p from public.project where project_id = t.project_id;

    if p.status in ('completed', 'archived') then
      raise sqlstate 'PT409' using message = 'Reopen the project first.';
    end if;

    if not manager and (
      t.status in ('done', 'cancelled')
      or status_value = 'cancelled'
    ) then
      raise sqlstate 'PT403'
        using message = 'A manager must reopen or cancel tasks.';
    end if;

    if status_value in ('in_progress', 'in_review', 'done')
       and exists (
         select 1
         from public.task_dependency dep
         join public.task prerequisite
           on prerequisite.task_id = dep.prerequisite_task_id
         where dep.dependent_task_id = id
           and prerequisite.status <> 'done'
       )
    then
      raise sqlstate 'PT409'
        using message = 'Complete the prerequisite tasks first.';
    end if;

    if t.status = 'done' and status_value <> 'done'
       and exists (
         select 1
         from public.task_dependency dep
         join public.task dependent
           on dependent.task_id = dep.dependent_task_id
         where dep.prerequisite_task_id = id
           and dependent.status in ('in_progress', 'in_review', 'done')
       )
    then
      raise sqlstate 'PT409'
        using message = 'Move dependent tasks back to To do before reopening this prerequisite.';
    end if;

    if status_value = 'cancelled' and exists (
      select 1
      from public.task_dependency dep
      join public.task dependent
        on dependent.task_id = dep.dependent_task_id
      where dep.prerequisite_task_id = id
        and dependent.status <> 'cancelled'
    ) then
      raise sqlstate 'PT409'
        using message = 'Remove dependencies or cancel dependent tasks first.';
    end if;

    if status_value in ('done', 'cancelled') and exists (
      select 1 from public.time_entry
      where task_id = id and end_time is null and voided_at is null
    ) then
      raise sqlstate 'PT409'
        using message = 'Stop running timers before closing the task.';
    end if;

    position_value := vision_private.pm_int(
      p_input, 'sort_order', 0, 1000000, t.sort_order
    );

    update public.task
    set status = status_value,
        sort_order = position_value,
        completed_at = case
          when status_value = 'done'
            then coalesce(t.completed_at, clock_timestamp())
          else null
        end
    where task_id = id
    returning * into t;

    return jsonb_build_object('task', to_jsonb(t));
  end if;

  ------------------------------------------------------------
  -- DEPENDENCIES
  ------------------------------------------------------------
  if p_operation in (
    'dependency.list', 'dependency.add', 'dependency.remove'
  ) then
    if p_operation = 'dependency.list' then
      perform vision_private.fields(
        p_input, array['task_id', 'limit', 'offset']
      );
    elsif p_operation = 'dependency.add' then
      perform vision_private.fields(p_input, array[
        'task_id', 'prerequisite_task_id', 'expected_revision'
      ]);
    else
      perform vision_private.fields(p_input, array[
        'task_id', 'dependency_id', 'expected_revision'
      ]);
    end if;

    id := vision_private.pm_int(p_input, 'task_id', 1, 2147483647);

    select * into t from public.task
    where task_id = id and business_id = b;

    if not found then
      raise sqlstate 'PT404' using message = 'Task not found.';
    end if;

    if p_operation = 'dependency.list' then
      with matching as (
        select dep.*, prerequisite.task_title, prerequisite.status
        from public.task_dependency dep
        join public.task prerequisite
          on prerequisite.task_id = dep.prerequisite_task_id
        where dep.dependent_task_id = id
          and dep.business_id = b
      ),
      page as (
        select * from matching
        order by dependency_id
        limit lim offset offst
      )
      select
        (select count(*) from matching),
        coalesce(
          (select jsonb_agg(to_jsonb(page) order by dependency_id) from page),
          '[]'::jsonb
        )
      into total, rows;

      return jsonb_build_object(
        'dependencies', rows,
        'pagination', jsonb_build_object(
          'limit', lim, 'offset', offst, 'total', total
        )
      );
    end if;

    expected := vision_private.pm_int(
      p_input, 'expected_revision', 1, 2147483647
    );

    if t.revision <> expected then
      raise sqlstate 'PT409'
        using message = 'Task changed. Refresh its dependencies.';
    end if;

    select * into p from public.project where project_id = t.project_id;

    if p.status in ('completed', 'archived') then
      raise sqlstate 'PT409' using message = 'Reopen the project first.';
    end if;

    if p_operation = 'dependency.remove' then
      other_id := vision_private.pm_int(
        p_input, 'dependency_id', 1, 2147483647
      );

      delete from public.task_dependency
      where dependency_id = other_id
        and dependent_task_id = id
        and business_id = b
      returning * into d;

      if not found then
        raise sqlstate 'PT404' using message = 'Dependency not found.';
      end if;

      update public.task set sort_order = sort_order
      where task_id = id returning * into t;

      return jsonb_build_object(
        'removed', true,
        'task', to_jsonb(t)
      );
    end if;

    other_id := vision_private.pm_int(
      p_input, 'prerequisite_task_id', 1, 2147483647
    );

    if id = other_id then
      raise sqlstate 'PT400' using message = 'A task cannot depend on itself.';
    end if;

    select * into other_task
    from public.task
    where task_id = other_id
      and business_id = b
      and project_id = t.project_id;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Prerequisite task not found in this project.';
    end if;

    if t.status = 'cancelled' or other_task.status = 'cancelled' then
      raise sqlstate 'PT409'
        using message = 'Reopen cancelled tasks before linking dependencies.';
    end if;

    if t.status in ('in_progress', 'in_review', 'done')
       and other_task.status <> 'done' then
      raise sqlstate 'PT409'
        using message = 'Move this task to To do before adding an unfinished prerequisite.';
    end if;

    if exists (
      with recursive ancestors(task_id) as (
        select other_id
        union
        select dep.prerequisite_task_id
        from public.task_dependency dep
        join ancestors a on dep.dependent_task_id = a.task_id
        where dep.business_id = b
          and dep.project_id = t.project_id
      )
      select 1 from ancestors where task_id = id
    ) then
      raise sqlstate 'PT409'
        using message = 'This dependency would create a cycle.';
    end if;

    insert into public.task_dependency(
      business_id, project_id, dependent_task_id, prerequisite_task_id
    )
    values (b, t.project_id, id, other_id)
    returning * into d;

    update public.task set sort_order = sort_order
    where task_id = id returning * into t;

    return jsonb_build_object(
      'dependency', to_jsonb(d),
      'task', to_jsonb(t)
    );
  end if;

  ------------------------------------------------------------
  -- TIME ENTRY READS
  ------------------------------------------------------------
  if p_operation = 'time.list' then
    perform vision_private.fields(p_input, array[
      'limit', 'offset', 'task_id', 'user_id', 'state'
    ]);

    id := case when p_input ? 'task_id'
      then vision_private.pm_int(p_input, 'task_id', 1, 2147483647)
      else null end;

    user_filter := case when p_input ? 'user_id'
      then vision_private.pm_int(p_input, 'user_id', 1, 2147483647)
      else null end;

    state_filter := vision_private.pm_choice(
      p_input, 'state',
      array['valid', 'running', 'finished', 'voided'], 'valid'
    );

    with matching as (
      select
        te.*,
        task_row.task_title,
        task_row.project_id,
        project_row.project_name,
        concat_ws(' ', member.first_name, member.last_name) as user_name,
        floor(extract(
          epoch from (coalesce(te.end_time, statement_timestamp()) - te.start_time)
        ))::bigint as duration_seconds
      from public.time_entry te
      join public.task task_row on task_row.task_id = te.task_id
      join public.project project_row
        on project_row.project_id = task_row.project_id
      join public.system_user member on member.user_id = te.user_id
      where te.business_id = b
        and (manager or te.user_id = u)
        and (id is null or te.task_id = id)
        and (user_filter is null or te.user_id = user_filter)
        and (
          (state_filter = 'valid' and te.voided_at is null)
          or (
            state_filter = 'running'
            and te.end_time is null and te.voided_at is null
          )
          or (
            state_filter = 'finished'
            and te.end_time is not null and te.voided_at is null
          )
          or (state_filter = 'voided' and te.voided_at is not null)
        )
    ),
    page as (
      select * from matching
      order by start_time desc, time_entry_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page) order by start_time desc, time_entry_id desc
          )
          from page
        ),
        '[]'::jsonb
      )
    into total, rows;

    return jsonb_build_object(
      'entries', rows,
      'pagination', jsonb_build_object(
        'limit', lim, 'offset', offst, 'total', total
      )
    );
  end if;

  ------------------------------------------------------------
  -- MANUAL TIME / START TIMER
  ------------------------------------------------------------
  if p_operation in ('time.manual', 'timer.start') then
    if p_operation = 'time.manual' then
      perform vision_private.fields(p_input, array[
        'task_id', 'activity', 'start_time', 'end_time'
      ]);
    else
      perform vision_private.fields(p_input, array['task_id', 'activity']);
    end if;

    id := vision_private.pm_int(p_input, 'task_id', 1, 2147483647);
    activity_value := vision_private.txt(p_input, 'activity', 2000, true);

    select * into t from public.task
    where task_id = id and business_id = b
      and (manager or assigned_user_id = u);

    if not found then
      raise sqlstate 'PT404' using message = 'Task not found.';
    end if;

    select * into p from public.project where project_id = t.project_id;

    if p.status in ('completed', 'archived') then
      raise sqlstate 'PT409' using message = 'Reopen the project first.';
    end if;

    if t.status = 'cancelled' then
      raise sqlstate 'PT409' using message = 'Cannot record time on a cancelled task.';
    end if;

    if p_operation = 'timer.start' then
      if t.status = 'done' then
        raise sqlstate 'PT409'
          using message = 'Reopen the task before starting a timer.';
      end if;

      if exists (
        select 1
        from public.task_dependency dep
        join public.task prerequisite
          on prerequisite.task_id = dep.prerequisite_task_id
        where dep.dependent_task_id = id
          and prerequisite.status <> 'done'
      ) then
        raise sqlstate 'PT409'
          using message = 'Complete prerequisite tasks before starting work.';
      end if;

      select * into e from public.time_entry
      where user_id = u and end_time is null and voided_at is null;

      if found then
        if e.task_id = id then
          return jsonb_build_object('entry', to_jsonb(e), 'already_running', true);
        end if;

        raise sqlstate 'PT409'
          using message = 'Stop your existing timer first.';
      end if;

      start_stamp := clock_timestamp();
      end_stamp := null;
    else
      start_stamp := vision_private.pm_stamp(p_input, 'start_time');
      end_stamp := vision_private.pm_stamp(p_input, 'end_time');

      if end_stamp <= start_stamp
         or end_stamp - start_stamp > interval '24 hours' then
        raise sqlstate 'PT400'
          using message = 'Manual time must be positive and no longer than 24 hours.';
      end if;
    end if;

    if exists (
      select 1 from public.time_entry existing
      where existing.user_id = u
        and existing.voided_at is null
        and tstzrange(existing.start_time, existing.end_time, '[)')
          && tstzrange(start_stamp, end_stamp, '[)')
    ) then
      raise sqlstate 'PT409'
        using message = 'This overlaps another time entry.';
    end if;

    insert into public.time_entry(
      business_id, task_id, user_id, start_time, end_time, activity
    )
    values (b, id, u, start_stamp, end_stamp, activity_value)
    returning * into e;

    return jsonb_build_object('entry', to_jsonb(e));
  end if;

  ------------------------------------------------------------
  -- STOP TIMER / VOID ENTRY
  ------------------------------------------------------------
  if p_operation in ('timer.stop', 'time.void') then
    perform vision_private.fields(
      p_input, array['id', 'expected_revision']
    );

    id := vision_private.pm_int(p_input, 'id', 1, 2147483647);
    expected := vision_private.pm_int(
      p_input, 'expected_revision', 1, 2147483647
    );

    select * into e from public.time_entry
    where time_entry_id = id and business_id = b
      and (manager or user_id = u)
    for update;

    if not found then
      raise sqlstate 'PT404' using message = 'Time entry not found.';
    end if;

    if e.revision <> expected then
      raise sqlstate 'PT409'
        using message = 'Time entry changed. Refresh first.';
    end if;

    select project_row.* into p
    from public.project project_row
    join public.task task_row
      on task_row.project_id = project_row.project_id
    where task_row.task_id = e.task_id;

    if p.status in ('completed', 'archived') then
      raise sqlstate 'PT409' using message = 'Reopen the project first.';
    end if;

    if p_operation = 'timer.stop' then
      if e.voided_at is not null or e.end_time is not null then
        raise sqlstate 'PT409' using message = 'This timer is already closed.';
      end if;

      update public.time_entry
      set end_time = clock_timestamp()
      where time_entry_id = id
      returning * into e;
    else
      if e.end_time is null then
        raise sqlstate 'PT409' using message = 'Stop the timer before voiding it.';
      end if;

      if e.voided_at is not null then
        raise sqlstate 'PT409' using message = 'This entry is already voided.';
      end if;

      update public.time_entry
      set voided_at = clock_timestamp()
      where time_entry_id = id
      returning * into e;
    end if;

    return jsonb_build_object('entry', to_jsonb(e));
  end if;

  ------------------------------------------------------------
  -- OVERVIEW
  ------------------------------------------------------------
  if p_operation = 'overview' then
    perform vision_private.fields(p_input, array[]::text[]);

    select jsonb_build_object(
      'total', count(*),
      'todo', count(*) filter(where status = 'todo'),
      'in_progress', count(*) filter(where status = 'in_progress'),
      'in_review', count(*) filter(where status = 'in_review'),
      'done', count(*) filter(where status = 'done'),
      'cancelled', count(*) filter(where status = 'cancelled'),
      'blocked', count(*) filter(
        where blocked and status not in ('done', 'cancelled')
      ),
      'overdue', count(*) filter(where overdue)
    )
    into result
    from vision_private.pm_task_rows
    where business_id = b
      and project_status <> 'archived'
      and (manager or assigned_user_id = u);

    select coalesce(
      sum(extract(epoch from (end_time - start_time))),
      0
    )
    into money
    from public.time_entry
    where business_id = b
      and voided_at is null
      and end_time is not null
      and (manager or user_id = u);

    return jsonb_build_object(
      'business_id', b,
      'as_of_date', today,
      'timezone', 'Africa/Johannesburg',
      'task_scope', case when manager then 'business' else 'assigned_tasks' end,
      'tasks', result,
      'finished_time_seconds', floor(money),
      'time_scope', case when manager then 'business_history' else 'own_history' end
    );
  end if;

  ------------------------------------------------------------
  -- PROJECT MODULE AUDIT
  ------------------------------------------------------------
  if p_operation = 'audit.list' then
    perform vision_private.fields(p_input, array[
      'limit', 'offset', 'entity_name', 'entity_id', 'action'
    ]);

    title := vision_private.pm_choice(
      p_input, 'entity_name',
      array['project', 'task', 'task_dependency', 'time_entry']
    );

    state_filter := vision_private.pm_choice(
      p_input, 'action', array['CREATE', 'UPDATE', 'DELETE']
    );

    id := case when p_input ? 'entity_id'
      then vision_private.pm_int(p_input, 'entity_id', 1, 2147483647)
      else null end;

    if id is not null and title is null then
      raise sqlstate 'PT400'
        using message = 'entity_id requires entity_name.';
    end if;

    with matching as (
      select
        a.*,
        nullif(concat_ws(' ', actor.first_name, actor.last_name), '') as actor_name
      from public.audit_log a
      left join public.system_user actor
        on actor.user_id = a.user_id
       and actor.business_id = a.business_id
      where a.business_id = b
        and a.entity_name in ('project', 'task', 'task_dependency', 'time_entry')
        and (title is null or a.entity_name = title)
        and (id is null or a.entity_id = id::text)
        and (state_filter is null or a.action = state_filter)
    ),
    page as (
      select * from matching
      order by action_date desc, audit_log_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page) ||
              jsonb_build_object('audit_log_id', audit_log_id::text)
            order by action_date desc, audit_log_id desc
          )
          from page
        ),
        '[]'::jsonb
      )
    into total, rows;

    return jsonb_build_object(
      'events', rows,
      'pagination', jsonb_build_object(
        'limit', lim, 'offset', offst, 'total', total
      )
    );
  end if;

  raise sqlstate 'PT400' using message = 'Unsupported operation.';
end;
$$;

revoke all on function
  vision_private.pm_int(jsonb,text,integer,integer,integer),
  vision_private.pm_choice(jsonb,text,text[],text),
  vision_private.pm_stamp(jsonb,text)
from public, anon, authenticated;

revoke all on function public.projects_workspace(text,jsonb)
from public, anon;

grant execute on function public.projects_workspace(text,jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;