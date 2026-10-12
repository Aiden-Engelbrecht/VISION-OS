begin;

-- ============================================================================
-- FIX INVITATION LISTING
-- ============================================================================
-- The invitation listing function expires old pending invitations before
-- returning data, so it must be VOLATILE rather than STABLE.
-- ============================================================================

create or replace function public.get_business_invitations()
returns jsonb
language plpgsql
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
-- REPLACE THE OLD USER DIRECTORY FUNCTION
-- ============================================================================
-- Adds:
--   - role filtering
--   - role-count chips
--   - all assigned roles per user
--   - all branch assignments per user
-- ============================================================================

drop function if exists public.get_business_members(
  integer,
  integer
);

create function public.get_business_members(
  p_limit integer default 25,
  p_offset integer default 0,
  p_role_name text default null
)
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
  v_members jsonb;
  v_role_counts jsonb;
  v_total bigint;
  v_role_name text;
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

  if p_limit is null
     or p_limit not between 1 and 100
     or p_offset is null
     or p_offset not between 0 and 1000000
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid pagination values.';
  end if;

  v_role_name := nullif(trim(coalesce(p_role_name, '')), '');

  if v_role_name is not null
     and not exists (
       select 1
       from public.role
       where role_name = v_role_name
     )
  then
    raise exception using
      errcode = 'PT400',
      message = 'Select a valid role filter.';
  end if;

  select count(*)
  into v_total
  from public.system_user as u
  where u.business_id = v_current_user.business_id
    and (
      v_role_name is null
      or exists (
        select 1
        from public.user_role as ur
        join public.role as r
          on r.role_id = ur.role_id
        where ur.user_id = u.user_id
          and r.role_name = v_role_name
      )
    );

  select coalesce(
    jsonb_agg(
      to_jsonb(member)
      order by
        lower(member.last_name),
        lower(member.first_name),
        member.user_id
    ),
    '[]'::jsonb
  )
  into v_members
  from (
    select
      u.user_id,
      u.first_name,
      u.last_name,
      u.email,
      u.is_active,

      coalesce(
        (
          select jsonb_agg(
            r.role_name
            order by r.role_name
          )
          from public.user_role as ur
          join public.role as r
            on r.role_id = ur.role_id
          where ur.user_id = u.user_id
        ),
        '[]'::jsonb
      ) as roles,

      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'branch_id', b.branch_id,
              'branch_name', b.branch_name
            )
            order by b.branch_name
          )
          from public.branch_user as bu
          join public.branch as b
            on b.branch_id = bu.branch_id
          where bu.user_id = u.user_id
            and bu.business_id = v_current_user.business_id
        ),
        '[]'::jsonb
      ) as branches

    from public.system_user as u
    where u.business_id = v_current_user.business_id
      and (
        v_role_name is null
        or exists (
          select 1
          from public.user_role as ur
          join public.role as r
            on r.role_id = ur.role_id
          where ur.user_id = u.user_id
            and r.role_name = v_role_name
        )
      )
    order by
      lower(u.last_name),
      lower(u.first_name),
      u.user_id
    limit p_limit
    offset p_offset
  ) as member;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'role_name', role_count.role_name,
        'count', role_count.member_count
      )
      order by role_count.role_name
    ),
    '[]'::jsonb
  )
  into v_role_counts
  from (
    select
      r.role_name,
      count(distinct u.user_id)::integer as member_count
    from public.role as r
    join public.user_role as ur
      on ur.role_id = r.role_id
    join public.system_user as u
      on u.user_id = ur.user_id
    where u.business_id = v_current_user.business_id
    group by r.role_id, r.role_name
    having count(distinct u.user_id) > 0
  ) as role_count;

  return jsonb_build_object(
    'business_id', v_current_user.business_id,
    'members', v_members,
    'role_counts', v_role_counts,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

revoke all on function public.get_business_members(
  integer,
  integer,
  text
)
from public, anon, authenticated;

grant execute on function public.get_business_members(
  integer,
  integer,
  text
)
to authenticated;

commit;