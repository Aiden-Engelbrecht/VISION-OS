create or replace function public.team_work_assign_manager(
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  business_id_value integer;
  user_id_value integer;
  manager_id_value integer;
  project_id_value integer;
  estimated_minutes_value integer;

  title_value text;
  description_value text;
  priority_value text;
  assignment_note_value text;
  due_date_text text;
  due_date_value date;

  task_record public.task%rowtype;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null
     or jsonb_typeof(p_input) <> 'object'
  then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  perform vision_private.fields(
    p_input,
    array[
      'project_id',
      'manager_user_id',
      'title',
      'description',
      'priority',
      'due_date',
      'estimated_minutes',
      'assignment_note'
    ]
  );

  select
    su.business_id,
    su.user_id
  into
    business_id_value,
    user_id_value
  from public.system_user su
  join public.business business_record
    on business_record.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and business_record.is_active
  for share of su, business_record;

  if user_id_value is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  if not exists (
    select 1
    from public.user_role ur
    join public.role role_record
      on role_record.role_id = ur.role_id
    where ur.user_id = user_id_value
      and role_record.role_name = 'Business Owner'
  ) then
    raise sqlstate 'PT403'
      using message = 'Only a Business Owner can assign work to a manager.';
  end if;

  if not vision_private.has_permission(
    user_id_value,
    'team_work.manage'
  ) then
    raise sqlstate 'PT403'
      using message = 'Team Work management permission is required.';
  end if;

  if not vision_private.has_permission(
    user_id_value,
    'team_work.review'
  ) then
    raise sqlstate 'PT403'
      using message = 'Task review permission is required.';
  end if;

  project_id_value :=
    vision_private.pm_int(
      p_input,
      'project_id',
      1,
      2147483647
    );

  manager_id_value :=
    vision_private.pm_int(
      p_input,
      'manager_user_id',
      1,
      2147483647
    );

  if manager_id_value = user_id_value then
    raise sqlstate 'PT400'
      using message = 'Choose a manager other than yourself.';
  end if;

  title_value :=
    vision_private.txt(
      p_input,
      'title',
      200,
      true
    );

  description_value :=
    vision_private.txt(
      p_input,
      'description',
      10000
    );

  priority_value :=
    coalesce(
      vision_private.pm_choice(
        p_input,
        'priority',
        array['low', 'medium', 'high', 'urgent']
      ),
      'medium'
    );

  assignment_note_value :=
    vision_private.txt(
      p_input,
      'assignment_note',
      4000,
      true
    );

  due_date_text :=
    vision_private.txt(
      p_input,
      'due_date',
      10
    );

  if due_date_text is not null then
    if due_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise sqlstate 'PT400'
        using message = 'The due date must use YYYY-MM-DD.';
    end if;

    begin
      due_date_value := due_date_text::date;
    exception
      when others then
        raise sqlstate 'PT400'
          using message = 'The due date is invalid.';
    end;
  else
    due_date_value := null;
  end if;

  if p_input ? 'estimated_minutes'
     and p_input->'estimated_minutes' <> 'null'::jsonb
  then
    estimated_minutes_value :=
      vision_private.pm_int(
        p_input,
        'estimated_minutes',
        1,
        1000000
      );
  else
    estimated_minutes_value := null;
  end if;

  if not exists (
    select 1
    from public.project project_record
    where project_record.project_id = project_id_value
      and project_record.business_id = business_id_value
      and project_record.status in ('planned', 'active')
  ) then
    raise sqlstate 'PT404'
      using message = 'An active project was not found.';
  end if;

  if not exists (
    select 1
    from public.system_user manager_record
    where manager_record.user_id = manager_id_value
      and manager_record.business_id = business_id_value
      and manager_record.is_active
      and vision_private.has_permission(
        manager_record.user_id,
        'team_work.manage'
      )
      and vision_private.has_permission(
        manager_record.user_id,
        'team_work.review'
      )
      and vision_private.has_permission(
        manager_record.user_id,
        'team_work.submit'
      )
  ) then
    raise sqlstate 'PT404'
      using message = 'An eligible manager was not found.';
  end if;

  insert into public.task (
    business_id,
    project_id,
    assigned_user_id,
    assigned_by_user_id,
    review_manager_user_id,
    assigned_at,
    assignment_note,
    task_title,
    description,
    priority,
    status,
    start_date,
    due_date,
    estimated_minutes
  )
  values (
    business_id_value,
    project_id_value,
    manager_id_value,
    user_id_value,
    user_id_value,
    clock_timestamp(),
    assignment_note_value,
    title_value,
    description_value,
    priority_value,
    'todo',
    (
      current_timestamp
      at time zone 'Africa/Johannesburg'
    )::date,
    due_date_value,
    estimated_minutes_value
  )
  returning *
  into task_record;

  insert into public.task_completion_event (
    business_id,
    task_id,
    task_completion_submission_id,
    actor_user_id,
    event_type,
    event_summary,
    event_metadata
  )
  values (
    business_id_value,
    task_record.task_id,
    null,
    user_id_value,
    'task_assigned',
    'The Business Owner assigned the task to the manager.',
    jsonb_build_object(
      'manager_user_id', manager_id_value,
      'project_id', project_id_value
    )
  );

  return jsonb_build_object(
    'task',
    to_jsonb(task_record)
  );
end;
$function$;

revoke all on function public.team_work_assign_manager(jsonb)
  from public, anon, authenticated;

grant execute on function public.team_work_assign_manager(jsonb)
  to authenticated;