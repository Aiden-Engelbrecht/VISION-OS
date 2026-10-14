begin;

-- ============================================================================
-- VERIFICATION HUB — PHASE 1 FOUNDATION
-- ============================================================================
-- This is a simulated external-verification workflow.
-- It does not represent a legal SARS, CIPC, or other authority integration.
--
-- Business Owners can:
--   - configure a verification scheme for one adopted framework;
--   - view readiness;
--   - create a draft submission;
--   - submit a frozen evidence/requirements snapshot with a declaration.
--
-- Managers and Operations Staff receive no Verification Hub permissions.
-- Reviewer decisions, corrective-action generation and resubmission come later.
-- ============================================================================

do $$
begin
  if to_regclass('public.compliance_framework') is null
     or to_regclass('public.compliance_requirement') is null
     or to_regclass('public.compliance_check') is null
     or to_regclass('public.document') is null
     or to_regclass('public.audit_log') is null then
    raise exception
      'Verification Hub requires the compliance workspace migrations first.';
  end if;

  if to_regprocedure(
    'public.require_compliance_business(text)'
  ) is null then
    raise exception
      'Verification Hub requires require_compliance_business(text).';
  end if;

  if not exists (
    select 1
    from public.role
    where role_name = 'Business Owner'
  ) then
    raise exception
      'Business Owner role is required.';
  end if;
end;
$$;


-- ============================================================================
-- PERMISSIONS
-- ============================================================================

insert into public.permission (
  permission_code,
  description
)
values
  (
    'verification_hub.read',
    'View Verification Hub schemes, readiness and submissions.'
  ),
  (
    'verification_hub.manage',
    'Create Verification Hub schemes and submit verification packages.'
  )
on conflict (permission_code) do nothing;


-- Deliberately Business Owner only.
-- Managers and Operations Staff must not see organisational verification data.
insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role r
cross join public.permission p
where r.role_name = 'Business Owner'
  and p.permission_code in (
    'verification_hub.read',
    'verification_hub.manage'
  )
on conflict (role_id, permission_id) do nothing;


-- ============================================================================
-- TABLES
-- ============================================================================

create table public.verification_scheme (
  verification_scheme_id integer
    generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  framework_id integer not null
    references public.compliance_framework(framework_id)
    on delete restrict,

  scheme_name varchar(200) not null,

  authority_name varchar(200) not null,

  verification_mode varchar(30) not null
    default 'external_review',

  reference_prefix varchar(30) not null,

  description text,

  is_simulated boolean not null default true,

  is_active boolean not null default true,

  created_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  created_at timestamptz not null default clock_timestamp(),

  updated_at timestamptz not null default clock_timestamp(),

  revision integer not null default 1,

  constraint verification_scheme_name_valid
    check (
      char_length(btrim(scheme_name)) between 1 and 200
    ),

  constraint verification_scheme_authority_valid
    check (
      char_length(btrim(authority_name)) between 1 and 200
    ),

  constraint verification_scheme_mode_valid
    check (
      verification_mode in (
        'external_review',
        'attestation',
        'acknowledgement'
      )
    ),

  constraint verification_scheme_reference_prefix_valid
    check (
      reference_prefix ~ '^VOS-[A-Z0-9-]{2,25}$'
    ),

  constraint verification_scheme_description_valid
    check (
      description is null
      or char_length(description) <= 5000
    ),

  constraint verification_scheme_simulation_only
    check (is_simulated = true),

  unique (business_id, framework_id)
);


