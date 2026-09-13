begin;

-- Verify prerequisites before making changes.
do $$
begin
  if to_regclass('public.compliance_requirement') is null then
    raise exception 'Apply the compliance foundation migration first.';
  end if;

  if to_regprocedure(
    'public.require_compliance_business(text)'
  ) is null then
    raise exception 'Apply the compliance functions migration first.';
  end if;

  if (
    select count(*)
    from public.role
    where role_name in ('Business Owner', 'Manager')
  ) <> 2 then
    raise exception 'Required role definitions are missing.';
  end if;
end;
$$;

create table public.compliance_check (
  check_id integer generated always as identity primary key,

  requirement_id integer not null
    references public.compliance_requirement(requirement_id)
    on delete restrict,

  performed_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  performed_at timestamptz not null default clock_timestamp(),

  compliance_status varchar(30) not null,

  compliance_score numeric(5, 2) not null,

  findings text not null,

  constraint compliance_check_status_valid check (
    compliance_status in (
      'compliant',
      'partially_compliant',
      'non_compliant'
    )
  ),

  constraint compliance_check_findings_valid check (
    char_length(btrim(findings)) between 1 and 10000
  ),

  constraint compliance_check_score_matches_status check (
    (compliance_status = 'compliant' and compliance_score = 100)
    or
    (
      compliance_status = 'partially_compliant'
      and compliance_score = 50
    )
    or
    (compliance_status = 'non_compliant' and compliance_score = 0)
  )
);

create index compliance_check_requirement_history_idx
  on public.compliance_check (
    requirement_id,
    performed_at desc,
    check_id desc
  );

create index compliance_check_performed_by_idx
  on public.compliance_check (performed_by);

alter table public.compliance_check enable row level security;

revoke all on table public.compliance_check
  from public, anon, authenticated;

revoke all on sequence public.compliance_check_check_id_seq
  from public, anon, authenticated;

insert into public.permission (
  permission_code,
  description
)
values
  (
    'compliance.checks.read',
    'Read compliance assessment history for the current business.'
  ),
  (
    'compliance.checks.run',
    'Record manual compliance assessments for the current business.'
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
  and p.permission_code in (
    'compliance.checks.read',
    'compliance.checks.run'
  )
on conflict (role_id, permission_id) do nothing;


-- Record a manual assessment.
create function public.record_compliance_check(
  p_requirement_id integer,
  p_compliance_status text,
  p_findings text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
  v_framework_active boolean;
  v_score numeric(5, 2);
  v_check public.compliance_check%rowtype;
begin
  v_business_id :=
    public.require_compliance_business('compliance.checks.run');

  if p_requirement_id is null or p_requirement_id < 1 then
    raise sqlstate 'PT400'
      using message = 'A valid requirement ID is required.';
  end if;

  -- Check ownership through requirement -> framework -> business.
  -- Lock the framework and requirement for this write transaction.
  select f.is_active
  into v_framework_active
  from public.compliance_requirement as r
  join public.compliance_framework as f
    on f.framework_id = r.framework_id
  where r.requirement_id = p_requirement_id
    and f.business_id = v_business_id
  for share of r, f;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Requirement not found.';
  end if;

  if not v_framework_active then
    raise sqlstate 'PT409'
      using message = 'Cannot assess an inactive framework.';
  end if;

  if p_compliance_status is null or p_compliance_status not in (
    'compliant',
    'partially_compliant',
    'non_compliant'
  ) then
    raise sqlstate 'PT400'
      using message = 'Invalid compliance status.';
  end if;

  if p_findings is null
    or char_length(btrim(p_findings)) not between 1 and 10000
  then
    raise sqlstate 'PT400'
      using message = 'Findings must contain 1 to 10000 characters.';
  end if;

  -- Never accept an assessor ID from the client.
  select u.user_id
  into v_user_id
  from public.system_user as u
  where u.auth_user_id = auth.uid()
    and u.business_id = v_business_id
    and u.is_active = true;

  if not found then
    raise sqlstate 'PT403'
      using message = 'An active business user is required.';
  end if;

  v_score := case p_compliance_status
    when 'compliant' then 100
    when 'partially_compliant' then 50
    when 'non_compliant' then 0
  end;

  insert into public.compliance_check (
    requirement_id,
    performed_by,
    compliance_status,
    compliance_score,
    findings
  )
  values (
    p_requirement_id,
    v_user_id,
    p_compliance_status,
    v_score,
    btrim(p_findings)
  )
  returning * into v_check;

  return jsonb_build_object(
    'check',
    to_jsonb(v_check)
  );
end;
$$;


-- Read assessment history, newest first.
create function public.list_compliance_checks(
  p_requirement_id integer,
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
  v_business_id integer;
  v_total bigint;
  v_checks jsonb;
begin
  v_business_id :=
    public.require_compliance_business('compliance.checks.read');

  if p_requirement_id is null or p_requirement_id < 1 then
    raise sqlstate 'PT400'
      using message = 'A valid requirement ID is required.';
  end if;

  if p_limit is null
    or p_limit < 1
    or p_limit > 100
    or p_offset is null
    or p_offset < 0
    or p_offset > 1000000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid pagination values.';
  end if;

  if not exists (
    select 1
    from public.compliance_requirement as r
    join public.compliance_framework as f
      on f.framework_id = r.framework_id
    where r.requirement_id = p_requirement_id
      and f.business_id = v_business_id
  ) then
    raise sqlstate 'PT404'
      using message = 'Requirement not found.';
  end if;

  select count(*)
  into v_total
  from public.compliance_check as c
  where c.requirement_id = p_requirement_id;

  select coalesce(
    jsonb_agg(
      to_jsonb(history)
      order by history.performed_at desc, history.check_id desc
    ),
    '[]'::jsonb
  )
  into v_checks
  from (
    select c.*
    from public.compliance_check as c
    where c.requirement_id = p_requirement_id
    order by c.performed_at desc, c.check_id desc
    limit p_limit
    offset p_offset
  ) as history;

  return jsonb_build_object(
    'requirement_id', p_requirement_id,
    'checks', v_checks,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

revoke all on function public.record_compliance_check(
  integer, text, text
) from public, anon, authenticated;

revoke all on function public.list_compliance_checks(
  integer, integer, integer
) from public, anon, authenticated;

grant execute on function public.record_compliance_check(
  integer, text, text
) to authenticated;

grant execute on function public.list_compliance_checks(
  integer, integer, integer
) to authenticated;

commit;