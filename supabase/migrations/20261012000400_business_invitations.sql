begin;

-- ============================================================================
-- BUSINESS INVITATIONS
-- ============================================================================
-- VISION-OS currently supports one business per application user.
--
-- An invitation is created before the recipient becomes a system_user.
-- Once the recipient accepts it, they are linked to the inviting business,
-- assigned the selected role, and assigned to the selected branches.
-- ============================================================================

create table public.business_invitation (
  invitation_id integer generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  invited_by_user_id integer not null
    references public.system_user(user_id)
    on delete restrict,

  email varchar not null
    check (
      email = lower(trim(email))
      and length(trim(email)) > 0
    ),

  role_id integer not null
    references public.role(role_id)
    on delete restrict,

  status varchar not null default 'pending'
    check (
      status in (
        'pending',
        'accepted',
        'revoked',
        'expired'
      )
    ),

  expires_at timestamptz not null
    default (now() + interval '7 days'),

  accepted_at timestamptz,

  accepted_by_auth_user_id uuid
    references auth.users(id)
    on delete restrict,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  check (
    (
      status = 'accepted'
      and accepted_at is not null
      and accepted_by_auth_user_id is not null
    )
    or (
      status <> 'accepted'
      and accepted_at is null
      and accepted_by_auth_user_id is null
    )
  )
);

create table public.business_invitation_branch (
  invitation_branch_id integer generated always as identity primary key,

  invitation_id integer not null
    references public.business_invitation(invitation_id)
    on delete cascade,

  branch_id integer not null
    references public.branch(branch_id)
    on delete restrict,

  unique (invitation_id, branch_id)
);

create index business_invitation_business_status_idx
  on public.business_invitation(
    business_id,
    status,
    created_at desc
  );

create index business_invitation_email_status_idx
  on public.business_invitation(
    email,
    status,
    expires_at
  );

create index business_invitation_invited_by_idx
  on public.business_invitation(invited_by_user_id);

create index business_invitation_branch_invitation_idx
  on public.business_invitation_branch(invitation_id);

-- A business may have only one live pending invitation per email address.
create unique index business_invitation_pending_email_idx
  on public.business_invitation(business_id, email)
  where status = 'pending';

alter table public.business_invitation
  enable row level security;

alter table public.business_invitation_branch
  enable row level security;

revoke all privileges on table
  public.business_invitation,
  public.business_invitation_branch
from public, anon, authenticated;


-- ============================================================================
-- PERMISSIONS
-- ============================================================================

insert into public.permission (
  permission_code,
  description
)
values (
  'users.invite',
  'Invite employees to the current business.'
)
on conflict (permission_code) do nothing;

-- Both Owners and Managers can open the Users directory and send invitations.
--
-- The database functions below apply the stricter rule:
--   - Owners may invite Managers and Operations Staff.
--   - Managers may invite Operations Staff only.
insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in (
  'Business Owner',
  'Manager'
)
and p.permission_code = 'users.invite'
on conflict (role_id, permission_id) do nothing;


-- ============================================================================
-- CREATE INVITATION
-- ============================================================================