create table public.verification_submission (
  verification_submission_id integer
    generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  verification_scheme_id integer not null
    references public.verification_scheme(verification_scheme_id)
    on delete restrict,

  submission_reference varchar(80) not null unique,

  status varchar(30) not null default 'draft',

  current_version integer not null default 0,

  created_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  declaration text,

  declared_at timestamptz,

  submitted_at timestamptz,

  created_at timestamptz not null default clock_timestamp(),

  updated_at timestamptz not null default clock_timestamp(),

  revision integer not null default 1,

  constraint verification_submission_reference_valid
    check (
      submission_reference ~ '^VOS-[A-Z0-9-]+-[0-9]{4}-[0-9]{6,}$'
    ),

  constraint verification_submission_status_valid
    check (
      status in (
        'draft',
        'submitted',
        'under_review',
        'returned_for_action',
        'verified',
        'not_verified',
        'expired'
      )
    ),

  constraint verification_submission_version_valid
    check (current_version >= 0),

  constraint verification_submission_declaration_valid
    check (
      declaration is null
      or char_length(btrim(declaration)) between 20 and 5000
    ),

  constraint verification_submission_declaration_state_valid
    check (
      (
        status = 'draft'
        and declaration is null
        and declared_at is null
        and submitted_at is null
      )
      or
      (
        status <> 'draft'
        and declaration is not null
        and declared_at is not null
        and submitted_at is not null
      )
    )
);


create table public.verification_submission_version (
  verification_submission_version_id integer
    generated always as identity primary key,

  verification_submission_id integer not null
    references public.verification_submission(
      verification_submission_id
    )
    on delete restrict,

  version_number integer not null,

  submitted_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  declaration text not null,

  snapshot jsonb not null,

  created_at timestamptz not null default clock_timestamp(),

  unique (
    verification_submission_id,
    version_number
  ),

  constraint verification_submission_version_number_valid
    check (version_number > 0),

  constraint verification_submission_version_declaration_valid
    check (
      char_length(btrim(declaration)) between 20 and 5000
    ),

  constraint verification_submission_version_snapshot_valid
    check (
      jsonb_typeof(snapshot) = 'object'
    )
);


create table public.verification_submission_event (
  verification_submission_event_id bigint
    generated always as identity primary key,

  verification_submission_id integer not null
    references public.verification_submission(
      verification_submission_id
    )
    on delete restrict,

  submission_version integer,

  event_type varchar(40) not null,

  event_summary varchar(500) not null,

  actor_user_id integer
    references public.system_user(user_id)
    on delete restrict,

  created_at timestamptz not null default clock_timestamp(),

  constraint verification_submission_event_type_valid
    check (
      event_type in (
        'draft_created',
        'submitted',
        'under_review',
        'returned_for_action',
        'resubmitted',
        'verified',
        'not_verified',
        'expired'
      )
    ),

  constraint verification_submission_event_summary_valid
    check (
      char_length(btrim(event_summary)) between 1 and 500
    )
);


create index verification_scheme_business_idx
  on public.verification_scheme (
    business_id,
    is_active,
    verification_scheme_id
  );

create index verification_submission_business_idx
  on public.verification_submission (
    business_id,
    created_at desc,
    verification_submission_id desc
  );

create index verification_submission_scheme_idx
  on public.verification_submission (
    verification_scheme_id,
    status,
    verification_submission_id desc
  );

create index verification_submission_event_idx
  on public.verification_submission_event (
    verification_submission_id,
    created_at,
    verification_submission_event_id
  );


-- A scheme may only have one active work item at a time.
create unique index verification_submission_open_scheme_idx
  on public.verification_submission (
    verification_scheme_id
  )
  where status in (
    'draft',
    'submitted',
    'under_review',
    'returned_for_action'
  );


alter table public.verification_scheme
  enable row level security;

alter table public.verification_submission
  enable row level security;

alter table public.verification_submission_version
  enable row level security;

alter table public.verification_submission_event
  enable row level security;


revoke all on
  public.verification_scheme,
  public.verification_submission,
  public.verification_submission_version,
  public.verification_submission_event
from public, anon, authenticated;

do $$
declare
  v_sequence text;
