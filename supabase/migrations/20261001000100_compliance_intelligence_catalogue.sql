begin;

-- ════════════════════════════════════════════════════════════════
-- Compliance Intelligence Catalogue
-- Global, business-independent framework templates.
-- Never mixed into tenant-owned compliance_framework rows.
--
-- NOTE: Postgres caps identifiers at 63 characters. The default
-- auto-generated sequence names for these tables would be truncated
-- silently, breaking the REVOKE statements. We use explicit short
-- sequence names instead.
-- ════════════════════════════════════════════════════════════════

create sequence public.cft_id_seq;
create sequence public.cftv_id_seq;
create sequence public.crt_id_seq;

create table public.compliance_framework_template (
  framework_template_id integer
    primary key
    default nextval('public.cft_id_seq'),

  framework_code varchar(60) not null unique
    check (framework_code ~ '^[a-z0-9_]+$'),

  framework_name varchar(200) not null
    check (length(btrim(framework_name)) between 1 and 200),

  authority varchar(200) not null
    check (length(btrim(authority)) between 1 and 200),

  framework_type varchar(30) not null
    check (
      framework_type in (
        'statutory',
        'voluntary',
        'standard',
        'governance_code'
      )
    ),

  jurisdiction varchar(2) not null default 'ZA'
    check (jurisdiction = 'ZA'),

  description text not null
    check (length(description) between 1 and 10000),

  applicability_notes text not null
    check (length(applicability_notes) between 1 and 5000),

  is_active boolean not null default true,

  created_at timestamptz not null
    default clock_timestamp()
);

alter sequence public.cft_id_seq
  owned by public.compliance_framework_template.framework_template_id;

create table public.compliance_framework_template_version (
  framework_template_version_id integer
    primary key
    default nextval('public.cftv_id_seq'),

  framework_template_id integer not null
    references public.compliance_framework_template(
      framework_template_id
    )
    on delete restrict,

  version_label varchar(100) not null
    check (length(btrim(version_label)) between 1 and 100),

  effective_date date,

  source_document_url text not null
    check (source_document_url ~ '^https://'),

  source_citation text not null
    check (length(btrim(source_citation)) between 1 and 1000),

  review_status varchar(20) not null default 'draft'
    check (
      review_status in (
        'draft',
        'verified',
        'retired'
      )
    ),

  is_current boolean not null default false,

  content_rights_reviewed boolean not null default false,

  reviewed_by integer
    references public.system_user(user_id)
    on delete restrict,

  reviewed_at timestamptz,

  created_at timestamptz not null
    default clock_timestamp(),

  unique (framework_template_id, version_label),

  check (
    review_status <> 'verified'
    or (
      reviewed_at is not null
      and content_rights_reviewed
      and is_current
    )
  ),

  check (
    review_status <> 'retired'
    or not is_current
  )
);

alter sequence public.cftv_id_seq
  owned by public.compliance_framework_template_version.framework_template_version_id;

create unique index compliance_template_one_current_version
  on public.compliance_framework_template_version(
    framework_template_id
  )
  where is_current;

create table public.compliance_requirement_template (
  compliance_requirement_template_id integer
    primary key
    default nextval('public.crt_id_seq'),

  framework_template_version_id integer not null
    references public.compliance_framework_template_version(
      framework_template_version_id
    )
    on delete restrict,

  requirement_code varchar(100) not null
    check (length(btrim(requirement_code)) between 1 and 100),

  requirement_title varchar(200) not null
    check (length(btrim(requirement_title)) between 1 and 200),

  description text not null
    check (length(btrim(description)) between 1 and 10000),

  frequency varchar(50)
    check (
      frequency is null
      or length(frequency) <= 50
    ),

  priority varchar(20) not null default 'medium'
    check (
      priority in ('low', 'medium', 'high', 'critical')
    ),

  source_section varchar(200),

  source_citation text not null
    check (length(btrim(source_citation)) between 1 and 1000),

  source_url text not null
    check (source_url ~ '^https://'),

  evaluation_type varchar(30) not null default 'manual'
    check (
      evaluation_type in (
        'manual',
        'evidence',
        'manual_evidence'
      )
    ),

  applicability_notes text,

  is_active boolean not null default true,

  created_at timestamptz not null
    default clock_timestamp(),

  unique (
    framework_template_version_id,
    requirement_code
  )
);

alter sequence public.crt_id_seq
  owned by public.compliance_requirement_template.compliance_requirement_template_id;

create index compliance_requirement_template_version_idx
  on public.compliance_requirement_template(
    framework_template_version_id,
    is_active
  );

-- ── Tenant-side adoption tracking ──────────────────────────────
alter table public.compliance_framework
  add column template_version_id integer
    references public.compliance_framework_template_version(
      framework_template_version_id
    )
    on delete restrict;

create unique index compliance_framework_template_adoption_unique
  on public.compliance_framework(
    business_id,
    template_version_id
  )
  where template_version_id is not null;

alter table public.compliance_requirement
  add column source_template_requirement_id integer
    references public.compliance_requirement_template(
      compliance_requirement_template_id
    )
    on delete restrict,
  add column source_citation text,
  add column source_section varchar(200),
  add column source_url text,
  add column evaluation_type varchar(30) not null default 'manual'
    check (
      evaluation_type in (
        'manual',
        'evidence',
        'manual_evidence'
      )
    );

create unique index compliance_requirement_template_copy_unique
  on public.compliance_requirement(
    framework_id,
    source_template_requirement_id
  )
  where source_template_requirement_id is not null;

-- ── Lock down the template tables ──────────────────────────────
alter table public.compliance_framework_template
  enable row level security;

alter table public.compliance_framework_template_version
  enable row level security;

alter table public.compliance_requirement_template
  enable row level security;

revoke all on
  public.compliance_framework_template,
  public.compliance_framework_template_version,
  public.compliance_requirement_template
from public, anon, authenticated;

revoke all on sequence
  public.cft_id_seq,
  public.cftv_id_seq,
  public.crt_id_seq
from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════
-- Dispatcher function
-- Only entry point to the template tables from application code.
-- ════════════════════════════════════════════════════════════════

create function public.compliance_intelligence(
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
  v_template_version
    public.compliance_framework_template_version%rowtype;
  v_template
    public.compliance_framework_template%rowtype;
  v_framework
    public.compliance_framework%rowtype;
  v_requirement_count integer;
  v_added_count integer;
  v_templates jsonb;
begin
  -- ── catalogue ────────────────────────────────────────────────
  -- Returns the verified, current versions only. Draft versions
  -- are intentionally hidden from this endpoint.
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
          )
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

  -- ── template.preview ─────────────────────────────────────────
  -- Development-preview of a version's requirements. Works
  -- regardless of review status so the UI can be built before
  -- source review is complete.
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

    if exists (
      select 1
      from public.compliance_framework f
      where f.business_id = v_business_id
        and f.template_version_id = v_template_version_id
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

  -- ── template.verify ──────────────────────────────────────────
  -- Internal operation for marking a version as verified.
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

revoke all
on function public.compliance_intelligence(text, jsonb)
from public, anon;

grant execute
on function public.compliance_intelligence(text, jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;