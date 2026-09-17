begin;

do $$
begin
  if to_regclass('public.corrective_action') is null then
    raise exception 'Apply the corrective actions migration first.';
  end if;

  if to_regprocedure(
    'public.require_compliance_business(text)'
  ) is null then
    raise exception 'The existing access helper is missing.';
  end if;

  if (
    select count(*)
    from public.role
    where role_name in ('Business Owner', 'Manager')
  ) <> 2 then
    raise exception 'Required roles are missing.';
  end if;
end;
$$;

create table public.audit_log (
  audit_log_id bigint generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  user_id integer
    references public.system_user(user_id)
    on delete restrict,

  action varchar(20) not null
    check (action in ('CREATE', 'UPDATE', 'DELETE')),

  entity_name varchar(80) not null,

  entity_id varchar(100) not null,

  description text not null,

  ip_address varchar(45),

  action_date timestamptz not null default clock_timestamp()
);

create index audit_log_business_date_idx
  on public.audit_log (
    business_id,
    action_date desc,
    audit_log_id desc
  );

create index audit_log_entity_idx
  on public.audit_log (
    business_id,
    entity_name,
    entity_id,
    action_date desc
  );

create index audit_log_user_idx
  on public.audit_log (user_id);

alter table public.audit_log enable row level security;

revoke all on table public.audit_log
  from public, anon, authenticated;

revoke all on sequence public.audit_log_audit_log_id_seq
  from public, anon, authenticated;

insert into public.permission (
  permission_code,
  description
)
values (
  'audit.read',
  'Read audit events for the current business.'
)
on conflict (permission_code) do nothing;

insert into public.role_permission (
  role_id,
  permission_id
)
select r.role_id, p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in ('Business Owner', 'Manager')
  and p.permission_code = 'audit.read'
on conflict (role_id, permission_id) do nothing;


-- Trigger function: not callable by application clients.
create function public.capture_compliance_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_old jsonb;
  v_new jsonb;
  v_id_field text;
  v_parent_field text;
  v_entity_id text;
  v_business_id integer;
  v_user_id integer;
  v_action text;
  v_description text;
  v_changed_fields text;