begin
  foreach v_sequence in array array[
    pg_get_serial_sequence(
      'public.verification_scheme',
      'verification_scheme_id'
    ),

    pg_get_serial_sequence(
      'public.verification_submission',
      'verification_submission_id'
    ),

    pg_get_serial_sequence(
      'public.verification_submission_version',
      'verification_submission_version_id'
    ),

    pg_get_serial_sequence(
      'public.verification_submission_event',
      'verification_submission_event_id'
    )
  ]
  loop
    if v_sequence is not null then
      execute format(
        'revoke all on sequence %s from public, anon, authenticated',
        v_sequence
      );
    end if;
  end loop;
end;
$$;


-- ============================================================================
-- INTERNAL HELPERS
-- ============================================================================

create or replace function vision_private.verification_hub_context(
  p_permission text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
begin
  v_business_id := public.require_compliance_business(
    p_permission
  );

  select su.user_id
  into v_user_id
  from public.system_user su
  where su.auth_user_id = auth.uid()
    and su.business_id = v_business_id
    and su.is_active;

  if v_user_id is null then
    raise sqlstate 'PT403'
      using message = 'An active business user is required.';
  end if;

  -- Permission mapping alone is not enough here.
  -- Verification Hub remains Business Owner-only.
  if not exists (
    select 1
    from public.user_role ur
    join public.role r
      on r.role_id = ur.role_id
    where ur.user_id = v_user_id
      and r.role_name = 'Business Owner'
  ) then
    raise sqlstate 'PT403'
      using message =
        'Verification Hub is available to the Business Owner only.';
  end if;

  return jsonb_build_object(
    'business_id', v_business_id,
    'user_id', v_user_id
  );
end;
$$;


create or replace function vision_private.verification_fields(
  p_input jsonb,
  p_allowed text[]
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_input is null
     or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  if exists (
    select 1
    from jsonb_object_keys(p_input) key_name
    where not (key_name = any(p_allowed))
  ) then
    raise sqlstate 'PT400'
      using message = 'Unknown field.';
  end if;
end;
$$;


create or replace function vision_private.verification_int(
  p_input jsonb,
  p_key text,
  p_required boolean default true,
  p_default integer default null
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_text text;
  v_number numeric;
begin
  if not (p_input ? p_key)
     or p_input -> p_key = 'null'::jsonb then
    if p_required then
      raise sqlstate 'PT400'
        using message = p_key || ' is required.';
    end if;

    return p_default;
  end if;

  if jsonb_typeof(p_input -> p_key) not in (
    'number',
    'string'
  ) then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  v_text := p_input ->> p_key;

  if v_text !~ '^[0-9]+$' then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  v_number := v_text::numeric;

  if v_number < 0
     or v_number > 2147483647 then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  return v_number::integer;
end;
$$;


create or replace function vision_private.verification_text(
  p_input jsonb,
  p_key text,
  p_limit integer,
  p_required boolean default false
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_value text;
begin
  if not (p_input ? p_key)
     or p_input -> p_key = 'null'::jsonb then
    if p_required then
      raise sqlstate 'PT400'
        using message = p_key || ' is required.';
    end if;

    return null;
  end if;

  if jsonb_typeof(p_input -> p_key) <> 'string' then
    raise sqlstate 'PT400'
      using message = p_key || ' must be text.';
  end if;

  v_value := btrim(p_input ->> p_key);

  if length(v_value) > p_limit
     or (p_required and length(v_value) = 0) then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  return nullif(v_value, '');
end;
$$;


create or replace function vision_private.verification_write_audit(
  p_business_id integer,
  p_user_id integer,
  p_action text,
  p_entity_name text,
  p_entity_id text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    ip_address
  )
  values (
    p_business_id,
    p_user_id,
    p_action,
    p_entity_name,
    p_entity_id,
    p_description,
    null
  );
end;
$$;


create or replace function vision_private.verification_readiness(
  p_business_id integer,
  p_framework_id integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_framework public.compliance_framework%rowtype;
  v_requirement_count integer;
  v_compliant_count integer;
  v_evidence_count integer;
  v_requirements jsonb;
begin
  select *
  into v_framework
  from public.compliance_framework f
  where f.framework_id = p_framework_id
    and f.business_id = p_business_id;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Framework not found.';
  end if;

  select
    count(*)::integer,

    count(*) filter (
      where latest_check.compliance_status = 'compliant'
    )::integer,

    coalesce(
      sum(
        jsonb_array_length(
          evidence.documents
        )
      ),
      0
    )::integer,

    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'requirement_id', r.requirement_id,
          'requirement_title', r.requirement_title,
          'latest_status',
            latest_check.compliance_status,
          'last_assessed_at',
            latest_check.performed_at,
          'evidence', evidence.documents
        )
        order by r.requirement_id
      ),
      '[]'::jsonb
    )
  into
    v_requirement_count,
    v_compliant_count,
    v_evidence_count,
    v_requirements
  from public.compliance_requirement r

  left join lateral (
    select
      cc.compliance_status,
      cc.performed_at
    from public.compliance_check cc
    where cc.requirement_id = r.requirement_id
    order by
      cc.performed_at desc,
      cc.check_id desc
    limit 1
  ) latest_check on true

  left join lateral (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'document_id', d.document_id,
          'file_name', d.file_name,
          'file_type', d.file_type,
          'version_number', d.version_number,
          'uploaded_at', d.uploaded_at
        )
        order by
          d.root_document_id,
          d.version_number desc,
          d.document_id desc
      ),
      '[]'::jsonb
    ) as documents
    from public.document d
    where d.business_id = p_business_id
      and d.requirement_id = r.requirement_id
      and d.upload_state = 'ready'
  ) evidence on true

  where r.framework_id = v_framework.framework_id;

  return jsonb_build_object(
    'framework_id', v_framework.framework_id,
    'framework_name', v_framework.framework_name,
    'framework_active', v_framework.is_active,
    'requirement_count', v_requirement_count,
    'compliant_requirement_count', v_compliant_count,
    'evidence_document_count', v_evidence_count,
    'ready_to_submit',
      (
        v_framework.is_active
        and v_requirement_count > 0
        and v_compliant_count = v_requirement_count
      ),
    'requirements', v_requirements
  );
