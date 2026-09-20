begin;

-- Tenant-aware foreign keys can reference this unique index.
create unique index if not exists pm_system_user_business_key
  on public.system_user(user_id, business_id);

create table public.project (
  project_id integer generated always as identity primary key,
  business_id integer not null
    references public.business(business_id) on delete restrict,

  project_name varchar(200) not null
    check (length(btrim(project_name)) between 1 and 200),
  description text
    check (description is null or length(description) <= 10000),

  start_date date,
  end_date date,
  budget numeric(14,2)
    check (budget is null or budget >= 0),

  status varchar(20) not null default 'planned'
    check (
      status in (
        'planned', 'active', 'on_hold', 'completed', 'archived'
      )
    ),

  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  unique(project_id, business_id),

  check (
    start_date is null
    or end_date is null
    or end_date >= start_date
  )
);

create table public.task (
  task_id integer generated always as identity primary key,
  business_id integer not null,
  project_id integer not null,
  assigned_user_id integer,

  task_title varchar(200) not null
    check (length(btrim(task_title)) between 1 and 200),
  description text
    check (description is null or length(description) <= 10000),

  priority varchar(20) not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),

  status varchar(20) not null default 'todo'
    check (
      status in (
        'todo', 'in_progress', 'in_review', 'done', 'cancelled'
      )
    ),

  start_date date,
  due_date date,
  completed_at timestamptz,

  sort_order integer not null default 0
    check (sort_order between 0 and 1000000),
  estimated_minutes integer
    check (estimated_minutes between 1 and 1000000),

  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  foreign key(project_id, business_id)
    references public.project(project_id, business_id)
    on delete restrict,

  foreign key(assigned_user_id, business_id)
    references public.system_user(user_id, business_id)
    on delete restrict,

  unique(task_id, business_id),
  unique(task_id, project_id, business_id),

  check (
    start_date is null
    or due_date is null
    or due_date >= start_date
  ),

  check (
    (status = 'done' and completed_at is not null)
    or
    (status <> 'done' and completed_at is null)
  )
);

create table public.task_dependency (
  dependency_id integer generated always as identity primary key,
  business_id integer not null,
  project_id integer not null,
  dependent_task_id integer not null,
  prerequisite_task_id integer not null,

  dependency_type varchar(30) not null default 'finish_to_start'
    check (dependency_type = 'finish_to_start'),

  created_at timestamptz not null default clock_timestamp(),

  foreign key(dependent_task_id, project_id, business_id)
    references public.task(task_id, project_id, business_id)
    on delete restrict,

  foreign key(prerequisite_task_id, project_id, business_id)
    references public.task(task_id, project_id, business_id)
    on delete restrict,

  unique(dependent_task_id, prerequisite_task_id),
  check (dependent_task_id <> prerequisite_task_id)
);

create table public.time_entry (
  time_entry_id integer generated always as identity primary key,
  business_id integer not null,
  task_id integer not null,
  user_id integer not null,

  start_time timestamptz not null,
  end_time timestamptz,
  activity text not null
    check (length(btrim(activity)) between 1 and 2000),

  voided_at timestamptz,
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  foreign key(task_id, business_id)
    references public.task(task_id, business_id)
    on delete restrict,

  foreign key(user_id, business_id)
    references public.system_user(user_id, business_id)
    on delete restrict,

  check (end_time is null or end_time >= start_time),
  check (voided_at is null or end_time is not null)
);

create unique index pm_one_running_timer_per_user
  on public.time_entry(user_id)
  where end_time is null and voided_at is null;

create index pm_projects_business_status
  on public.project(business_id, status, project_id);

create index pm_tasks_project_board
  on public.task(business_id, project_id, status, sort_order, task_id);

create index pm_tasks_assignee
  on public.task(business_id, assigned_user_id, due_date);

create index pm_dependencies_prerequisite
  on public.task_dependency(prerequisite_task_id);

create index pm_time_business_user
  on public.time_entry(business_id, user_id, start_time desc);

create index pm_time_task
  on public.time_entry(task_id, start_time desc);

alter table public.project enable row level security;
alter table public.task enable row level security;
alter table public.task_dependency enable row level security;
alter table public.time_entry enable row level security;

revoke all on
  public.project,
  public.task,
  public.task_dependency,
  public.time_entry
from public, anon, authenticated;

