begin;

create table public.compliance_framework (
  framework_id integer generated always as identity primary key,
  business_id integer not null
    references public.business(business_id) on delete restrict,
  framework_name varchar(200) not null
    check (length(trim(framework_name)) > 0),
  authority varchar(200),
  description text
    check (description is null or length(description) <= 10000),
  is_active boolean not null default true
);

create table public.compliance_requirement (
  requirement_id integer generated always as identity primary key,
  framework_id integer not null
    references public.compliance_framework(framework_id)
    on delete restrict,
  requirement_title varchar(200) not null
    check (length(trim(requirement_title)) > 0),
  description text
    check (description is null or length(description) <= 10000),
  frequency varchar(50),
  next_due_date date
    check (
      next_due_date is null
      or next_due_date between date '1900-01-01' and date '9999-12-31'
    ),
  priority varchar not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'critical'))
);

create index compliance_framework_business_idx
  on public.compliance_framework(business_id, framework_id);

create index compliance_requirement_framework_idx
  on public.compliance_requirement(framework_id, requirement_id);

alter table public.compliance_framework enable row level security;
alter table public.compliance_requirement enable row level security;

revoke all privileges on table
  public.compliance_framework,
  public.compliance_requirement
from public, anon, authenticated;

do $$
begin
  if (
    select count(*)
    from public.role
    where role_name in ('Business Owner', 'Manager')
  ) <> 2 then
    raise exception 'Business Owner or Manager role is missing.';
  end if;
end;
$$;

insert into public.permission (permission_code, description)
values
  (
    'compliance.frameworks.read',
    'View frameworks and requirements within your own business.'
  ),
  (
    'compliance.frameworks.manage',
    'Create frameworks and requirements within your own business.'
  )
on conflict (permission_code) do nothing;

insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in ('Business Owner', 'Manager')
  and p.permission_code in (
    'compliance.frameworks.read',
    'compliance.frameworks.manage'
  )
on conflict (role_id, permission_id) do nothing;

commit;