create function public.create_business_invitation(
  p_email text,
  p_role_name text,
  p_branch_ids integer[] default '{}'::integer[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_business_active boolean;
  v_email text;
  v_role_id integer;
  v_invitation_id integer;
  v_expires_at timestamptz;
  v_is_owner boolean;
  v_is_manager boolean;
  v_branch_ids integer[];
  v_valid_branch_count integer;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id = v_current_user.business_id;

  if not v_current_user.is_active
     or v_business_active is distinct from true
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  if not exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_current_user.user_id
      and p.permission_code = 'users.invite'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to invite users.';
  end if;

  select exists (
    select 1
    from public.user_role as ur
    join public.role as r
      on r.role_id = ur.role_id
    where ur.user_id = v_current_user.user_id
      and r.role_name = 'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role as ur
    join public.role as r
      on r.role_id = ur.role_id
    where ur.user_id = v_current_user.user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  v_email := lower(trim(coalesce(p_email, '')));

  if v_email = ''
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  then
    raise exception using
      errcode = 'PT400',
      message = 'Provide a valid email address.';
  end if;

  if v_email = v_current_user.email then
    raise exception using
      errcode = 'PT400',
      message = 'You cannot invite your own email address.';
  end if;

  if exists (
    select 1
    from public.system_user
    where email = v_email
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'This email already belongs to a VISION-OS user.';
  end if;

  select role_id
  into v_role_id
  from public.role
  where role_name = trim(coalesce(p_role_name, ''));

  if v_role_id is null then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid role.';
  end if;

  -- Owners may invite Managers or Operations Staff.
  if v_is_owner
     and p_role_name not in ('Manager', 'Operations Staff')
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business Owners may invite Managers or Operations Staff.';
  end if;

  -- Managers may invite Operations Staff only.
  if not v_is_owner
     and v_is_manager
     and p_role_name <> 'Operations Staff'
  then
    raise exception using
      errcode = 'PT403',
      message = 'Managers may invite Operations Staff only.';
  end if;

  -- No other role may create invitations, even if a bad permission mapping
  -- is accidentally added later.
  if not v_is_owner and not v_is_manager then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to invite users.';
  end if;

  v_branch_ids := coalesce(p_branch_ids, '{}'::integer[]);

  if cardinality(v_branch_ids) <> (
    select count(distinct branch_id)
    from unnest(v_branch_ids) as requested(branch_id)
  ) then
    raise exception using
      errcode = 'PT400',
      message = 'Each branch may be selected only once.';
  end if;

  select count(*)
  into v_valid_branch_count
  from public.branch
  where business_id = v_current_user.business_id
    and is_active = true
    and branch_id = any(v_branch_ids);

  if v_valid_branch_count <> cardinality(v_branch_ids) then
    raise exception using
      errcode = 'PT400',
      message = 'Select active branches from your business only.';
  end if;

  -- Convert old pending invitations to expired before checking for a new one.
  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id = v_current_user.business_id
    and email = v_email
    and status = 'pending'
    and expires_at <= now();

  if exists (
    select 1
    from public.business_invitation
    where business_id = v_current_user.business_id
      and email = v_email
      and status = 'pending'
      and expires_at > now()
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'A pending invitation already exists for this email address.';
  end if;

  insert into public.business_invitation (
    business_id,
    invited_by_user_id,
    email,
    role_id
  )
  values (
    v_current_user.business_id,
    v_current_user.user_id,
    v_email,
    v_role_id
  )
  returning
    invitation_id,
    expires_at
  into
    v_invitation_id,
    v_expires_at;

  insert into public.business_invitation_branch (
    invitation_id,
    branch_id
  )
  select
    v_invitation_id,
    requested.branch_id
  from unnest(v_branch_ids) as requested(branch_id);

  return jsonb_build_object(
    'invitation', jsonb_build_object(
      'invitation_id', v_invitation_id,
      'email', v_email,
      'role_name', trim(p_role_name),
      'status', 'pending',
      'expires_at', v_expires_at
    )
  );
end;
$$;

revoke all on function public.create_business_invitation(
  text,
  text,
  integer[]
)
from public, anon, authenticated;

grant execute on function public.create_business_invitation(
  text,
  text,
  integer[]
)
to authenticated;


-- ============================================================================
-- LIST INVITATIONS
-- ============================================================================

create function public.get_business_invitations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_business_active boolean;
  v_invitations jsonb;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id = v_current_user.business_id;

  if not v_current_user.is_active
     or v_business_active is distinct from true
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  if not exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_current_user.user_id
      and p.permission_code = 'users.read'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to view business users.';
  end if;

  -- Keep status accurate even when no page has been opened for several days.
  update public.business_invitation
  set
    status = 'expired',
    updated_at = now()
  where business_id = v_current_user.business_id
    and status = 'pending'
    and expires_at <= now();

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'invitation_id', i.invitation_id,
        'email', i.email,
        'role_name', r.role_name,
        'status', i.status,
        'expires_at', i.expires_at,
        'created_at', i.created_at,
        'invited_by', jsonb_build_object(
          'user_id', invited_by.user_id,
          'first_name', invited_by.first_name,
          'last_name', invited_by.last_name
        ),
        'branches', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'branch_id', b.branch_id,
                'branch_name', b.branch_name
              )
              order by b.branch_name
            )
            from public.business_invitation_branch as ib
            join public.branch as b
              on b.branch_id = ib.branch_id
            where ib.invitation_id = i.invitation_id
          ),
          '[]'::jsonb
        )
      )
      order by
        case when i.status = 'pending' then 0 else 1 end,
        i.created_at desc
    ),
    '[]'::jsonb
  )
  into v_invitations
  from public.business_invitation as i
  join public.role as r
    on r.role_id = i.role_id
  join public.system_user as invited_by
    on invited_by.user_id = i.invited_by_user_id
  where i.business_id = v_current_user.business_id;

  return jsonb_build_object(
    'invitations',
    v_invitations
  );
end;
$$;

revoke all on function public.get_business_invitations()
from public, anon, authenticated;

grant execute on function public.get_business_invitations()
to authenticated;


-- ============================================================================
-- REVOKE INVITATION
-- ============================================================================

