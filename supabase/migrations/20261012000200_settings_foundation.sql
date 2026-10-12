begin;

alter table public.business
  add column if not exists vat_number varchar,
  add column if not exists address varchar,
  add column if not exists timezone varchar
    not null default 'Africa/Johannesburg',
  add column if not exists currency varchar
    not null default 'ZAR';

alter table public.business
  drop constraint if exists business_vat_number_check;

alter table public.business
  add constraint business_vat_number_check
  check (
    vat_number is null
    or length(trim(vat_number)) between 1 and 50
  );

alter table public.business
  drop constraint if exists business_address_check;

alter table public.business
  add constraint business_address_check
  check (
    address is null
    or length(trim(address)) between 1 and 500
  );

alter table public.business
  drop constraint if exists business_timezone_check;

alter table public.business
  add constraint business_timezone_check
  check (timezone = 'Africa/Johannesburg');

alter table public.business
  drop constraint if exists business_currency_check;

alter table public.business
  add constraint business_currency_check
  check (currency = 'ZAR');

alter table public.branch
  add column if not exists email varchar;

alter table public.branch
  drop constraint if exists branch_email_check;

alter table public.branch
  add constraint branch_email_check
  check (
    email is null
    or (
      email = lower(trim(email))
      and length(email) between 3 and 254
      and email like '%_@_%._%'
    )
  );

insert into public.permission (
  permission_code,
  description
)
values
  (
    'settings.business.manage',
    'Update the business profile and organisation details.'
  ),
  (
    'settings.branches.manage',
    'Create, update, activate and deactivate business branches.'
  )
on conflict (permission_code)
do update set description = excluded.description;

insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name = 'Business Owner'
  and p.permission_code in (
    'settings.business.manage',
    'settings.branches.manage'
  )
on conflict (role_id, permission_id)
do nothing;

insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name = 'Manager'
  and p.permission_code = 'settings.branches.manage'
on conflict (role_id, permission_id)
do nothing;

create table if not exists public.notification_preference (
  user_id integer primary key,
  business_id integer not null,

  in_app_enabled boolean not null default true,
  compliance_enabled boolean not null default true,
  actions_enabled boolean not null default true,
  projects_enabled boolean not null default true,
  finance_enabled boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  foreign key (business_id, user_id)
    references public.system_user(business_id, user_id)
    on delete cascade
);

create index if not exists notification_preference_business_idx
  on public.notification_preference(business_id);

alter table public.notification_preference
  enable row level security;

revoke all privileges
on table public.notification_preference
from public, anon, authenticated;

create or replace function
vision_private.settings_current_user()
returns public.system_user
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_auth_user_id uuid;
  v_system_user public.system_user%rowtype;
  v_business_active boolean;
begin
  v_auth_user_id := auth.uid();

  if v_auth_user_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select su.*
  into v_system_user
  from public.system_user as su
  where su.auth_user_id = v_auth_user_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  if not v_system_user.is_active then
    raise exception using
      errcode = 'PT403',
      message = 'Your business access is disabled.';
  end if;

  select b.is_active
  into v_business_active
  from public.business as b
  where b.business_id = v_system_user.business_id;

  if v_business_active is distinct from true then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  return v_system_user;
end;
$$;

create or replace function
vision_private.settings_has_permission(
  p_user_id integer,
  p_permission_code text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = p_user_id
      and p.permission_code = p_permission_code
  );
$$;

create or replace function
vision_private.touch_notification_preference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists notification_preference_updated_at
on public.notification_preference;

create trigger notification_preference_updated_at
before update
on public.notification_preference
for each row
execute function
vision_private.touch_notification_preference();

create or replace function
vision_private.apply_notification_preference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preference public.notification_preference%rowtype;
  v_category_enabled boolean;
