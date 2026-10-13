begin;

-- Every calendar event becomes an assigned task.
alter table public.calendar_event
  add column assigned_user_id integer
    references public.system_user(user_id)
    on delete restrict;

-- Existing events belong to the person who originally created them.
update public.calendar_event
set assigned_user_id = created_by
where assigned_user_id is null;

alter table public.calendar_event
  alter column assigned_user_id set not null;

alter table public.calendar_event
  add column is_complete boolean not null default false;

create index calendar_event_assigned_user
  on public.calendar_event (
    business_id,
    assigned_user_id,
    event_date,
    event_id
  );

-- Converts a calendar event to the response shape used by the frontend.
create or replace function vision_private.calendar_event_json(
  p_event public.calendar_event
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select to_jsonb(p_event) || jsonb_build_object(
    'created_by_name',
    (
      select concat_ws(' ', u.first_name, u.last_name)
      from public.system_user u
      where u.user_id = p_event.created_by
    ),
    'assigned_user_name',
    (
      select concat_ws(' ', u.first_name, u.last_name)
      from public.system_user u
      where u.user_id = p_event.assigned_user_id
    )
  );
$$;

revoke all on function vision_private.calendar_event_json(
  public.calendar_event
)
from public, anon, authenticated;

create or replace function public.calendar_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business integer;
  v_user integer;
  v_context jsonb;
  v_id integer;
  v_revision integer;
  v_from date;
  v_to date;
  v_title text;
  v_description text;
  v_event_date date;
  v_is_all_day boolean;
  v_start_time time;
  v_end_time time;
  v_assigned_user integer;
  v_is_complete boolean;
  v_row public.calendar_event%rowtype;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  v_context := vision_private.context('calendar.read');
  v_business := (v_context->>'business_id')::integer;
  v_user := (v_context->>'user_id')::integer;

  if p_operation = 'list' then
    perform vision_private.fields(
      p_input,
      array['from_date', 'to_date']
    );

    v_from := vision_private.day(p_input, 'from_date', true);
    v_to := vision_private.day(p_input, 'to_date', true);

    if v_from > v_to then
      raise sqlstate 'PT400'
        using message = 'from_date must be on or before to_date.';
    end if;

    select coalesce(
      jsonb_agg(
        vision_private.calendar_event_json(e)
        order by e.event_date, e.start_time nulls first, e.event_id
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.calendar_event e
    where e.business_id = v_business
      and e.event_date between v_from and v_to;

    return jsonb_build_object('events', v_rows);
  end if;

  if p_operation = 'create' then
    v_context := vision_private.context('calendar.manage');
    v_business := (v_context->>'business_id')::integer;
    v_user := (v_context->>'user_id')::integer;

    perform vision_private.fields(
      p_input,
      array[
        'title',
        'description',
        'event_date',
        'is_all_day',
        'start_time',
        'end_time',
        'assigned_user_id'
      ]
    );

    v_title := vision_private.txt(p_input, 'title', 200, true);
    v_description := vision_private.txt(
      p_input,
      'description',
      2000
    );
    v_event_date := vision_private.day(p_input, 'event_date', true);
    v_is_all_day := vision_private.bool(
      p_input,
      'is_all_day',
      true
    );
    v_assigned_user := vision_private.num(
      p_input,
      'assigned_user_id',
      1,
      2147483647
    );

    perform 1
    from public.system_user u
    where u.user_id = v_assigned_user
      and u.business_id = v_business
      and u.is_active = true;

    if not found then
      raise sqlstate 'PT400'
        using message = 'Choose an active user in this business.';
    end if;

    v_start_time := null;
    v_end_time := null;

    if not v_is_all_day then
      if not (p_input ? 'start_time') then
        raise sqlstate 'PT400'
          using message = 'start_time is required for timed events.';
      end if;

      v_start_time := (
        vision_private.txt(p_input, 'start_time', 8, true)
      )::time;

      if p_input ? 'end_time' then
        v_end_time := (
          vision_private.txt(p_input, 'end_time', 8)
        )::time;

        if v_end_time <= v_start_time then
          raise sqlstate 'PT400'
            using message = 'end_time must be after start_time.';
        end if;
      end if;
    end if;

    insert into public.calendar_event (
      business_id,
      created_by,
      assigned_user_id,
      title,
      description,
      event_date,
      is_all_day,
      start_time,
      end_time
    )
    values (
      v_business,
      v_user,
      v_assigned_user,
      v_title,
      v_description,
      v_event_date,
      v_is_all_day,
      v_start_time,
      v_end_time
    )
    returning * into v_row;

    return jsonb_build_object(
      'event',
      vision_private.calendar_event_json(v_row)
    );
  end if;

  if p_operation = 'update' then
    v_context := vision_private.context('calendar.manage');
    v_business := (v_context->>'business_id')::integer;

    perform vision_private.fields(
      p_input,
      array[
        'id',
        'expected_revision',
        'title',
        'description',
        'event_date',
        'is_all_day',
        'start_time',
        'end_time',
        'assigned_user_id'
      ]
    );

    v_id := vision_private.num(
      p_input,
      'id',
      1,
      2147483647
    );
    v_revision := vision_private.num(
      p_input,
      'expected_revision',
      1,
      2147483647
    );

    select *
    into v_row
    from public.calendar_event
    where event_id = v_id
      and business_id = v_business
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Calendar event not found.';
    end if;

    if v_row.revision <> v_revision then
      raise sqlstate 'PT409'
        using message = 'Event changed. Refresh before saving.';
    end if;

    v_title := vision_private.txt(p_input, 'title', 200, true);
    v_description := vision_private.txt(
      p_input,
      'description',
      2000
    );
    v_event_date := vision_private.day(p_input, 'event_date', true);
    v_is_all_day := vision_private.bool(
      p_input,
      'is_all_day',
      true
    );
    v_assigned_user := vision_private.num(
      p_input,
      'assigned_user_id',
      1,
      2147483647
    );

    perform 1
    from public.system_user u
    where u.user_id = v_assigned_user
      and u.business_id = v_business
      and u.is_active = true;

    if not found then
      raise sqlstate 'PT400'
        using message = 'Choose an active user in this business.';
    end if;

    v_start_time := null;
    v_end_time := null;

    if not v_is_all_day then
      if not (p_input ? 'start_time') then
        raise sqlstate 'PT400'
          using message = 'start_time is required for timed events.';
      end if;

      v_start_time := (
        vision_private.txt(p_input, 'start_time', 8, true)
      )::time;

      if p_input ? 'end_time' then
        v_end_time := (
          vision_private.txt(p_input, 'end_time', 8)
        )::time;

        if v_end_time <= v_start_time then
          raise sqlstate 'PT400'
            using message = 'end_time must be after start_time.';
        end if;
      end if;
    end if;

    update public.calendar_event
    set
      assigned_user_id = v_assigned_user,
      title = v_title,
      description = v_description,
      event_date = v_event_date,
      is_all_day = v_is_all_day,
      start_time = v_start_time,
      end_time = v_end_time
    where event_id = v_id
    returning * into v_row;

    return jsonb_build_object(
      'event',
      vision_private.calendar_event_json(v_row)
    );
  end if;

  if p_operation = 'toggle_complete' then
    perform vision_private.fields(
      p_input,
      array['id', 'expected_revision', 'is_complete']
    );

    v_id := vision_private.num(
      p_input,
      'id',
      1,
      2147483647
    );
    v_revision := vision_private.num(
      p_input,
      'expected_revision',
      1,
      2147483647
    );
    v_is_complete := vision_private.bool(
      p_input,
      'is_complete',
      true
    );

    select *
    into v_row
    from public.calendar_event
    where event_id = v_id
      and business_id = v_business
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Calendar event not found.';
    end if;

    if v_row.assigned_user_id <> v_user then
      raise sqlstate 'PT403'
        using message = 'Only the assigned user can complete this task.';
    end if;

    if v_row.revision <> v_revision then
      raise sqlstate 'PT409'
        using message = 'Event changed. Refresh before updating it.';
    end if;

    update public.calendar_event
    set is_complete = v_is_complete
    where event_id = v_id
    returning * into v_row;

    return jsonb_build_object(
      'event',
      vision_private.calendar_event_json(v_row)
    );
  end if;

  if p_operation = 'delete' then
    v_context := vision_private.context('calendar.manage');
    v_business := (v_context->>'business_id')::integer;

    perform vision_private.fields(p_input, array['id']);

    v_id := vision_private.num(
      p_input,
      'id',
      1,
      2147483647
    );

    delete from public.calendar_event
    where event_id = v_id
      and business_id = v_business;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Calendar event not found.';
    end if;

    return jsonb_build_object('deleted', true);
  end if;

  raise sqlstate 'PT400'
    using message = 'Unknown calendar operation.';
end;
$$;

revoke all on function public.calendar_workspace(text, jsonb)
from public, anon;

grant execute on function public.calendar_workspace(text, jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;