create function public.revoke_business_invitation(
  p_invitation_id integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_current_user public.system_user%rowtype;
  v_business_active boolean;
  v_invitation public.business_invitation%rowtype;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in to continue.';
  end if;

  select *
  into v_current_user
  from public.system_user
  where auth_user_id = v_auth_id;

  if not found then
    raise exception using
      errcode = 'PT403',
      message = 'Complete business onboarding first.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id = v_current_user.business_id;

  if not v_current_user.is_active
     or v_business_active is distinct from true
  then
    raise exception using
      errcode = 'PT403',
      message = 'Business access is disabled.';
  end if;

  if not exists (
    select 1
    from public.user_role as ur
    join public.role_permission as rp
      on rp.role_id = ur.role_id
    join public.permission as p
      on p.permission_id = rp.permission_id
    where ur.user_id = v_current_user.user_id
      and p.permission_code = 'users.invite'
  ) then
    raise exception using
      errcode = 'PT403',
      message = 'You do not have permission to revoke invitations.';
  end if;

  select *
  into v_invitation
  from public.business_invitation
  where invitation_id = p_invitation_id
    and business_id = v_current_user.business_id
  for update;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Invitation not found.';
  end if;

  if v_invitation.status <> 'pending' then
    raise exception using
      errcode = 'PT409',
      message = 'Only pending invitations can be revoked.';
  end if;

  update public.business_invitation
  set
    status = 'revoked',
    updated_at = now()
  where invitation_id = v_invitation.invitation_id;

  return jsonb_build_object(
    'invitation_id',
    v_invitation.invitation_id,
    'status',
    'revoked'
  );
end;
$$;

revoke all on function public.revoke_business_invitation(integer)
from public, anon, authenticated;

grant execute on function public.revoke_business_invitation(integer)
to authenticated;


-- ============================================================================
-- ACCEPT INVITATION
-- ============================================================================
-- This creates the actual system_user only after the recipient has signed in
-- through Supabase Auth and entered their own first and last name.
-- ============================================================================

create function public.accept_business_invitation(
  p_invitation_id integer,
  p_first_name text,
  p_last_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_id uuid;
  v_email text;
  v_invitation public.business_invitation%rowtype;
  v_business_active boolean;
  v_user_id integer;
begin
  v_auth_id := auth.uid();

  if v_auth_id is null then
    raise exception using
      errcode = 'PT401',
      message = 'Sign in through your invitation email first.';
  end if;

  if p_first_name is null
     or length(trim(p_first_name)) not between 1 and 100
     or p_last_name is null
     or length(trim(p_last_name)) not between 1 and 100
  then
    raise exception using
      errcode = 'PT400',
      message = 'Provide your first and last name.';
  end if;

  select lower(trim(email))
  into v_email
  from auth.users
  where id = v_auth_id
    and email_confirmed_at is not null;

  if v_email is null or v_email = '' then
    raise exception using
      errcode = 'PT403',
      message = 'Confirm your email before accepting this invitation.';
  end if;

  if exists (
    select 1
    from public.system_user
    where auth_user_id = v_auth_id
       or email = v_email
  ) then
    raise exception using
      errcode = 'PT409',
      message = 'This VISION-OS account already belongs to a business.';
  end if;

  select *
  into v_invitation
  from public.business_invitation
  where invitation_id = p_invitation_id
    and email = v_email
  for update;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'This invitation was not found for your email address.';
  end if;

  if v_invitation.status <> 'pending' then
    raise exception using
      errcode = 'PT409',
      message = 'This invitation is no longer available.';
  end if;

  if v_invitation.expires_at <= now() then
    update public.business_invitation
    set
      status = 'expired',
      updated_at = now()
    where invitation_id = v_invitation.invitation_id;

    raise exception using
      errcode = 'PT410',
      message = 'This invitation has expired. Ask the business to send a new invitation.';
  end if;

  select is_active
  into v_business_active
  from public.business
  where business_id = v_invitation.business_id;

  if v_business_active is distinct from true then
    raise exception using
      errcode = 'PT403',
      message = 'This business is no longer accepting invitations.';
  end if;

  insert into public.system_user (
    business_id,
    auth_user_id,
    first_name,
    last_name,
    email
  )
  values (
    v_invitation.business_id,
    v_auth_id,
    trim(p_first_name),
    trim(p_last_name),
    v_email
  )
  returning user_id into v_user_id;

  insert into public.user_role (
    user_id,
    role_id
  )
  values (
    v_user_id,
    v_invitation.role_id
  );

  insert into public.branch_user (
    business_id,
    branch_id,
    user_id
  )
  select
    v_invitation.business_id,
    ib.branch_id,
    v_user_id
  from public.business_invitation_branch as ib
  where ib.invitation_id = v_invitation.invitation_id;

  update public.business_invitation
  set
    status = 'accepted',
    accepted_at = now(),
    accepted_by_auth_user_id = v_auth_id,
    updated_at = now()
  where invitation_id = v_invitation.invitation_id;

  return jsonb_build_object(
    'business_id',
    v_invitation.business_id,
    'user_id',
    v_user_id,
    'invitation_id',
    v_invitation.invitation_id
  );
end;
$$;

revoke all on function public.accept_business_invitation(
  integer,
  text,
  text
)
from public, anon, authenticated;

grant execute on function public.accept_business_invitation(
  integer,
  text,
  text
)
to authenticated;

commit;