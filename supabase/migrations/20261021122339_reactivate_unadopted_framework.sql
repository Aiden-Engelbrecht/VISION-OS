begin;

-- ============================================================
-- VISION-OS
-- Reactivate previously unadopted catalogue frameworks
-- ============================================================
--
-- An unadopted framework is retained with is_active = false so
-- that its requirements, assessments, evidence and audit history
-- remain intact.
--
-- Re-adoption must therefore reactivate that same framework
-- instead of attempting to insert a duplicate framework.
-- ============================================================


-- Preserve the existing implementation as the internal core.
alter function public.compliance_intelligence(text, jsonb)
rename to compliance_intelligence_core;


-- The core implementation must only be callable by the secured
-- wrapper below.
revoke all
on function public.compliance_intelligence_core(text, jsonb)
from public, anon, authenticated;


create function public.compliance_intelligence(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_business_id integer;
  v_user_id integer;
  v_template_version_id integer;

  v_framework
    public.compliance_framework%rowtype;
begin
  /*
   * Every operation other than adoption continues through the
   * existing, tested implementation.
   */
  if p_operation <> 'template.adopt' then
    return public.compliance_intelligence_core(
      p_operation,
      p_input
    );
  end if;


  -- Validate the adoption request.
  perform vision_private.fields(
    p_input,
    array['version_id']
  );

  v_template_version_id :=
    vision_private.num(
      p_input,
      'version_id',
      1,
      2147483647
    );


  -- Retain the existing permission boundary.
  v_business_id :=
    public.require_compliance_business(
      'compliance.frameworks.manage'
    );


  select u.user_id
  into v_user_id
  from public.system_user u
  where u.auth_user_id = auth.uid()
    and u.business_id = v_business_id
    and u.is_active
  for share;

  if v_user_id is null then
    raise sqlstate 'PT403'
      using message =
        'An active business user is required.';
  end if;


  /*
   * Only a verified, current and active catalogue version may
   * be adopted or reactivated.
   */
  if not exists (
    select 1
    from
      public.compliance_framework_template_version v
    join public.compliance_framework_template t
      on t.framework_template_id =
        v.framework_template_id
    where v.framework_template_version_id =
        v_template_version_id
      and v.review_status = 'verified'
      and v.is_current
      and t.is_active
  ) then
    raise sqlstate 'PT404'
      using message =
        'Verified framework version not found.';
  end if;


  /*
   * An active adoption must remain unique.
   */
  if exists (
    select 1
    from public.compliance_framework f
    where f.business_id = v_business_id
      and f.template_version_id =
        v_template_version_id
      and f.is_active
  ) then
    raise sqlstate 'PT409'
      using message =
        'This framework version is already adopted.';
  end if;


  /*
   * Lock and reactivate the archived adoption.
   *
   * No requirements are copied because the existing framework
   * and all its related records are being restored.
   */
  select f.*
  into v_framework
  from public.compliance_framework f
  where f.business_id = v_business_id
    and f.template_version_id =
      v_template_version_id
    and not f.is_active
  order by f.framework_id desc
  limit 1
  for update;

  if found then
    update public.compliance_framework
    set is_active = true
    where framework_id =
      v_framework.framework_id
    returning *
    into v_framework;

    return jsonb_build_object(
      'framework',
      to_jsonb(v_framework),
      'requirements_added',
      0,
      'reactivated',
      true
    );
  end if;


  /*
   * This is the first adoption. Delegate to the original
   * implementation, which creates the framework and copies its
   * reviewed requirements.
   */
  return public.compliance_intelligence_core(
    p_operation,
    p_input
  );
end;
$function$;


-- Security-definer functions are executable by PUBLIC unless
-- their default privileges are explicitly removed.
revoke all
on function public.compliance_intelligence(text, jsonb)
from public, anon;

grant execute
on function public.compliance_intelligence(text, jsonb)
to authenticated;


notify pgrst, 'reload schema';

commit;