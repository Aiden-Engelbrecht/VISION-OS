begin;

-- BUSINESS

create table public.business (
  business_id integer generated always as identity primary key,
  business_name varchar not null
    check (length(trim(business_name)) > 0),
  registration_number varchar unique
    check (
      registration_number is null
      or length(trim(registration_number)) > 0
    ),
  industry varchar,
  email varchar,
  phone varchar,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- SYSTEM_USER
-- Supabase Auth owns passwords.
-- Each application user belongs to one business.

create table public.system_user (
  user_id integer generated always as identity primary key,
  business_id integer not null
    references public.business(business_id) on delete restrict,
  auth_user_id uuid not null unique
    references auth.users(id) on delete restrict,
  first_name varchar not null
    check (length(trim(first_name)) > 0),
  last_name varchar not null
    check (length(trim(last_name)) > 0),
  email varchar not null unique
    check (email = lower(trim(email)) and length(email) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),

  unique (business_id, user_id)
);

-- BRANCH

create table public.branch (
  branch_id integer generated always as identity primary key,
  business_id integer not null
    references public.business(business_id) on delete restrict,
  branch_name varchar not null
    check (length(trim(branch_name)) > 0),
  address varchar,
  contact_number varchar,
  is_active boolean not null default true,

  unique (business_id, branch_id)
);

-- ROLE
-- Application roles, not PostgreSQL database roles.

create table public.role (
  role_id integer generated always as identity primary key,
  role_name varchar not null unique
    check (length(trim(role_name)) > 0),
  description varchar
);

-- PERMISSION

create table public.permission (
  permission_id integer generated always as identity primary key,
  permission_code varchar not null unique
    check (length(trim(permission_code)) > 0),
  description varchar
);

-- USER_ROLE

create table public.user_role (
  user_role_id integer generated always as identity primary key,
  user_id integer not null
    references public.system_user(user_id) on delete restrict,
  role_id integer not null
    references public.role(role_id) on delete restrict,
  assigned_at timestamptz not null default now(),

  unique (user_id, role_id)
);

-- ROLE_PERMISSION

create table public.role_permission (
  role_permission_id integer generated always as identity primary key,
  role_id integer not null
    references public.role(role_id) on delete restrict,
  permission_id integer not null
    references public.permission(permission_id) on delete restrict,

  unique (role_id, permission_id)
);

-- BRANCH_USER
-- Both references must belong to the SAME business.

create table public.branch_user (
  branch_user_id integer generated always as identity primary key,
  business_id integer not null,
  branch_id integer not null,
  user_id integer not null,

  foreign key (business_id, branch_id)
    references public.branch(business_id, branch_id)
    on delete restrict,

  foreign key (business_id, user_id)
    references public.system_user(business_id, user_id)
    on delete restrict,

  unique (branch_id, user_id)
);

-- Supporting foreign-key indexes.
-- Other relevant indexes already come from unique constraints.

create index user_role_role_id_idx
  on public.user_role(role_id);

create index role_permission_permission_id_idx
  on public.role_permission(permission_id);

create index branch_user_business_branch_idx
  on public.branch_user(business_id, branch_id);

create index branch_user_business_user_idx
  on public.branch_user(business_id, user_id);

-- Initial application role definitions.
-- Creating a role does not grant it to any user.

insert into public.role (role_name, description)
values
  (
    'Business Owner',
    'Access to all supported business functions within their own business.'
  ),
  (
    'Manager',
    'Access to business functions according to assigned permissions.'
  ),
  (
    'Operations Staff',
    'Restricted access to assigned operational work.'
  );

-- Enable RLS immediately.
-- No client access is opened in this foundation migration.

alter table public.business enable row level security;
alter table public.system_user enable row level security;
alter table public.branch enable row level security;
alter table public.role enable row level security;
alter table public.permission enable row level security;
alter table public.user_role enable row level security;
alter table public.role_permission enable row level security;
alter table public.branch_user enable row level security;

revoke all privileges on table
  public.business,
  public.system_user,
  public.branch,
  public.role,
  public.permission,
  public.user_role,
  public.role_permission,
  public.branch_user
from public, anon, authenticated;

commit;