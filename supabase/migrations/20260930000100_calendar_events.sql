begin;

-- ─────────────────────────────────────────────────────────────────
-- Calendar events
-- Standalone business calendar. Any user can create an event;
-- the creator or an Owner/Manager can edit or delete it.
-- ─────────────────────────────────────────────────────────────────

create table public.calendar_event (
  event_id integer generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  created_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  title varchar(200) not null
    check (char_length(btrim(title)) between 1 and 200),

  description text
    check (description is null or char_length(description) <= 2000),

  event_date date not null
    check (event_date between date '1900-01-01' and date '9999-12-31'),

  is_all_day boolean not null default true,

  start_time time,

  end_time time,

  -- Non-allday events must have a start_time.
  constraint calendar_event_time_valid check (
    (is_all_day = true and start_time is null and end_time is null)
    or
    (is_all_day = false and start_time is not null)
  ),

  -- end_time, if set, must be after start_time.
  constraint calendar_event_end_after_start check (
    end_time is null or end_time > start_time
  ),

  revision integer not null default 1 check (revision > 0),

  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index calendar_event_business_date
  on public.calendar_event (business_id, event_date, event_id);

create index calendar_event_created_by
  on public.calendar_event (created_by);

alter table public.calendar_event enable row level security;

revoke all on public.calendar_event
  from public, anon, authenticated;

revoke all on sequence public.calendar_event_event_id_seq
  from public, anon, authenticated;

-- ── Permission ────────────────────────────────────────────────────

insert into public.permission (permission_code, description)
values (
  'calendar.read',
  'Read business calendar events.'
)
on conflict (permission_code) do nothing;

insert into public.permission (permission_code, description)
values (
  'calendar.manage',
  'Create, edit and delete calendar events.'
)
on conflict (permission_code) do nothing;

insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in ('Business Owner', 'Manager')
  and p.permission_code in ('calendar.read', 'calendar.manage')
on conflict (role_id, permission_id) do nothing;

insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name = 'Operations Staff'
  and p.permission_code = 'calendar.read'
on conflict (role_id, permission_id) do nothing;

-- ── Revision trigger ──────────────────────────────────────────────

create or replace function vision_private.calendar_bump_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger calendar_event_revision
before update on public.calendar_event
for each row
execute function vision_private.calendar_bump_revision();

revoke all on function vision_private.calendar_bump_revision()
from public, anon, authenticated;

-- ── Audit trigger ─────────────────────────────────────────────────

create or replace function vision_private.calendar_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_actor integer;
  v_action text;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_action := 'DELETE';
  else
    v_row := to_jsonb(new);
    v_action := case
      when tg_op = 'INSERT' then 'CREATE'
      else 'UPDATE'
    end;
  end if;

  select u.user_id
  into v_actor
  from public.system_user u
  where u.auth_user_id = auth.uid()
    and u.business_id = (v_row->>'business_id')::integer;

  if auth.uid() is not null and v_actor is null then
    raise sqlstate 'PT403'
      using message = 'Invalid audit actor.';
  end if;

  insert into public.audit_log (
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    action_date
  )
  values (
    (v_row->>'business_id')::integer,
    v_actor,
    v_action,
    'calendar_event',
    v_row->>'event_id',
    v_action || ' calendar_event #' || (v_row->>'event_id') || '.',
    clock_timestamp()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger calendar_event_audit
after insert or update or delete on public.calendar_event
for each row
execute function vision_private.calendar_audit();

revoke all on function vision_private.calendar_audit()
from public, anon, authenticated;

-- ── RPC: list calendar events ─────────────────────────────────────

create function public.calendar_workspace(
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
  v_row public.calendar_event%rowtype;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  -- Context: caller must have calendar.read at minimum.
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

    with matching as (
      select
        e.event_id,
        e.business_id,
        e.created_by,
        e.title,
        e.description,
        e.event_date,
        e.is_all_day,
        e.start_time,
        e.end_time,
        e.revision,
        e.created_at,
        e.updated_at,
        concat_ws(' ', u.first_name, u.last_name) as created_by_name
      from public.calendar_event e
      left join public.system_user u
        on u.user_id = e.created_by
      where e.business_id = v_business
        and e.event_date between v_from and v_to
      order by e.event_date, e.start_time nulls first, e.event_id
    )
    select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
    into v_rows
    from matching m;

    return jsonb_build_object('events', v_rows);
  end if;

  if p_operation = 'create' then
    -- Calendar manage permission required.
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
        'end_time'
      ]
    );

    v_title := vision_private.txt(p_input, 'title', 200, true);
    v_description := vision_private.txt(p_input, 'description', 2000);
    v_event_date := vision_private.day(p_input, 'event_date', true);
    v_is_all_day := vision_private.bool(p_input, 'is_all_day', true);

    if not v_is_all_day then
      if not (p_input ? 'start_time') then
        raise sqlstate 'PT400'
          using message = 'start_time is required for timed events.';
      end if;

      v_start_time := (vision_private.txt(p_input, 'start_time', 8, true))::time;

      if p_input ? 'end_time' then
        v_end_time := (vision_private.txt(p_input, 'end_time', 8))::time;

        if v_end_time <= v_start_time then
          raise sqlstate 'PT400'
            using message = 'end_time must be after start_time.';
        end if;
      end if;
    end if;

    insert into public.calendar_event (
      business_id,
      created_by,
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
      to_jsonb(v_row) || jsonb_build_object(
        'created_by_name',
        concat_ws(' ', (
          select first_name from public.system_user where user_id = v_user
        ), (
          select last_name from public.system_user where user_id = v_user
        ))
      )
    );
  end if;

  if p_operation = 'update' then
    v_context := vision_private.context('calendar.manage');
    v_business := (v_context->>'business_id')::integer;
    v_user := (v_context->>'user_id')::integer;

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
        'end_time'
      ]
    );

    v_id := vision_private.num(p_input, 'id', 1, 2147483647);
    v_revision := vision_private.num(p_input, 'expected_revision', 1, 2147483647);

    select * into v_row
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
    v_description := vision_private.txt(p_input, 'description', 2000);
    v_event_date := vision_private.day(p_input, 'event_date', true);
    v_is_all_day := vision_private.bool(p_input, 'is_all_day', true);

    v_start_time := null;
    v_end_time := null;

    if not v_is_all_day then
      if not (p_input ? 'start_time') then
        raise sqlstate 'PT400'
          using message = 'start_time is required for timed events.';
      end if;

      v_start_time := (vision_private.txt(p_input, 'start_time', 8, true))::time;

      if p_input ? 'end_time' then
        v_end_time := (vision_private.txt(p_input, 'end_time', 8))::time;

        if v_end_time <= v_start_time then
          raise sqlstate 'PT400'
            using message = 'end_time must be after start_time.';
        end if;
      end if;
    end if;

    update public.calendar_event
    set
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
      to_jsonb(v_row) || jsonb_build_object(
        'created_by_name',
        concat_ws(' ', (
          select first_name from public.system_user where user_id = v_row.created_by
        ), (
          select last_name from public.system_user where user_id = v_row.created_by
        ))
      )
    );
  end if;

  if p_operation = 'delete' then
    v_context := vision_private.context('calendar.manage');
    v_business := (v_context->>'business_id')::integer;

    perform vision_private.fields(p_input, array['id']);

    v_id := vision_private.num(p_input, 'id', 1, 2147483647);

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