end;
$$;


revoke all on function
  vision_private.verification_hub_context(text),
  vision_private.verification_fields(jsonb, text[]),
  vision_private.verification_int(jsonb, text, boolean, integer),
  vision_private.verification_text(jsonb, text, integer, boolean),
  vision_private.verification_write_audit(
    integer,
    integer,
    text,
    text,
    text,
    text
  ),
  vision_private.verification_readiness(integer, integer)
from public, anon, authenticated;


-- ============================================================================
-- VERIFICATION HUB RPC
-- ============================================================================

create or replace function public.verification_hub_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_business_id integer;
  v_user_id integer;

  v_scheme_id integer;
  v_submission_id integer;

  v_limit integer;
  v_offset integer;
  v_total bigint;

  v_framework public.compliance_framework%rowtype;
  v_scheme public.verification_scheme%rowtype;
  v_submission public.verification_submission%rowtype;

  v_scheme_name text;
  v_authority_name text;
  v_mode text;
  v_prefix text;
  v_description text;
  v_declaration text;

  v_readiness jsonb;
  v_snapshot jsonb;
  v_rows jsonb;
  v_events jsonb;
  v_versions jsonb;

  v_next_version integer;
  v_year text;
begin
  if p_operation in (
    'scheme.create',
    'submission.create',
    'submission.submit'
  ) then
    v_context := vision_private.verification_hub_context(
      'verification_hub.manage'
    );
  elsif p_operation in (
    'scheme.list',
    'readiness.get',
    'submission.list',
    'submission.get'
  ) then
    v_context := vision_private.verification_hub_context(
      'verification_hub.read'
    );
  else
    raise sqlstate 'PT400'
      using message = 'Unknown Verification Hub operation.';
  end if;

  v_business_id := (v_context ->> 'business_id')::integer;
  v_user_id := (v_context ->> 'user_id')::integer;


  -- --------------------------------------------------------------------------
  -- Scheme list
  -- --------------------------------------------------------------------------
  if p_operation = 'scheme.list' then
    perform vision_private.verification_fields(
      p_input,
      array[]::text[]
    );

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'verification_scheme_id',
            s.verification_scheme_id,
          'business_id', s.business_id,
          'framework_id', s.framework_id,
          'framework_name', f.framework_name,
          'scheme_name', s.scheme_name,
          'authority_name', s.authority_name,
          'verification_mode', s.verification_mode,
          'reference_prefix', s.reference_prefix,
          'description', s.description,
          'is_simulated', s.is_simulated,
          'is_active', s.is_active,
          'revision', s.revision,
          'created_at', s.created_at,
          'updated_at', s.updated_at
        )
        order by
          s.is_active desc,
          s.verification_scheme_id desc
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.verification_scheme s
    join public.compliance_framework f
      on f.framework_id = s.framework_id
    where s.business_id = v_business_id;

    return jsonb_build_object(
      'schemes', v_rows
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Scheme creation
  -- --------------------------------------------------------------------------
  if p_operation = 'scheme.create' then
    perform vision_private.verification_fields(
      p_input,
      array[
        'framework_id',
        'scheme_name',
        'authority_name',
        'verification_mode',
        'reference_prefix',
        'description'
      ]
    );

    v_scheme_id := vision_private.verification_int(
      p_input,
      'framework_id'
    );

    v_scheme_name := vision_private.verification_text(
      p_input,
      'scheme_name',
      200,
      true
    );

    v_authority_name := vision_private.verification_text(
      p_input,
      'authority_name',
      200,
      true
    );

    v_mode := coalesce(
      vision_private.verification_text(
        p_input,
        'verification_mode',
        30,
        false
      ),
      'external_review'
    );

    v_prefix := upper(
      vision_private.verification_text(
        p_input,
        'reference_prefix',
        30,
        true
      )
    );

    v_description := vision_private.verification_text(
      p_input,
      'description',
      5000,
      false
    );

    if v_mode not in (
      'external_review',
      'attestation',
      'acknowledgement'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid verification_mode.';
    end if;

    if v_prefix !~ '^VOS-[A-Z0-9-]{2,25}$' then
      raise sqlstate 'PT400'
        using message =
          'reference_prefix must look like VOS-SARS.';
    end if;

    select *
    into v_framework
    from public.compliance_framework f
    where f.framework_id = v_scheme_id
      and f.business_id = v_business_id
    for share;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework not found.';
    end if;

    if not v_framework.is_active then
      raise sqlstate 'PT409'
        using message =
          'Activate the framework before configuring verification.';
    end if;

    insert into public.verification_scheme (
      business_id,
      framework_id,
      scheme_name,
      authority_name,
      verification_mode,
      reference_prefix,
      description,
      created_by
    )
    values (
      v_business_id,
      v_framework.framework_id,
      v_scheme_name,
      v_authority_name,
      v_mode,
      v_prefix,
      v_description,
      v_user_id
    )
    returning *
    into v_scheme;

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'CREATE',
      'verification_scheme',
      v_scheme.verification_scheme_id::text,
      'Created Verification Hub scheme "'
      || v_scheme.scheme_name
      || '" in simulation mode.'
    );

    return jsonb_build_object(
      'scheme',
      jsonb_build_object(
        'verification_scheme_id',
          v_scheme.verification_scheme_id,
        'business_id', v_scheme.business_id,
        'framework_id', v_scheme.framework_id,
        'scheme_name', v_scheme.scheme_name,
        'authority_name', v_scheme.authority_name,
        'verification_mode', v_scheme.verification_mode,
        'reference_prefix', v_scheme.reference_prefix,
        'description', v_scheme.description,
        'is_simulated', v_scheme.is_simulated,
        'is_active', v_scheme.is_active,
        'revision', v_scheme.revision,
        'created_at', v_scheme.created_at,
        'updated_at', v_scheme.updated_at
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Readiness
  -- --------------------------------------------------------------------------
  if p_operation = 'readiness.get' then
    perform vision_private.verification_fields(
      p_input,
      array['scheme_id']
    );

    v_scheme_id := vision_private.verification_int(
      p_input,
      'scheme_id'
    );

    select *
    into v_scheme
    from public.verification_scheme s
    where s.verification_scheme_id = v_scheme_id
      and s.business_id = v_business_id;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verification scheme not found.';
    end if;

    v_readiness := vision_private.verification_readiness(
      v_business_id,
      v_scheme.framework_id
    );

    return jsonb_build_object(
      'scheme', jsonb_build_object(
        'verification_scheme_id',
          v_scheme.verification_scheme_id,
        'framework_id', v_scheme.framework_id,
        'scheme_name', v_scheme.scheme_name,
        'authority_name', v_scheme.authority_name,
        'verification_mode', v_scheme.verification_mode,
        'is_simulated', v_scheme.is_simulated,
        'is_active', v_scheme.is_active
      ),
      'readiness', v_readiness
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Create a draft
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.create' then
    perform vision_private.verification_fields(
      p_input,
      array['scheme_id']
    );

    v_scheme_id := vision_private.verification_int(
      p_input,
      'scheme_id'
    );

    select *
    into v_scheme
    from public.verification_scheme s
    where s.verification_scheme_id = v_scheme_id
      and s.business_id = v_business_id
    for share;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verification scheme not found.';
    end if;

    if not v_scheme.is_active then
      raise sqlstate 'PT409'
        using message =
          'This verification scheme is inactive.';
    end if;

    if exists (
      select 1
      from public.verification_submission s
      where s.verification_scheme_id =
              v_scheme.verification_scheme_id
        and s.status in (
          'draft',
          'submitted',
          'under_review',
          'returned_for_action'
        )
    ) then
      raise sqlstate 'PT409'
        using message =
          'This scheme already has an active submission.';
    end if;

    v_year := to_char(
      clock_timestamp() at time zone
        'Africa/Johannesburg',
      'YYYY'
    );

    insert into public.verification_submission (
      business_id,
      verification_scheme_id,
      submission_reference,
      created_by
    )
    values (
      v_business_id,
      v_scheme.verification_scheme_id,
      v_scheme.reference_prefix
      || '-'
      || v_year
      || '-000000',
      v_user_id
    )
    returning *
    into v_submission;

    update public.verification_submission
    set submission_reference =
      v_scheme.reference_prefix
      || '-'
      || v_year
      || '-'
      || lpad(
        v_submission.verification_submission_id::text,
        6,
        '0'
      )
    where verification_submission_id =
      v_submission.verification_submission_id
    returning *
    into v_submission;

    insert into public.verification_submission_event (
      verification_submission_id,
      event_type,
      event_summary,
      actor_user_id
    )
    values (
      v_submission.verification_submission_id,
      'draft_created',
      'Draft submission created.',
      v_user_id
    );

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'CREATE',
      'verification_submission',
      v_submission.verification_submission_id::text,
      'Created Verification Hub draft '
      || v_submission.submission_reference
      || '.'
    );

    return jsonb_build_object(
      'submission',
      jsonb_build_object(
        'verification_submission_id',
          v_submission.verification_submission_id,
        'submission_reference',
          v_submission.submission_reference,
        'status', v_submission.status,
        'current_version', v_submission.current_version,
        'created_at', v_submission.created_at
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Submission list
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.list' then
    perform vision_private.verification_fields(
      p_input,
      array['limit', 'offset']
    );

    v_limit := vision_private.verification_int(
      p_input,
      'limit',
      false,
      25
    );

    v_offset := vision_private.verification_int(
      p_input,
      'offset',
      false,
      0
    );

    if v_limit not between 1 and 100
       or v_offset not between 0 and 1000000 then
      raise sqlstate 'PT400'
        using message = 'Invalid pagination.';
    end if;

    select count(*)
    into v_total
    from public.verification_submission s
    where s.business_id = v_business_id;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'verification_submission_id',
            page.verification_submission_id,
          'verification_scheme_id',
            page.verification_scheme_id,
          'submission_reference',
            page.submission_reference,
          'status', page.status,
          'current_version', page.current_version,
          'scheme_name', page.scheme_name,
          'authority_name', page.authority_name,
          'is_simulated', page.is_simulated,
          'created_at', page.created_at,
          'submitted_at', page.submitted_at,
          'updated_at', page.updated_at
        )
        order by
          page.created_at desc,
          page.verification_submission_id desc
      ),
      '[]'::jsonb
    )
    into v_rows
    from (
      select
        s.*,
        vs.scheme_name,
        vs.authority_name,
        vs.is_simulated
      from public.verification_submission s
      join public.verification_scheme vs
        on vs.verification_scheme_id =
             s.verification_scheme_id
      where s.business_id = v_business_id
      order by
        s.created_at desc,
        s.verification_submission_id desc
      limit v_limit
      offset v_offset
    ) page;

    return jsonb_build_object(
      'submissions', v_rows,
      'pagination', jsonb_build_object(
        'limit', v_limit,
        'offset', v_offset,
        'total', v_total
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Submission detail
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.get' then
    perform vision_private.verification_fields(
      p_input,
      array['id']
    );

    v_submission_id := vision_private.verification_int(
      p_input,
      'id'
    );

    select *
    into v_submission
    from public.verification_submission s
    where s.verification_submission_id = v_submission_id
      and s.business_id = v_business_id;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verification submission not found.';
    end if;

    select *
    into v_scheme
    from public.verification_scheme s
    where s.verification_scheme_id =
      v_submission.verification_scheme_id;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'version_number', sv.version_number,
          'declaration', sv.declaration,
          'snapshot', sv.snapshot,
          'submitted_by', sv.submitted_by,
          'created_at', sv.created_at
        )
        order by sv.version_number desc
      ),
      '[]'::jsonb
    )
    into v_versions
    from public.verification_submission_version sv
    where sv.verification_submission_id =
      v_submission.verification_submission_id;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event_type', se.event_type,
          'event_summary', se.event_summary,
          'submission_version', se.submission_version,
          'actor_user_id', se.actor_user_id,
          'created_at', se.created_at
        )
        order by
          se.created_at asc,
          se.verification_submission_event_id asc
      ),
      '[]'::jsonb
    )
    into v_events
    from public.verification_submission_event se
    where se.verification_submission_id =
      v_submission.verification_submission_id;

    return jsonb_build_object(
      'submission',
      jsonb_build_object(
        'verification_submission_id',
          v_submission.verification_submission_id,
        'verification_scheme_id',
          v_submission.verification_scheme_id,
        'submission_reference',
          v_submission.submission_reference,
        'status', v_submission.status,
        'current_version', v_submission.current_version,
        'declaration', v_submission.declaration,
        'declared_at', v_submission.declared_at,
        'submitted_at', v_submission.submitted_at,
        'created_at', v_submission.created_at,
        'updated_at', v_submission.updated_at,
        'scheme', jsonb_build_object(
          'scheme_name', v_scheme.scheme_name,
          'authority_name', v_scheme.authority_name,
          'verification_mode',
            v_scheme.verification_mode,
          'is_simulated', v_scheme.is_simulated
        )
      ),
      'versions', v_versions,
      'events', v_events
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Submit a frozen version
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.submit' then
    perform vision_private.verification_fields(
      p_input,
      array['id', 'declaration']
    );

    v_submission_id := vision_private.verification_int(
      p_input,
      'id'
    );

    v_declaration := vision_private.verification_text(
      p_input,
      'declaration',
      5000,
      true
    );

    if length(v_declaration) < 20 then
      raise sqlstate 'PT400'
        using message =
          'declaration must contain at least 20 characters.';
    end if;

    select *
    into v_submission
    from public.verification_submission s
    where s.verification_submission_id = v_submission_id
      and s.business_id = v_business_id
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verification submission not found.';
    end if;

    if v_submission.status <> 'draft' then
      raise sqlstate 'PT409'
        using message =
          'Only a draft submission can be submitted.';
    end if;

    select *
    into v_scheme
    from public.verification_scheme s
    where s.verification_scheme_id =
      v_submission.verification_scheme_id
      and s.business_id = v_business_id
      and s.is_active
    for share;

    if not found then
      raise sqlstate 'PT409'
        using message =
          'The linked verification scheme is unavailable.';
    end if;

    v_readiness := vision_private.verification_readiness(
      v_business_id,
      v_scheme.framework_id
    );

    if (v_readiness ->> 'ready_to_submit')::boolean
       is distinct from true then
      raise sqlstate 'PT409'
        using message =
          'Every requirement must be internally assessed as compliant before submission.';
    end if;

    v_next_version := v_submission.current_version + 1;

    v_snapshot := jsonb_build_object(
      'snapshot_version', 1,
      'captured_at', clock_timestamp(),
      'simulation_notice',
        'This is a VISION-OS simulated external verification record.',
      'business', (
        select jsonb_build_object(
          'business_id', b.business_id,
          'business_name', b.business_name,
          'registration_number', b.registration_number
        )
        from public.business b
        where b.business_id = v_business_id
      ),
      'scheme', jsonb_build_object(
        'verification_scheme_id',
          v_scheme.verification_scheme_id,
        'scheme_name', v_scheme.scheme_name,
        'authority_name', v_scheme.authority_name,
        'verification_mode', v_scheme.verification_mode,
        'is_simulated', v_scheme.is_simulated
      ),
      'readiness', v_readiness
    );

    insert into public.verification_submission_version (
      verification_submission_id,
      version_number,
      submitted_by,
      declaration,
      snapshot
    )
    values (
      v_submission.verification_submission_id,
      v_next_version,
      v_user_id,
      v_declaration,
      v_snapshot
    );

    update public.verification_submission
    set
      status = 'submitted',
      current_version = v_next_version,
      declaration = v_declaration,
      declared_at = clock_timestamp(),
      submitted_at = clock_timestamp(),
      updated_at = clock_timestamp(),
      revision = revision + 1
    where verification_submission_id =
      v_submission.verification_submission_id
    returning *
    into v_submission;

    insert into public.verification_submission_event (
      verification_submission_id,
      submission_version,
      event_type,
      event_summary,
      actor_user_id
    )
    values (
      v_submission.verification_submission_id,
      v_next_version,
      'submitted',
      'Submission v'
      || v_next_version
      || ' submitted for simulated external review.',
      v_user_id
    );

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'UPDATE',
      'verification_submission',
      v_submission.verification_submission_id::text,
      'Submitted Verification Hub package '
      || v_submission.submission_reference
      || ', version '
      || v_next_version
      || '.'
    );

    return jsonb_build_object(
      'submission',
      jsonb_build_object(
        'verification_submission_id',
          v_submission.verification_submission_id,
        'submission_reference',
          v_submission.submission_reference,
        'status', v_submission.status,
        'current_version', v_submission.current_version,
        'submitted_at', v_submission.submitted_at
      )
    );
  end if;

  raise sqlstate 'PT400'
    using message = 'Unknown Verification Hub operation.';
end;
$$;


revoke all on function public.verification_hub_workspace(
  text,
  jsonb
)
from public, anon;

grant execute on function public.verification_hub_workspace(
  text,
  jsonb
)
to authenticated;

notify pgrst, 'reload schema';

commit;