begin
  if new.severity = 'critical' then
    return new;
  end if;

  select np.*
  into v_preference
  from public.notification_preference as np
  where np.user_id = new.user_id
    and np.business_id = new.business_id;

  if not found then
    return new;
  end if;

  if not v_preference.in_app_enabled then
    return null;
  end if;

  v_category_enabled :=
    case new.category
      when 'compliance'
        then v_preference.compliance_enabled
      when 'actions'
        then v_preference.actions_enabled
      when 'projects'
        then v_preference.projects_enabled
      when 'finance'
        then v_preference.finance_enabled
      else true
    end;

  if not v_category_enabled then
    return null;
  end if;

  return new;
end;
$$;

drop trigger if exists notification_preference_filter
on public.notification;

create trigger notification_preference_filter
before insert
on public.notification
for each row
execute function
vision_private.apply_notification_preference();

create or replace function public.get_settings_workspace()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_business public.business%rowtype;
  v_branches jsonb;
  v_preferences jsonb;
  v_can_manage_business boolean;
  v_can_manage_branches boolean;
  v_can_view_users boolean;
  v_can_view_audit boolean;
begin
  v_current_user :=
    vision_private.settings_current_user();

  select b.*
  into v_business
  from public.business as b
  where b.business_id = v_current_user.business_id;

  if not found then
    raise exception using
      errcode = 'PT500',
      message = 'Business record is missing.';
  end if;

  v_can_manage_business :=
    vision_private.settings_has_permission(
      v_current_user.user_id,
      'settings.business.manage'
    );

  v_can_manage_branches :=
    vision_private.settings_has_permission(
      v_current_user.user_id,
      'settings.branches.manage'
    );

  v_can_view_users :=
    vision_private.settings_has_permission(
      v_current_user.user_id,
      'users.read'
    );

  v_can_view_audit :=
    vision_private.settings_has_permission(
      v_current_user.user_id,
      'audit.read'
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'branch_id', b.branch_id,
        'branch_name', b.branch_name,
        'address', b.address,
        'contact_number', b.contact_number,
        'email', b.email,
        'is_active', b.is_active
      )
      order by
        b.is_active desc,
        lower(b.branch_name),
        b.branch_id
    ),
    '[]'::jsonb
  )
  into v_branches
  from public.branch as b
  where b.business_id = v_current_user.business_id;

  select jsonb_build_object(
    'in_app_enabled',
    coalesce(np.in_app_enabled, true),

    'compliance_enabled',
    coalesce(np.compliance_enabled, true),

    'actions_enabled',
    coalesce(np.actions_enabled, true),

    'projects_enabled',
    coalesce(np.projects_enabled, true),

    'finance_enabled',
    coalesce(np.finance_enabled, true)
  )
  into v_preferences
  from (
    select 1
  ) as defaults
  left join public.notification_preference as np
    on np.user_id = v_current_user.user_id
   and np.business_id = v_current_user.business_id;

  return jsonb_build_object(
    'business',
    jsonb_build_object(
      'business_id', v_business.business_id,
      'business_name', v_business.business_name,
      'registration_number', v_business.registration_number,
      'vat_number', v_business.vat_number,
      'industry', v_business.industry,
      'email', v_business.email,
      'phone', v_business.phone,
      'address', v_business.address,
      'timezone', v_business.timezone,
      'currency', v_business.currency
    ),

    'current_user',
    jsonb_build_object(
      'user_id', v_current_user.user_id,
      'first_name', v_current_user.first_name,
      'last_name', v_current_user.last_name,
      'email', v_current_user.email
    ),

    'branches', v_branches,
    'notification_preferences', v_preferences,

    'access',
    jsonb_build_object(
      'can_manage_business', v_can_manage_business,
      'can_manage_branches', v_can_manage_branches,
      'can_view_users', v_can_view_users,
      'can_view_audit', v_can_view_audit
    )
  );
end;
$$;