begin
  if tg_table_schema <> 'public'
    or tg_table_name not in (
      'compliance_framework',
      'compliance_requirement',
      'compliance_check',
      'corrective_action'
    )
  then
    raise exception 'Unsupported audit trigger target.';
  end if;

  v_id_field := case tg_table_name
    when 'compliance_framework' then 'framework_id'
    when 'compliance_requirement' then 'requirement_id'
    when 'compliance_check' then 'check_id'
    when 'corrective_action' then 'action_id'
  end;

  v_parent_field := case tg_table_name
    when 'compliance_framework' then 'business_id'
    when 'compliance_requirement' then 'framework_id'
    when 'compliance_check' then 'requirement_id'
    when 'corrective_action' then 'check_id'
  end;

  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);

    -- Prevent moving existing records to a different parent
    -- or changing their identity through direct privileged edits.
    if (v_old -> v_parent_field) is distinct from
       (v_new -> v_parent_field)
      or (v_old -> v_id_field) is distinct from
         (v_new -> v_id_field)
    then
      raise sqlstate 'PT400'
        using message = 'Existing record identity and parent links cannot be changed.';
    end if;

    -- Ignore updates that do not actually change any values.
    if v_old = v_new then
      return new;
    end if;
  end if;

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

  v_entity_id := v_row ->> v_id_field;

  case tg_table_name
    when 'compliance_framework' then
      v_business_id := (v_row ->> 'business_id')::integer;

    when 'compliance_requirement' then
      select f.business_id
      into v_business_id
      from public.compliance_framework as f
      where f.framework_id =
        (v_row ->> 'framework_id')::integer;

    when 'compliance_check' then
      select f.business_id
      into v_business_id
      from public.compliance_requirement as r
      join public.compliance_framework as f
        on f.framework_id = r.framework_id
      where r.requirement_id =
        (v_row ->> 'requirement_id')::integer;

    when 'corrective_action' then
      select f.business_id
      into v_business_id
      from public.compliance_check as c
      join public.compliance_requirement as r
        on r.requirement_id = c.requirement_id
      join public.compliance_framework as f
        on f.framework_id = r.framework_id
      where c.check_id =
        (v_row ->> 'check_id')::integer;
  end case;

  if v_business_id is null then
    raise exception 'Could not resolve business for audit event.';
  end if;

  -- Application writes preserve the caller's Supabase JWT.
  -- Database-console operations normally have no application identity.
  if auth.uid() is not null then
    select u.user_id
    into v_user_id
    from public.system_user as u
    where u.auth_user_id = auth.uid()
      and u.business_id = v_business_id;

    if not found then
      raise sqlstate 'PT403'
        using message = 'Audit actor does not belong to this business.';
    end if;
  end if;

  v_description :=
    v_action || ' ' || tg_table_name || ' #' || v_entity_id || '.';

  if tg_op = 'UPDATE' then
    select string_agg(item.key, ', ' order by item.key)
    into v_changed_fields
    from jsonb_each(v_new) as item
    where item.value is distinct from (v_old -> item.key);

    v_description := v_description ||
      ' Changed fields: ' || coalesce(v_changed_fields, '') || '.';

    if tg_table_name = 'corrective_action' then
      if (v_old ->> 'status') is distinct from
         (v_new ->> 'status')
      then
        v_description := v_description ||
          ' Status: ' || (v_old ->> 'status') ||
          ' -> ' || (v_new ->> 'status') || '.';
      end if;
    end if;
  elsif tg_op = 'INSERT' then
    if tg_table_name = 'compliance_check' then
      v_description := v_description ||
        ' Assessment status: ' ||
        (v_row ->> 'compliance_status') || '.';
    elsif tg_table_name = 'corrective_action' then
      v_description := v_description ||
        ' Status: ' || (v_row ->> 'status') || '.';
    end if;
  end if;

  if v_user_id is null then
    v_description := v_description ||
      ' No application user identity was available.';
  end if;

  insert into public.audit_log (
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    ip_address
  )
  values (
    v_business_id,
    v_user_id,
    v_action,
    tg_table_name,
    v_entity_id,
    v_description,
    null
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.capture_compliance_audit()
  from public, anon, authenticated;

create trigger compliance_framework_audit
after insert or update or delete
on public.compliance_framework
for each row
execute function public.capture_compliance_audit();

create trigger compliance_requirement_audit
after insert or update or delete
on public.compliance_requirement
for each row
execute function public.capture_compliance_audit();

create trigger compliance_check_audit
after insert or update or delete
on public.compliance_check
for each row
execute function public.capture_compliance_audit();

create trigger corrective_action_audit
after insert or update or delete
on public.corrective_action
for each row
execute function public.capture_compliance_audit();


create function public.list_audit_events(
  p_limit integer,
  p_offset integer,
  p_entity_name text,
  p_entity_id text,
  p_action text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_total bigint;
  v_events jsonb;
begin
  v_business_id :=
    public.require_compliance_business('audit.read');

  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 1000000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid pagination values.';
  end if;

  if p_entity_name is not null and p_entity_name not in (
    'compliance_framework',
    'compliance_requirement',
    'compliance_check',
    'corrective_action'
  ) then
    raise sqlstate 'PT400'
      using message = 'Invalid entity filter.';
  end if;

  if p_entity_id is not null then
    if p_entity_name is null
      or p_entity_id !~ '^[1-9][0-9]{0,9}$'
    then
      raise sqlstate 'PT400'
        using message = 'A valid entity ID requires an entity name.';
    end if;

    if p_entity_id::bigint > 2147483647 then
      raise sqlstate 'PT400'
        using message = 'Entity ID is outside the allowed range.';
    end if;
  end if;

  if p_action is not null
    and p_action not in ('CREATE', 'UPDATE', 'DELETE')
  then
    raise sqlstate 'PT400'
      using message = 'Invalid action filter.';
  end if;

  select count(*)
  into v_total
  from public.audit_log as a
  where a.business_id = v_business_id
    and (p_entity_name is null or a.entity_name = p_entity_name)
    and (p_entity_id is null or a.entity_id = p_entity_id)
    and (p_action is null or a.action = p_action);

  select coalesce(
    jsonb_agg(
      to_jsonb(events) - 'sort_id'
      order by events.action_date desc, events.sort_id desc
    ),
    '[]'::jsonb
  )
  into v_events
  from (
    select
      a.audit_log_id as sort_id,
      a.audit_log_id::text as audit_log_id,
      a.business_id,
      a.user_id,
      nullif(
        btrim(concat_ws(' ', u.first_name, u.last_name)),
        ''
      ) as actor_name,
      a.action,
      a.entity_name,
      a.entity_id,
      a.description,
      a.ip_address,
      a.action_date
    from public.audit_log as a
    left join public.system_user as u
      on u.user_id = a.user_id
    where a.business_id = v_business_id
      and (p_entity_name is null or a.entity_name = p_entity_name)
      and (p_entity_id is null or a.entity_id = p_entity_id)
      and (p_action is null or a.action = p_action)
    order by a.action_date desc, a.audit_log_id desc
    limit p_limit
    offset p_offset
  ) as events;

  return jsonb_build_object(
    'events', v_events,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

revoke all on function public.list_audit_events(
  integer, integer, text, text, text
) from public, anon, authenticated;

grant execute on function public.list_audit_events(
  integer, integer, text, text, text
) to authenticated;

commit;