revoke all on sequence
  public.project_project_id_seq,
  public.task_task_id_seq,
  public.task_dependency_dependency_id_seq,
  public.time_entry_time_entry_id_seq
from public, anon, authenticated;

insert into public.permission(permission_code, description)
values
  ('projects.read', 'Read permitted projects and tasks'),
  ('projects.manage', 'Manage projects, tasks and dependencies'),
  ('tasks.update_assigned', 'Update progress of assigned tasks'),
  ('time.read', 'Read permitted project time entries'),
  ('time.write', 'Record and maintain own task time')
on conflict(permission_code) do nothing;

insert into public.role_permission(role_id, permission_id)
select r.role_id, p.permission_id
from public.role r
cross join public.permission p
where
  (
    r.role_name in ('Business Owner', 'Manager')
    and p.permission_code in (
      'projects.read',
      'projects.manage',
      'tasks.update_assigned',
      'time.read',
      'time.write'
    )
  )
  or
  (
    r.role_name = 'Operations Staff'
    and p.permission_code in (
      'projects.read',
      'tasks.update_assigned',
      'time.read',
      'time.write'
    )
  )
on conflict(role_id, permission_id) do nothing;

create function vision_private.pm_revision()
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

create trigger pm_project_revision
before update on public.project
for each row execute function vision_private.pm_revision();

create trigger pm_task_revision
before update on public.task
for each row execute function vision_private.pm_revision();

create trigger pm_time_revision
before update on public.time_entry
for each row execute function vision_private.pm_revision();

create function vision_private.pm_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  j jsonb;
  actor integer;
  event_action text;
begin
  if tg_op = 'DELETE' then
    j := to_jsonb(old);
    event_action := 'DELETE';
  else
    j := to_jsonb(new);
    event_action := case
      when tg_op = 'INSERT' then 'CREATE'
      else 'UPDATE'
    end;
  end if;

  select u.user_id
  into actor
  from public.system_user u
  where u.auth_user_id = auth.uid()
    and u.business_id = (j->>'business_id')::integer;

  if auth.uid() is not null and actor is null then
    raise sqlstate 'PT403' using message = 'Invalid audit actor.';
  end if;

  insert into public.audit_log(
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    ip_address,
    action_date
  )
  values (
    (j->>'business_id')::integer,
    actor,
    event_action,
    tg_table_name,
    j->>tg_argv[0],
    event_action || ' ' || tg_table_name || ' #' ||
      (j->>tg_argv[0]) ||
      case
        when j ? 'status' then '. Status: ' || (j->>'status')
        when tg_table_name = 'time_entry' then
          case
            when j->>'voided_at' is not null then '. Time entry voided'
            when j->>'end_time' is null then '. Timer running'
            else '. Time entry finished'
          end
        else ''
      end,
    null,
    clock_timestamp()
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger pm_project_audit
after insert or update or delete on public.project
for each row execute function vision_private.pm_audit('project_id');

create trigger pm_task_audit
after insert or update or delete on public.task
for each row execute function vision_private.pm_audit('task_id');

create trigger pm_dependency_audit
after insert or update or delete on public.task_dependency
for each row execute function vision_private.pm_audit('dependency_id');

create trigger pm_time_audit
after insert or update or delete on public.time_entry
for each row execute function vision_private.pm_audit('time_entry_id');

-- Private read model. No client access is granted.
create view vision_private.pm_task_rows as
select
  t.*,
  p.project_name,
  p.status as project_status,
  nullif(
    concat_ws(' ', u.first_name, u.last_name),
    ''
  ) as assignee_name,

  exists (
    select 1
    from public.task_dependency d
    join public.task prerequisite
      on prerequisite.task_id = d.prerequisite_task_id
    where d.dependent_task_id = t.task_id
      and prerequisite.status <> 'done'
  ) as blocked,

  (
    t.due_date < (current_timestamp at time zone 'Africa/Johannesburg')::date
    and t.status not in ('done', 'cancelled')
  ) as overdue

from public.task t
join public.project p
  on p.project_id = t.project_id
 and p.business_id = t.business_id
left join public.system_user u
  on u.user_id = t.assigned_user_id
 and u.business_id = t.business_id;

revoke all on vision_private.pm_task_rows
from public, anon, authenticated;

revoke all on function vision_private.pm_revision()
from public, anon, authenticated;

revoke all on function vision_private.pm_audit()
from public, anon, authenticated;

commit;