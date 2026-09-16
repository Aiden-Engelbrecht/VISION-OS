begin;

do $$
begin
  if to_regclass('public.compliance_check') is null then
    raise exception 'Apply the compliance checks migration first.';
  end if;

  if to_regprocedure(
    'public.require_compliance_business(text)'
  ) is null then
    raise exception 'The compliance access helper is missing.';
  end if;

  if (
    select count(*)
    from public.role
    where role_name in (
      'Business Owner',
      'Manager',
      'Operations Staff'
    )
  ) <> 3 then
    raise exception 'Required application roles are missing.';
  end if;
end;
$$;

create table public.corrective_action (
  action_id integer generated always as identity primary key,

  check_id integer not null
    references public.compliance_check(check_id)
    on delete restrict,

  assigned_user_id integer not null
    references public.system_user(user_id)
    on delete restrict,

  action_title varchar(200) not null,

  description text,

  due_date date not null,

  status varchar(20) not null default 'open',

  completed_at timestamptz,

  constraint corrective_action_title_valid check (
    char_length(btrim(action_title)) between 1 and 200
  ),

  constraint corrective_action_description_valid check (
    description is null
    or char_length(description) <= 10000
  ),

  constraint corrective_action_due_date_valid check (
    due_date between date '1900-01-01' and date '9999-12-31'
  ),

  constraint corrective_action_status_valid check (
    status in ('open', 'in_progress', 'completed')
  ),

  constraint corrective_action_completion_valid check (
    (status = 'completed' and completed_at is not null)
    or
    (status <> 'completed' and completed_at is null)
  )
);

create index corrective_action_check_idx
  on public.corrective_action (check_id);

create index corrective_action_assignee_idx
  on public.corrective_action (assigned_user_id);

create index corrective_action_due_idx
  on public.corrective_action (due_date, action_id);

alter table public.corrective_action enable row level security;

revoke all on table public.corrective_action
  from public, anon, authenticated;

revoke all on sequence public.corrective_action_action_id_seq
  from public, anon, authenticated;

insert into public.permission (permission_code, description)
values
  (
    'corrective_actions.read',
    'Read assigned actions, or all business actions when manage is also granted.'
  ),
  (
    'corrective_actions.manage',
    'Create and manage corrective actions across the current business.'
  ),
  (
    'corrective_actions.update_assigned',
    'Update progress on assigned actions without reopening completed actions.'
  )
on conflict (permission_code) do nothing;

insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role as r
cross join public.permission as p
where (
  r.role_name in ('Business Owner', 'Manager')
  and p.permission_code in (
    'corrective_actions.read',
    'corrective_actions.manage'
  )
)
or (
  r.role_name = 'Operations Staff'
  and p.permission_code in (
    'corrective_actions.read',
    'corrective_actions.update_assigned'
  )
)
on conflict (role_id, permission_id) do nothing;


-- Internal helper; clients cannot call this directly.
create function public.corrective_action_context(
  p_operation text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id integer;
  v_business_id integer;
  v_can_manage boolean;
  v_permission text;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Authentication required.';
  end if;

  select u.user_id
  into v_user_id
  from public.system_user as u
  where u.auth_user_id = auth.uid();

  if not found then
    raise sqlstate 'PT403'
      using message = 'Complete business onboarding first.';
  end if;

  select exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_user_id
      and p.permission_code = 'corrective_actions.manage'
  )
  into v_can_manage;

  if p_operation = 'read' then
    v_permission := 'corrective_actions.read';
  elsif p_operation = 'create' then
    v_permission := 'corrective_actions.manage';
  elsif p_operation = 'update' then
    v_permission := case
      when v_can_manage then 'corrective_actions.manage'
      else 'corrective_actions.update_assigned'
    end;
  else
    raise sqlstate 'PT400'
      using message = 'Invalid operation.';
  end if;

  -- Existing helper verifies active user, active business,
  -- onboarding and the selected permission.
  v_business_id :=
    public.require_compliance_business(v_permission);

  return jsonb_build_object(
    'business_id', v_business_id,
    'user_id', v_user_id,
    'can_manage', v_can_manage
  );
