begin;

-- Adds `template.unadopt`. Archives the business-owned framework
-- created by an adoption. Preserves assessment history, evidence,
-- and corrective actions — only the framework's is_active flag is
-- set to false.
--
-- The framework can be re-adopted later only if the business
-- wants a fresh copy; the existing archived one is not restored.
-- Documented in docs/compliance-intelligence.md.

create or replace function public.compliance_intelligence(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
  v_template_version_id integer;
  v_framework_id integer;
  v_template_version
    public.compliance_framework_template_version%rowtype;
  v_template
    public.compliance_framework_template%rowtype;
  v_framework
    public.compliance_framework%rowtype;
  v_requirement_count integer;
  v_added_count integer;
  v_compliant integer;
  v_total integer;
  v_templates jsonb;
  v_requirements jsonb;
begin
  -- ── catalogue ────────────────────────────────────────────────
  if p_operation = 'catalogue' then
    v_business_id := public.require_compliance_business(
      'compliance.frameworks.read'
    );

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'framework_template_id', t.framework_template_id,
          'framework_code', t.framework_code,
          'framework_name', t.framework_name,
          'authority', t.authority,
          'framework_type', t.framework_type,
          'jurisdiction', t.jurisdiction,
          'description', t.description,
          'applicability_notes', t.applicability_notes,
          'version_id', v.framework_template_version_id,
          'version_label', v.version_label,
          'effective_date', v.effective_date,
          'source_document_url', v.source_document_url,
          'source_citation', v.source_citation,
          'requirements_count', (
            select count(*)
            from public.compliance_requirement_template r
            where r.framework_template_version_id =
              v.framework_template_version_id
              and r.is_active
          ),
          'already_adopted', exists (
            select 1
            from public.compliance_framework f
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
          ),
          'adopted_framework_id', (
            select f.framework_id
            from public.compliance_framework f
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
            limit 1
          ),
          'compliant_count', coalesce((
            select count(*)
            from public.compliance_requirement r
            join public.compliance_framework f
              on f.framework_id = r.framework_id
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
              and exists (
                select 1
                from public.compliance_check c
                where c.requirement_id = r.requirement_id
                  and c.compliance_status = 'compliant'
                  and c.performed_at = (
                    select max(c2.performed_at)
                    from public.compliance_check c2
                    where c2.requirement_id = r.requirement_id
                  )
              )
          ), 0)
        )
        order by t.framework_name
      ),
      '[]'::jsonb
    )
    into v_templates
    from public.compliance_framework_template t
    join public.compliance_framework_template_version v
      on v.framework_template_id = t.framework_template_id
    where t.is_active
      and v.review_status = 'verified'
      and v.is_current;

    return jsonb_build_object('templates', v_templates);
  end if;

  -- ── catalogue.drafts ─────────────────────────────────────────
  if p_operation = 'catalogue.drafts' then
    v_business_id := public.require_compliance_business(
      'compliance.frameworks.read'
    );

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'framework_template_id', t.framework_template_id,
          'framework_code', t.framework_code,
          'framework_name', t.framework_name,
          'authority', t.authority,
          'framework_type', t.framework_type,
          'jurisdiction', t.jurisdiction,
          'description', t.description,
          'applicability_notes', t.applicability_notes,
          'version_id', v.framework_template_version_id,
          'version_label', v.version_label,
          'effective_date', v.effective_date,
          'source_document_url', v.source_document_url,
          'source_citation', v.source_citation,
          'review_status', v.review_status,
          'is_current', v.is_current,
          'requirements_count', (
            select count(*)
            from public.compliance_requirement_template r
            where r.framework_template_version_id =
              v.framework_template_version_id
              and r.is_active
          ),
          'already_adopted', exists (
            select 1
            from public.compliance_framework f
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
          ),
          'adopted_framework_id', (
            select f.framework_id
            from public.compliance_framework f
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
            limit 1
          ),
          'compliant_count', coalesce((
            select count(*)
            from public.compliance_requirement r
            join public.compliance_framework f
              on f.framework_id = r.framework_id
            where f.business_id = v_business_id
              and f.template_version_id =
                v.framework_template_version_id
              and f.is_active
              and exists (
                select 1
                from public.compliance_check c
                where c.requirement_id = r.requirement_id
                  and c.compliance_status = 'compliant'
                  and c.performed_at = (
                    select max(c2.performed_at)
                    from public.compliance_check c2
                    where c2.requirement_id = r.requirement_id
                  )
              )
          ), 0)
        )
        order by t.framework_name, v.version_label
      ),
      '[]'::jsonb
    )
    into v_templates
    from public.compliance_framework_template t
    join public.compliance_framework_template_version v
      on v.framework_template_id = t.framework_template_id
    where t.is_active
      and v.review_status in ('draft', 'verified');

    return jsonb_build_object('templates', v_templates);
  end if;

  -- ── template.preview ─────────────────────────────────────────
  if p_operation = 'template.preview' then
    perform vision_private.fields(
      p_input,
      array['version_id']
    );

    v_template_version_id := vision_private.num(
      p_input, 'version_id', 1, 2147483647
    );

    v_business_id := public.require_compliance_business(
      'compliance.frameworks.read'
    );

    select v.*
    into v_template_version
    from public.compliance_framework_template_version v
    where v.framework_template_version_id =
      v_template_version_id
    for share;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework version not found.';
    end if;

    select t.*
    into v_template
    from public.compliance_framework_template t
    where t.framework_template_id =
      v_template_version.framework_template_id
    for share;

    return jsonb_build_object(
      'template', jsonb_build_object(
        'framework_template_id', v_template.framework_template_id,
        'framework_code', v_template.framework_code,
        'framework_name', v_template.framework_name,
        'authority', v_template.authority,
        'framework_type', v_template.framework_type,
        'jurisdiction', v_template.jurisdiction,
        'description', v_template.description,
        'applicability_notes', v_template.applicability_notes,
        'version_id', v_template_version.framework_template_version_id,
        'version_label', v_template_version.version_label,
        'effective_date', v_template_version.effective_date,
        'source_document_url', v_template_version.source_document_url,
        'source_citation', v_template_version.source_citation,
        'review_status', v_template_version.review_status,
        'requirements', (
          select coalesce(
            jsonb_agg(
              jsonb_build_object(
                'requirement_template_id',
                  r.compliance_requirement_template_id,
                'requirement_code', r.requirement_code,
                'requirement_title', r.requirement_title,
                'description', r.description,
                'frequency', r.frequency,
                'priority', r.priority,
                'source_section', r.source_section,
                'source_citation', r.source_citation,
                'source_url', r.source_url,
                'evaluation_type', r.evaluation_type,
                'applicability_notes', r.applicability_notes
              )
              order by r.compliance_requirement_template_id
            ),
            '[]'::jsonb
          )
          from public.compliance_requirement_template r
          where r.framework_template_version_id =
            v_template_version.framework_template_version_id
            and r.is_active
        )
      )
    );
  end if;

  -- ── framework.compliance ─────────────────────────────────────
  if p_operation = 'framework.compliance' then
    perform vision_private.fields(
      p_input,
      array['framework_id']
    );

    v_framework_id := vision_private.num(
      p_input, 'framework_id', 1, 2147483647
    );

    v_business_id := public.require_compliance_business(
      'compliance.frameworks.read'
    );

    select f.*
    into v_framework
    from public.compliance_framework f
    where f.framework_id = v_framework_id
      and f.business_id = v_business_id
    for share;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework not found in your business.';
    end if;

    select
      count(*),
      count(*) filter (
        where exists (
          select 1
          from public.compliance_check c
          where c.requirement_id = r.requirement_id
            and c.compliance_status = 'compliant'
            and c.performed_at = (
              select max(c2.performed_at)
              from public.compliance_check c2
              where c2.requirement_id = r.requirement_id
            )
        )
      )
    into v_total, v_compliant
    from public.compliance_requirement r
    where r.framework_id = v_framework_id;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'requirement_id', r.requirement_id,
          'requirement_title', r.requirement_title,
          'description', r.description,
          'priority', r.priority,
          'frequency', r.frequency,
          'next_due_date', r.next_due_date,
          'source_citation', r.source_citation,
          'source_section', r.source_section,
          'source_url', r.source_url,
          'evaluation_type', r.evaluation_type,
          'latest_status', (
            select c.compliance_status
            from public.compliance_check c
            where c.requirement_id = r.requirement_id
            order by c.performed_at desc, c.check_id desc
            limit 1
          ),
          'latest_score', (
            select c.compliance_score
            from public.compliance_check c
            where c.requirement_id = r.requirement_id
            order by c.performed_at desc, c.check_id desc
            limit 1
          ),
          'last_assessed_at', (
            select c.performed_at
            from public.compliance_check c
            where c.requirement_id = r.requirement_id
            order by c.performed_at desc, c.check_id desc
            limit 1
          )
        )
        order by
          case r.priority
            when 'critical' then 1
            when 'high' then 2
            when 'medium' then 3
            else 4
          end,
          case
            when exists (
              select 1
              from public.compliance_check c
              where c.requirement_id = r.requirement_id
                and c.compliance_status = 'compliant'
            ) then 1
            else 0
          end,
          r.requirement_id
      ),
      '[]'::jsonb
    )
    into v_requirements
    from public.compliance_requirement r
    where r.framework_id = v_framework_id;

    return jsonb_build_object(
      'framework', jsonb_build_object(
        'framework_id', v_framework.framework_id,
        'business_id', v_framework.business_id,
        'framework_name', v_framework.framework_name,
        'authority', v_framework.authority,
        'description', v_framework.description,
        'is_active', v_framework.is_active,
        'template_version_id', v_framework.template_version_id
      ),
      'compliance_score', case
        when v_total = 0 then 0
        else round((v_compliant::numeric / v_total::numeric) * 100)
      end,
      'compliant_count', v_compliant,
      'total_count', v_total,
      'requirements', v_requirements
    );
  end if;

  -- ── template.adopt ───────────────────────────────────────────
  if p_operation = 'template.adopt' then
    perform vision_private.fields(
      p_input,
      array['version_id']
    );

    v_template_version_id := vision_private.num(
      p_input, 'version_id', 1, 2147483647
    );

    v_business_id := public.require_compliance_business(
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
        using message = 'An active business user is required.';
    end if;

    select v.*
    into v_template_version
    from public.compliance_framework_template_version v
    join public.compliance_framework_template t
      on t.framework_template_id = v.framework_template_id
    where v.framework_template_version_id =
        v_template_version_id
      and v.review_status = 'verified'
      and v.is_current
      and t.is_active
    for share of v, t;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verified framework version not found.';
    end if;

    select t.*
    into v_template
    from public.compliance_framework_template t
    where t.framework_template_id =
      v_template_version.framework_template_id
      and t.is_active
    for share;

    select count(*)::integer
    into v_requirement_count
    from public.compliance_requirement_template r
    where r.framework_template_version_id =
      v_template_version_id
      and r.is_active;

    if v_requirement_count < 1 then
      raise sqlstate 'PT409'
        using message =
          'This framework version has no reviewed requirements.';
    end if;

    -- Block if an ACTIVE adoption already exists. Archived
    -- adoptions of the same version are allowed to re-adopt.
    if exists (
      select 1
      from public.compliance_framework f
      where f.business_id = v_business_id
        and f.template_version_id = v_template_version_id
        and f.is_active
    ) then
      raise sqlstate 'PT409'
        using message =
          'This framework version is already adopted.';
    end if;

    insert into public.compliance_framework (
      business_id,
      framework_name,
      authority,
      description,
      template_version_id
    )
    values (
      v_business_id,
      v_template.framework_name,
      v_template.authority,
      v_template.description,
      v_template_version_id
    )
    returning * into v_framework;

    insert into public.compliance_requirement (
      framework_id,
      requirement_title,
      description,
      frequency,
      priority,
      source_template_requirement_id,
      source_citation,
      source_section,
      source_url,
      evaluation_type
    )
    select
      v_framework.framework_id,
      r.requirement_title,
      r.description,
      r.frequency,
      r.priority,
      r.compliance_requirement_template_id,
      r.source_citation,
      r.source_section,
      r.source_url,
      r.evaluation_type
    from public.compliance_requirement_template r
    where r.framework_template_version_id =
      v_template_version_id
      and r.is_active
    order by r.compliance_requirement_template_id;

    get diagnostics v_added_count = row_count;

    return jsonb_build_object(
      'framework', to_jsonb(v_framework),
      'requirements_added', v_added_count
    );
  end if;

  -- ── template.unadopt ─────────────────────────────────────────
  -- Archives the ACTIVE adopted framework created from a template
  -- version. Preserves assessments, evidence, and audit entries.
  if p_operation = 'template.unadopt' then
    perform vision_private.fields(
      p_input,
      array['version_id']
    );

    v_template_version_id := vision_private.num(
      p_input, 'version_id', 1, 2147483647
    );

    v_business_id := public.require_compliance_business(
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
        using message = 'An active business user is required.';
    end if;

    select f.*
    into v_framework
    from public.compliance_framework f
    where f.business_id = v_business_id
      and f.template_version_id = v_template_version_id
      and f.is_active
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message =
          'No active adoption of this framework was found.';
    end if;

    update public.compliance_framework
    set is_active = false
    where framework_id = v_framework.framework_id
    returning * into v_framework;

    return jsonb_build_object(
      'framework', to_jsonb(v_framework)
    );
  end if;

  -- ── template.verify ──────────────────────────────────────────
  if p_operation = 'template.verify' then
    perform vision_private.fields(
      p_input,
      array['version_id', 'content_rights_reviewed']
    );

    v_template_version_id := vision_private.num(
      p_input, 'version_id', 1, 2147483647
    );

    v_business_id := public.require_compliance_business(
      'compliance.frameworks.manage'
    );

    select u.user_id
    into v_user_id
    from public.system_user u
    where u.auth_user_id = auth.uid()
      and u.business_id = v_business_id
      and u.is_active;

    if v_user_id is null then
      raise sqlstate 'PT403'
        using message = 'An active business user is required.';
    end if;

    select v.*
    into v_template_version
    from public.compliance_framework_template_version v
    where v.framework_template_version_id =
      v_template_version_id
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework version not found.';
    end if;

    if v_template_version.review_status <> 'draft' then
      raise sqlstate 'PT409'
        using message =
          'Only draft versions can be verified.';
    end if;

    select count(*)::integer
    into v_requirement_count
    from public.compliance_requirement_template r
    where r.framework_template_version_id =
      v_template_version_id
      and r.is_active;

    if v_requirement_count < 1 then
      raise sqlstate 'PT409'
        using message =
          'Cannot verify a version with no requirements.';
    end if;

    update public.compliance_framework_template_version
    set is_current = false
    where framework_template_id =
        v_template_version.framework_template_id
      and is_current
      and framework_template_version_id <>
        v_template_version_id;

    update public.compliance_framework_template_version
    set
      review_status = 'verified',
      is_current = true,
      content_rights_reviewed = true,
      reviewed_by = v_user_id,
      reviewed_at = clock_timestamp()
    where framework_template_version_id =
      v_template_version_id
    returning * into v_template_version;

    return jsonb_build_object(
      'version', to_jsonb(v_template_version)
    );
  end if;

  raise sqlstate 'PT400'
    using message = 'Unknown compliance intelligence operation.';
end;
$$;

notify pgrst, 'reload schema';

commit;