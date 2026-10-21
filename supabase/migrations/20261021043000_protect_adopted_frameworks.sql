begin;

-- ============================================================
-- VISION-OS
-- Protect adopted source frameworks
-- ============================================================
--
-- Repair the known POPIA inconsistency without deleting the
-- requirement or its related assessment.
--
-- The existing immutable-record trigger prevents framework_id
-- from being changed during normal application activity.
-- This controlled migration temporarily disables user-created
-- triggers on compliance_requirement while moving exactly the
-- inspected requirement.
--
-- Foreign-key constraints remain enabled.
-- ============================================================


-- ============================================================
-- 1. Temporarily permit the controlled parent repair
-- ============================================================

lock table public.compliance_requirement
in access exclusive mode;

alter table public.compliance_requirement
disable trigger user;


-- ============================================================
-- 2. Move requirement 85 into a custom framework
-- ============================================================

do $$
declare
  v_business_id integer;
  v_custom_framework_id integer;
  v_rows_moved integer;
begin
  select f.business_id
  into v_business_id
  from public.compliance_framework f
  where f.framework_id = 13
    and f.business_id = 1
    and f.template_version_id = 4
    and lower(f.framework_name) = 'popia'
  for update;

  if not found then
    raise exception using
      errcode = 'PT409',
      message =
        'The inspected POPIA framework was not found. No repair was performed.';
  end if;

  /*
   * Only perform the repair while requirement 85 is still the
   * exact unsourced requirement found during reconciliation.
   *
   * If it was already moved, the migration does not move
   * anything again.
   */
  if exists (
    select 1
    from public.compliance_requirement r
    where r.requirement_id = 85
      and r.framework_id = 13
      and r.source_template_requirement_id is null
  ) then
    select f.framework_id
    into v_custom_framework_id
    from public.compliance_framework f
    where f.business_id = v_business_id
      and f.template_version_id is null
      and lower(f.framework_name) =
        lower('POPIA — Custom requirements')
    order by f.framework_id
    limit 1
    for update;

    if v_custom_framework_id is null then
      insert into public.compliance_framework (
        business_id,
        framework_name,
        authority,
        description,
        is_active
      )
      values (
        v_business_id,
        'POPIA — Custom requirements',
        'Internal business policy',
        'Business-specific privacy requirements that are not part of the reviewed POPIA source framework.',
        true
      )
      returning framework_id
      into v_custom_framework_id;
    end if;

    /*
     * Move the original requirement. Its requirement_id remains
     * 85, so its assessment and any other child records continue
     * referencing the same requirement.
     */
    update public.compliance_requirement
    set
      framework_id = v_custom_framework_id,
      revision = revision + 1
    where requirement_id = 85
      and framework_id = 13
      and source_template_requirement_id is null;

    get diagnostics v_rows_moved = row_count;

    if v_rows_moved <> 1 then
      raise exception using
        errcode = 'PT409',
        message =
          'The POPIA custom requirement could not be moved safely.';
    end if;
  end if;
end;
$$;


-- ============================================================
-- 3. Restore all normal requirement triggers
-- ============================================================

alter table public.compliance_requirement
enable trigger user;


-- ============================================================
-- 4. Prevent future additions to adopted frameworks
-- ============================================================

create or replace function public.create_compliance_requirement(
  p_framework_id integer,
  p_requirement_title text,
  p_description text,
  p_frequency text,
  p_next_due_date date,
  p_priority text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_framework public.compliance_framework%rowtype;
  v_requirement public.compliance_requirement%rowtype;
begin
  v_business_id :=
    public.require_compliance_business(
      'compliance.frameworks.manage'
    );

  if p_framework_id is null
     or p_framework_id < 1
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid framework ID.';
  end if;

  select f.*
  into v_framework
  from public.compliance_framework f
  where f.framework_id = p_framework_id
    and f.business_id = v_business_id
  for share;

  if not found then
    raise exception using
      errcode = 'PT404',
      message = 'Framework not found.';
  end if;

  if not v_framework.is_active then
    raise exception using
      errcode = 'PT409',
      message =
        'Cannot add requirements to an inactive framework.';
  end if;

  /*
   * A non-null template_version_id means that this framework
   * was adopted from the reviewed VISION-OS catalogue.
   */
  if v_framework.template_version_id is not null then
    raise exception using
      errcode = 'PT409',
      message =
        'Requirements cannot be added to an adopted source framework. Create a custom framework for additional business requirements.';
  end if;

  if p_requirement_title is null
     or length(trim(p_requirement_title))
       not between 1 and 200
     or length(p_description) > 10000
     or length(p_frequency) > 50
     or p_priority is null
     or p_priority not in (
       'low',
       'medium',
       'high',
       'critical'
     )
     or (
       p_next_due_date is not null
       and p_next_due_date not between
         date '1900-01-01'
         and date '9999-12-31'
     )
  then
    raise exception using
      errcode = 'PT400',
      message = 'Invalid requirement details.';
  end if;

  insert into public.compliance_requirement (
    framework_id,
    requirement_title,
    description,
    frequency,
    next_due_date,
    priority
  )
  values (
    v_framework.framework_id,
    trim(p_requirement_title),
    nullif(trim(p_description), ''),
    nullif(trim(p_frequency), ''),
    p_next_due_date,
    p_priority
  )
  returning *
  into v_requirement;

  return jsonb_build_object(
    'requirement',
    to_jsonb(v_requirement)
  );
end;
$$;


-- ============================================================
-- 5. Restore intended RPC permissions
-- ============================================================

revoke all on function
  public.create_compliance_requirement(
    integer,
    text,
    text,
    text,
    date,
    text
  )
from public, anon, authenticated;

grant execute on function
  public.create_compliance_requirement(
    integer,
    text,
    text,
    text,
    date,
    text
  )
to authenticated;

notify pgrst, 'reload schema';

commit;