end;
$$;

revoke all on function public.corrective_action_context(text)
  from public, anon, authenticated;


create function public.create_corrective_action(
  p_check_id integer,
  p_assigned_user_id integer,
  p_action_title text,
  p_description text,
  p_due_date date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_business_id integer;
  v_framework_active boolean;
  v_check_status text;
  v_action public.corrective_action%rowtype;
begin
  v_context := public.corrective_action_context('create');
  v_business_id := (v_context ->> 'business_id')::integer;

  if p_check_id is null or p_check_id < 1
    or p_assigned_user_id is null or p_assigned_user_id < 1
  then
    raise sqlstate 'PT400'
      using message = 'Valid assessment and assignee IDs are required.';
  end if;

  select f.is_active, c.compliance_status
  into v_framework_active, v_check_status
  from public.compliance_check as c
  join public.compliance_requirement as r
    on r.requirement_id = c.requirement_id
  join public.compliance_framework as f
    on f.framework_id = r.framework_id
  where c.check_id = p_check_id
    and f.business_id = v_business_id
  for share of c, r, f;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Assessment not found.';
  end if;

  if not v_framework_active then
    raise sqlstate 'PT409'
      using message = 'The framework is inactive.';
  end if;

  if v_check_status not in (
    'partially_compliant',
    'non_compliant'
  ) then
    raise sqlstate 'PT409'
      using message = 'Corrective actions require a partial or non-compliant assessment.';
  end if;

  -- Verify and lock the assignee during creation.
  perform 1
  from public.system_user as u
  where u.user_id = p_assigned_user_id
    and u.business_id = v_business_id
    and u.is_active = true
  for share;

  if not found then
    raise sqlstate 'PT400'
      using message = 'Choose an active assignee from your business.';
  end if;

  if p_action_title is null
    or char_length(btrim(p_action_title)) not between 1 and 200
  then
    raise sqlstate 'PT400'
      using message = 'Action title must contain 1 to 200 characters.';
  end if;

  if p_description is not null
    and char_length(p_description) > 10000
  then
    raise sqlstate 'PT400'
      using message = 'Description must not exceed 10000 characters.';
  end if;

  if p_due_date is null
    or p_due_date not between date '1900-01-01' and date '9999-12-31'
  then
    raise sqlstate 'PT400'
      using message = 'A valid due date is required.';
  end if;

  insert into public.corrective_action (
    check_id,
    assigned_user_id,
    action_title,
    description,
    due_date
  )
  values (
    p_check_id,
    p_assigned_user_id,
    btrim(p_action_title),
    nullif(btrim(p_description), ''),
    p_due_date
  )
  returning * into v_action;

  return jsonb_build_object('action', to_jsonb(v_action));
end;
$$;


create function public.list_corrective_actions(
  p_limit integer,
  p_offset integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_business_id integer;
  v_user_id integer;
  v_can_manage boolean;
  v_total bigint;
  v_actions jsonb;
begin
  v_context := public.corrective_action_context('read');
  v_business_id := (v_context ->> 'business_id')::integer;
  v_user_id := (v_context ->> 'user_id')::integer;
  v_can_manage := (v_context ->> 'can_manage')::boolean;

  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 1000000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid pagination values.';
  end if;

  select count(*)
  into v_total
  from public.corrective_action as a
  join public.compliance_check as c on c.check_id = a.check_id
  join public.compliance_requirement as r
    on r.requirement_id = c.requirement_id
  join public.compliance_framework as f
    on f.framework_id = r.framework_id
  where f.business_id = v_business_id
    and (v_can_manage or a.assigned_user_id = v_user_id);

  select coalesce(
    jsonb_agg(
      to_jsonb(items)
      order by items.due_date, items.action_id
    ),
    '[]'::jsonb
  )
  into v_actions
  from (
    select
      a.*,
      r.requirement_id,
      r.requirement_title,
      f.framework_id,
      f.framework_name,
      f.is_active as framework_active
    from public.corrective_action as a
    join public.compliance_check as c on c.check_id = a.check_id
    join public.compliance_requirement as r
      on r.requirement_id = c.requirement_id
    join public.compliance_framework as f
      on f.framework_id = r.framework_id
    where f.business_id = v_business_id
      and (v_can_manage or a.assigned_user_id = v_user_id)
    order by a.due_date, a.action_id
    limit p_limit
    offset p_offset
  ) as items;

  return jsonb_build_object(
    'actions', v_actions,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;


create function public.update_corrective_action_status(
  p_action_id integer,
  p_status text,
  p_expected_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_business_id integer;
  v_user_id integer;
  v_can_manage boolean;
  v_framework_active boolean;
  v_action public.corrective_action%rowtype;
begin
  v_context := public.corrective_action_context('update');
  v_business_id := (v_context ->> 'business_id')::integer;
  v_user_id := (v_context ->> 'user_id')::integer;
  v_can_manage := (v_context ->> 'can_manage')::boolean;

  if p_action_id is null or p_action_id < 1 then
    raise sqlstate 'PT400'
      using message = 'A valid action ID is required.';
  end if;

  if p_status is null
    or p_status not in ('open', 'in_progress', 'completed')
    or p_expected_status is null
    or p_expected_status not in ('open', 'in_progress', 'completed')
  then
    raise sqlstate 'PT400'
      using message = 'Invalid status values.';
  end if;

  -- Lock only an action visible to this caller.
  select a.*
  into v_action
  from public.corrective_action as a
  join public.compliance_check as c on c.check_id = a.check_id
  join public.compliance_requirement as r
    on r.requirement_id = c.requirement_id
  join public.compliance_framework as f
    on f.framework_id = r.framework_id
  where a.action_id = p_action_id
    and f.business_id = v_business_id
    and (v_can_manage or a.assigned_user_id = v_user_id)
  for update of a;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Corrective action not found.';
  end if;

  select f.is_active
  into v_framework_active
  from public.compliance_check as c
  join public.compliance_requirement as r
    on r.requirement_id = c.requirement_id
  join public.compliance_framework as f
    on f.framework_id = r.framework_id
  where c.check_id = v_action.check_id
  for share of f;

  if not v_framework_active then
    raise sqlstate 'PT409'
      using message = 'The framework is inactive.';
  end if;

  if v_action.status <> p_expected_status then
    raise sqlstate 'PT409'
      using message = 'The action status changed. Refresh before updating.';
  end if;

  if v_action.status = p_status then
    raise sqlstate 'PT400'
      using message = 'Choose a different status.';
  end if;

  if v_action.status = 'completed' then
    if not v_can_manage then
      raise sqlstate 'PT403'
        using message = 'Only an Owner or Manager can reopen an action.';
    end if;

    if p_status <> 'open' then
      raise sqlstate 'PT400'
        using message = 'Completed actions must be reopened to open.';
    end if;
  end if;

  update public.corrective_action
  set
    status = p_status,
    completed_at = case
      when p_status = 'completed' then clock_timestamp()
      else null
    end
  where action_id = p_action_id
  returning * into v_action;

  return jsonb_build_object('action', to_jsonb(v_action));
end;
$$;

revoke all on function public.create_corrective_action(
  integer, integer, text, text, date
) from public, anon, authenticated;

revoke all on function public.list_corrective_actions(
  integer, integer
) from public, anon, authenticated;

revoke all on function public.update_corrective_action_status(
  integer, text, text
) from public, anon, authenticated;

grant execute on function public.create_corrective_action(
  integer, integer, text, text, date
) to authenticated;

grant execute on function public.list_corrective_actions(
  integer, integer
) to authenticated;

grant execute on function public.update_corrective_action_status(
  integer, text, text
) to authenticated;

commit;