create or replace function public.update_business_settings(
  p_business_name text,
  p_registration_number text default null,
  p_vat_number text default null,
  p_industry text default null,
  p_email text default null,
  p_phone text default null,
  p_address text default null,
  p_timezone text default 'Africa/Johannesburg',
  p_currency text default 'ZAR'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_business public.business%rowtype;

  v_business_name text;
  v_registration_number text;
  v_vat_number text;
  v_industry text;
  v_email text;
  v_phone text;
  v_address text;
  v_timezone text;
  v_currency text;
begin
  v_current_user :=
    vision_private.settings_current_user();

  if not vision_private.settings_has_permission(
    v_current_user.user_id,
    'settings.business.manage'
  ) then
    raise exception using
      errcode = 'PT403',
      message =
        'You do not have permission to update the business profile.';
  end if;

  v_business_name := nullif(trim(p_business_name), '');
  v_registration_number :=
    nullif(trim(p_registration_number), '');
  v_vat_number := nullif(trim(p_vat_number), '');
  v_industry := nullif(trim(p_industry), '');
  v_email := nullif(lower(trim(p_email)), '');
  v_phone := nullif(trim(p_phone), '');
  v_address := nullif(trim(p_address), '');
  v_timezone := nullif(trim(p_timezone), '');
  v_currency := nullif(upper(trim(p_currency)), '');

  if v_business_name is null
     or length(v_business_name) > 200 then
    raise exception using
      errcode = 'PT400',
      message =
        'Business name is required and must not exceed 200 characters.';
  end if;

  if v_registration_number is not null
     and length(v_registration_number) > 100 then
    raise exception using
      errcode = 'PT400',
      message =
        'Registration number must not exceed 100 characters.';
  end if;

  if v_vat_number is not null
     and length(v_vat_number) > 50 then
    raise exception using
      errcode = 'PT400',
      message = 'VAT number must not exceed 50 characters.';
  end if;

  if v_industry is not null
     and length(v_industry) > 150 then
    raise exception using
      errcode = 'PT400',
      message = 'Industry must not exceed 150 characters.';
  end if;

  if v_email is not null
     and (
       length(v_email) > 254
       or v_email not like '%_@_%._%'
     ) then
    raise exception using
      errcode = 'PT400',
      message = 'Provide a valid business email address.';
  end if;

  if v_phone is not null
     and length(v_phone) > 50 then
    raise exception using
      errcode = 'PT400',
      message =
        'Phone number must not exceed 50 characters.';
  end if;

  if v_address is not null
     and length(v_address) > 500 then
    raise exception using
      errcode = 'PT400',
      message = 'Address must not exceed 500 characters.';
  end if;

  if v_timezone <> 'Africa/Johannesburg' then
    raise exception using
      errcode = 'PT400',
      message =
        'Africa/Johannesburg is currently the supported timezone.';
  end if;

  if v_currency <> 'ZAR' then
    raise exception using
      errcode = 'PT400',
      message =
        'ZAR is currently the supported currency.';
  end if;

  update public.business
  set
    business_name = v_business_name,
    registration_number = v_registration_number,
    vat_number = v_vat_number,
    industry = v_industry,
    email = v_email,
    phone = v_phone,
    address = v_address,
    timezone = v_timezone,
    currency = v_currency
  where business_id = v_current_user.business_id
  returning *
  into v_business;

  return jsonb_build_object(
    'business_id', v_business.business_id,
    'business_name', v_business.business_name,
    'registration_number', v_business.registration_number,
    'vat_number', v_business.vat_number,
    'industry', v_business.industry,
    'email', v_business.email,
    'phone', v_business.phone,
    'address', v_business.address,
    'timezone', v_business.timezone,
    'currency', v_business.currency
  );
exception
  when unique_violation then
    raise exception using
      errcode = 'PT409',
      message = 'That registration number is already in use.';
end;
$$;

create or replace function public.create_business_branch(
  p_branch_name text,
  p_address text default null,
  p_contact_number text default null,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_branch public.branch%rowtype;
  v_branch_name text;
  v_address text;
  v_contact_number text;
  v_email text;
begin
  v_current_user :=
    vision_private.settings_current_user();

  if not vision_private.settings_has_permission(
    v_current_user.user_id,
    'settings.branches.manage'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to create branches.';
  end if;

  v_branch_name := nullif(trim(p_branch_name), '');
  v_address := nullif(trim(p_address), '');
  v_contact_number := nullif(trim(p_contact_number), '');
  v_email := nullif(lower(trim(p_email)), '');

  if v_branch_name is null
     or length(v_branch_name) > 150 then
    raise exception using
      errcode = 'PT400',
      message =
        'Branch name is required and must not exceed 150 characters.';
  end if;

  if v_address is not null
     and length(v_address) > 500 then
    raise exception using
      errcode = 'PT400',
      message =
        'Branch address must not exceed 500 characters.';
  end if;

  if v_contact_number is not null
     and length(v_contact_number) > 50 then
    raise exception using
      errcode = 'PT400',
      message =
        'Contact number must not exceed 50 characters.';
  end if;

  if v_email is not null
     and (
       length(v_email) > 254
       or v_email not like '%_@_%._%'
     ) then
    raise exception using
      errcode = 'PT400',
      message = 'Provide a valid branch email address.';
  end if;

  if exists (
    select 1
    from public.branch as b
    where b.business_id = v_current_user.business_id
      and lower(trim(b.branch_name)) =
        lower(v_branch_name)
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'A branch with this name already exists.';
  end if;

  insert into public.branch (
    business_id,
    branch_name,
    address,
    contact_number,
    email,
    is_active
  )
  values (
    v_current_user.business_id,
    v_branch_name,
    v_address,
    v_contact_number,
    v_email,
    true
  )
  returning *
  into v_branch;

  return jsonb_build_object(
    'branch_id', v_branch.branch_id,
    'branch_name', v_branch.branch_name,
    'address', v_branch.address,
    'contact_number', v_branch.contact_number,
    'email', v_branch.email,
    'is_active', v_branch.is_active
  );
end;
$$;

create or replace function public.update_business_branch(
  p_branch_id integer,
  p_branch_name text,
  p_address text default null,
  p_contact_number text default null,
  p_email text default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_existing_branch public.branch%rowtype;
  v_branch public.branch%rowtype;
  v_branch_name text;
  v_address text;
  v_contact_number text;
  v_email text;
  v_active_branch_count integer;
begin
  v_current_user :=
    vision_private.settings_current_user();

  if not vision_private.settings_has_permission(
    v_current_user.user_id,
    'settings.branches.manage'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to update branches.';
  end if;

  if p_branch_id is null or p_branch_id < 1 then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid branch.';
  end if;

  select b.*
  into v_existing_branch
  from public.branch as b
  where b.branch_id = p_branch_id
    and b.business_id = v_current_user.business_id;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Branch not found.';
  end if;

  v_branch_name := nullif(trim(p_branch_name), '');
  v_address := nullif(trim(p_address), '');
  v_contact_number := nullif(trim(p_contact_number), '');
  v_email := nullif(lower(trim(p_email)), '');

  if v_branch_name is null
     or length(v_branch_name) > 150 then
    raise exception using
      errcode = 'PT400',
      message =
        'Branch name is required and must not exceed 150 characters.';
  end if;

  if exists (
    select 1
    from public.branch as b
    where b.business_id = v_current_user.business_id
      and b.branch_id <> p_branch_id
      and lower(trim(b.branch_name)) =
        lower(v_branch_name)
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'A branch with this name already exists.';
  end if;

  if v_existing_branch.is_active
     and p_is_active is false then
    select count(*)
    into v_active_branch_count
    from public.branch as b
    where b.business_id = v_current_user.business_id
      and b.is_active;

    if v_active_branch_count <= 1 then
      raise exception using
        errcode = 'PT409',
        message =
          'The business must have at least one active branch.';
    end if;
  end if;

  update public.branch
  set
    branch_name = v_branch_name,
    address = v_address,
    contact_number = v_contact_number,
    email = v_email,
    is_active = p_is_active
  where branch_id = p_branch_id
    and business_id = v_current_user.business_id
  returning *
  into v_branch;

  return jsonb_build_object(
    'branch_id', v_branch.branch_id,
    'branch_name', v_branch.branch_name,
    'address', v_branch.address,
    'contact_number', v_branch.contact_number,
    'email', v_branch.email,
    'is_active', v_branch.is_active
  );
end;
$$;

create or replace function
public.update_notification_preferences(
  p_in_app_enabled boolean,
  p_compliance_enabled boolean,
  p_actions_enabled boolean,
  p_projects_enabled boolean,
  p_finance_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user public.system_user%rowtype;
  v_preference public.notification_preference%rowtype;
begin
  v_current_user :=
    vision_private.settings_current_user();

  if p_in_app_enabled is null
     or p_compliance_enabled is null
     or p_actions_enabled is null
     or p_projects_enabled is null
     or p_finance_enabled is null then
    raise exception using
      errcode = 'PT400',
      message =
        'Every notification preference must have a value.';
  end if;

  insert into public.notification_preference (
    user_id,
    business_id,
    in_app_enabled,
    compliance_enabled,
    actions_enabled,
    projects_enabled,
    finance_enabled
  )
  values (
    v_current_user.user_id,
    v_current_user.business_id,
    p_in_app_enabled,
    p_compliance_enabled,
    p_actions_enabled,
    p_projects_enabled,
    p_finance_enabled
  )
  on conflict (user_id)
  do update
  set
    in_app_enabled = excluded.in_app_enabled,
    compliance_enabled = excluded.compliance_enabled,
    actions_enabled = excluded.actions_enabled,
    projects_enabled = excluded.projects_enabled,
    finance_enabled = excluded.finance_enabled,
    updated_at = clock_timestamp()
  where public.notification_preference.business_id =
    v_current_user.business_id
  returning *
  into v_preference;

  if not found then
    raise exception using
      errcode = 'PT403',
      message =
        'Notification preferences belong to another business.';
  end if;

  return jsonb_build_object(
    'in_app_enabled', v_preference.in_app_enabled,
    'compliance_enabled', v_preference.compliance_enabled,
    'actions_enabled', v_preference.actions_enabled,
    'projects_enabled', v_preference.projects_enabled,
    'finance_enabled', v_preference.finance_enabled
  );
end;
$$;

revoke all
on function vision_private.settings_current_user()
from public, anon, authenticated;

revoke all
on function vision_private.settings_has_permission(
  integer,
  text
)
from public, anon, authenticated;

revoke all
on function vision_private.touch_notification_preference()
from public, anon, authenticated;

revoke all
on function vision_private.apply_notification_preference()
from public, anon, authenticated;

revoke all
on function public.get_settings_workspace()
from public, anon, authenticated;

revoke all
on function public.update_business_settings(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text
)
from public, anon, authenticated;

revoke all
on function public.create_business_branch(
  text,
  text,
  text,
  text
)
from public, anon, authenticated;

revoke all
on function public.update_business_branch(
  integer,
  text,
  text,
  text,
  text,
  boolean
)
from public, anon, authenticated;

revoke all
on function public.update_notification_preferences(
  boolean,
  boolean,
  boolean,
  boolean,
  boolean
)
from public, anon, authenticated;

grant execute
on function public.get_settings_workspace()
to authenticated;

grant execute
on function public.update_business_settings(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text
)
to authenticated;

grant execute
on function public.create_business_branch(
  text,
  text,
  text,
  text
)
to authenticated;

grant execute
on function public.update_business_branch(
  integer,
  text,
  text,
  text,
  text,
  boolean
)
to authenticated;

grant execute
on function public.update_notification_preferences(
  boolean,
  boolean,
  boolean,
  boolean,
  boolean
)
to authenticated;

commit;