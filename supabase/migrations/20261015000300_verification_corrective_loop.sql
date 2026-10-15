begin;

-- ============================================================================
-- VERIFICATION HUB — PHASE 4 CORRECTIVE-ACTION LOOP
-- ============================================================================
-- A reviewer return automatically creates a Verification Hub corrective action.
-- This is deliberately owner-only in the MVP. It does not expose Verification
-- Hub records to Managers or Operations Staff.
-- ============================================================================

do $$
begin
  if to_regclass('public.verification_submission') is null
     or to_regclass('public.verification_review') is null
     or to_regclass('public.verification_submission_version') is null
     or to_regclass('public.verification_submission_event') is null
     or to_regclass('public.audit_log') is null then
    raise exception
      'Apply Verification Hub Phase 1 and Phase 3 migrations first.';
  end if;

  if to_regprocedure(
    'vision_private.verification_hub_context(text)'
  ) is null then
    raise exception
      'Verification Hub access helper is missing.';
  end if;

  if to_regprocedure(
    'vision_private.verification_readiness(integer,integer)'
  ) is null then
    raise exception
      'Verification Hub readiness helper is missing.';
  end if;
end;
$$;


-- ============================================================================
-- CORRECTIVE ACTION RECORD
-- ============================================================================

create table public.verification_corrective_action (
  verification_corrective_action_id integer
    generated always as identity primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  verification_submission_id integer not null
    references public.verification_submission(
      verification_submission_id
    )
    on delete restrict,

  verification_review_id integer not null
    references public.verification_review(
      verification_review_id
    )
    on delete restrict,

  submission_version integer not null,

  action_title varchar(200) not null,

  description text not null,

  due_date date not null,

  status varchar(20) not null default 'open',

  completed_at timestamptz,

  completed_by integer
    references public.system_user(user_id)
    on delete restrict,

  created_at timestamptz not null default clock_timestamp(),

  updated_at timestamptz not null default clock_timestamp(),

  constraint verification_corrective_action_version_valid
    check (submission_version > 0),

  constraint verification_corrective_action_title_valid
    check (
      char_length(btrim(action_title)) between 1 and 200
    ),

  constraint verification_corrective_action_description_valid
    check (
      char_length(btrim(description)) between 1 and 10000
    ),

  constraint verification_corrective_action_due_date_valid
    check (
      due_date between date '1900-01-01'
      and date '9999-12-31'
    ),

  constraint verification_corrective_action_status_valid
    check (
      status in ('open', 'in_progress', 'completed')
    ),

  constraint verification_corrective_action_completion_valid
    check (
      (
        status = 'completed'
        and completed_at is not null
        and completed_by is not null
      )
      or
      (
        status <> 'completed'
        and completed_at is null
        and completed_by is null
      )
    ),

  unique (verification_review_id),

  unique (
    verification_submission_id,
    submission_version
  )
);


create index verification_corrective_action_submission_idx
  on public.verification_corrective_action (
    verification_submission_id,
    submission_version desc
  );

create index verification_corrective_action_status_idx
  on public.verification_corrective_action (
    business_id,
    status,
    due_date
  );


alter table public.verification_corrective_action
  enable row level security;

revoke all on table public.verification_corrective_action
  from public, anon, authenticated;


do $$
declare
  v_sequence text;
begin
  v_sequence := pg_get_serial_sequence(
    'public.verification_corrective_action',
    'verification_corrective_action_id'
  );

  if v_sequence is not null then
    execute format(
      'revoke all on sequence %s from public, anon, authenticated',
      v_sequence
    );
  end if;
end;
$$;


-- ============================================================================
-- AUTOMATIC CREATION WHEN A REVIEW IS RETURNED FOR ACTION
-- ============================================================================

create or replace function vision_private.create_verification_return_action()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission public.verification_submission%rowtype;
begin
  if new.review_status <> 'returned_for_action'
     or old.review_status = 'returned_for_action' then
    return new;
  end if;

  select *
  into v_submission
  from public.verification_submission s
  where s.verification_submission_id =
    new.verification_submission_id;

  if not found then
    raise exception
      'Verification submission is missing for review %.',
      new.verification_review_id;
  end if;

  insert into public.verification_corrective_action (
    business_id,
    verification_submission_id,
    verification_review_id,
    submission_version,
    action_title,
    description,
    due_date
  )
  values (
    v_submission.business_id,
    v_submission.verification_submission_id,
    new.verification_review_id,
    new.submission_version,
    left(
      'Resolve reviewer feedback for '
      || v_submission.submission_reference,
      200
    ),
    new.decision_comment,
    new.resubmission_due_date
  );

  insert into public.verification_submission_event (
    verification_submission_id,
    submission_version,
    event_type,
    event_summary,
    actor_user_id
  )
  values (
    v_submission.verification_submission_id,
    new.submission_version,
    'returned_for_action',
    'Corrective action created from reviewer feedback. '
    || 'Complete it before resubmitting.',
    null
  );

  return new;
end;
$$;


revoke all on function
  vision_private.create_verification_return_action()
from public, anon, authenticated;


drop trigger if exists
  verification_review_create_corrective_action
on public.verification_review;

create trigger verification_review_create_corrective_action
after update of review_status
on public.verification_review
for each row
execute function
  vision_private.create_verification_return_action();


-- ============================================================================
-- VALIDATION HELPERS
-- ============================================================================

create or replace function vision_private.verification_corrective_date(
  p_input jsonb,
  p_key text,
  p_required boolean default true
)
returns date
language plpgsql
set search_path = ''
as $$
declare
  v_text text;
  v_date date;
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
      using message = 'Invalid ' || p_key || '.';
  end if;

  v_text := p_input ->> p_key;

  if v_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  begin
    v_date := v_text::date;
  exception
    when others then
      raise sqlstate 'PT400'
        using message = 'Invalid ' || p_key || '.';
  end;

  if to_char(v_date, 'YYYY-MM-DD') <> v_text
     or v_date not between date '1900-01-01'
     and date '9999-12-31' then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  return v_date;
end;
$$;


revoke all on function
  vision_private.verification_corrective_date(
    jsonb,
    text,
    boolean
  )
from public, anon, authenticated;


-- ============================================================================
-- OWNER-ONLY CORRECTIVE LOOP WORKSPACE
-- ============================================================================

create or replace function public.verification_corrective_workspace(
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

  v_submission_id integer;
  v_action_id integer;
  v_next_version integer;

  v_status text;
  v_expected_status text;
  v_declaration text;

  v_submission public.verification_submission%rowtype;
  v_scheme public.verification_scheme%rowtype;
  v_action public.verification_corrective_action%rowtype;

  v_readiness jsonb;
  v_snapshot jsonb;
  v_feedback jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_operation not in (
    'submission.feedback',
    'action.update',
    'submission.resubmit'
  ) then
    raise sqlstate 'PT400'
      using message = 'Unknown Verification corrective-action operation.';
  end if;

  v_context := vision_private.verification_hub_context(
    'verification_hub.manage'
  );

  v_business_id := (v_context ->> 'business_id')::integer;
  v_user_id := (v_context ->> 'user_id')::integer;


  -- --------------------------------------------------------------------------
  -- Read the reviewer feedback and its linked action.
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.feedback' then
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

    select jsonb_build_object(
      'review',
      case
        when vr.verification_review_id is null then null
        else jsonb_build_object(
          'verification_review_id',
            vr.verification_review_id,
          'reviewer_name',
            vr.reviewer_name,
          'review_status',
            vr.review_status,
          'decision_comment',
            vr.decision_comment,
          'resubmission_due_date',
            vr.resubmission_due_date,
          'verification_reference',
            vr.verification_reference,
          'valid_from',
            vr.valid_from,
          'valid_until',
            vr.valid_until,
          'conditions',
            vr.conditions,
          'started_at',
            vr.started_at,
          'decided_at',
            vr.decided_at
        )
      end,
      'action',
      case
        when vca.verification_corrective_action_id is null
          then null
        else jsonb_build_object(
          'verification_corrective_action_id',
            vca.verification_corrective_action_id,
          'action_title',
            vca.action_title,
          'description',
            vca.description,
          'due_date',
            vca.due_date,
          'status',
            vca.status,
          'completed_at',
            vca.completed_at,
          'created_at',
            vca.created_at,
          'updated_at',
            vca.updated_at
        )
      end
    )
    into v_feedback
    from public.verification_review vr
    left join public.verification_corrective_action vca
      on vca.verification_review_id =
        vr.verification_review_id
    where vr.verification_submission_id =
        v_submission.verification_submission_id
      and vr.submission_version =
        v_submission.current_version;

    if v_feedback is null then
      v_feedback := jsonb_build_object(
        'review',
        null,
        'action',
        null
      );
    end if;

    return v_feedback;
  end if;


  -- --------------------------------------------------------------------------
  -- Owner progresses the corrective action. Completed is terminal in this MVP.
  -- --------------------------------------------------------------------------
  if p_operation = 'action.update' then
    perform vision_private.verification_fields(
      p_input,
      array['id', 'status', 'expected_status']
    );

    v_action_id := vision_private.verification_int(
      p_input,
      'id'
    );

    v_status := vision_private.verification_text(
      p_input,
      'status',
      20,
      true
    );

    v_expected_status := vision_private.verification_text(
      p_input,
      'expected_status',
      20,
      true
    );

    if v_status not in (
      'open',
      'in_progress',
      'completed'
    )
    or v_expected_status not in (
      'open',
      'in_progress',
      'completed'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid corrective action status.';
    end if;

    select a.*
    into v_action
    from public.verification_corrective_action a
    where a.verification_corrective_action_id = v_action_id
      and a.business_id = v_business_id
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Verification corrective action not found.';
    end if;

    if v_action.status <> v_expected_status then
      raise sqlstate 'PT409'
        using message =
          'This corrective action changed. Refresh before updating.';
    end if;

    if v_action.status = 'completed' then
      raise sqlstate 'PT409'
        using message =
          'Completed Verification Hub corrective actions cannot be reopened.';
    end if;

    if v_action.status = v_status then
      raise sqlstate 'PT400'
        using message = 'Choose a different status.';
    end if;

    update public.verification_corrective_action
    set
      status = v_status,
      completed_at = case
        when v_status = 'completed'
          then clock_timestamp()
        else null
      end,
      completed_by = case
        when v_status = 'completed'
          then v_user_id
        else null
      end,
      updated_at = clock_timestamp()
    where verification_corrective_action_id =
      v_action.verification_corrective_action_id
    returning *
    into v_action;

    insert into public.verification_submission_event (
      verification_submission_id,
      submission_version,
      event_type,
      event_summary,
      actor_user_id
    )
    values (
      v_action.verification_submission_id,
      v_action.submission_version,
      'returned_for_action',
      case v_action.status
        when 'in_progress' then
          'Corrective action marked in progress by the Business Owner.'
        when 'completed' then
          'Corrective action completed by the Business Owner. '
          || 'The package can now be resubmitted.'
        else
          'Corrective action returned to open.'
      end,
      v_user_id
    );

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'UPDATE',
      'verification_corrective_action',
      v_action.verification_corrective_action_id::text,
      'Verification corrective action marked '
      || v_action.status
      || '.'
    );

    return jsonb_build_object(
      'action',
      jsonb_build_object(
        'verification_corrective_action_id',
          v_action.verification_corrective_action_id,
        'status',
          v_action.status,
        'completed_at',
          v_action.completed_at,
        'updated_at',
          v_action.updated_at
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Owner resubmits a new frozen version after the linked action is complete.
  -- --------------------------------------------------------------------------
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

  if v_submission.status <> 'returned_for_action' then
    raise sqlstate 'PT409'
      using message =
        'Only a returned-for-action package can be resubmitted.';
  end if;

  select a.*
  into v_action
  from public.verification_corrective_action a
  where a.verification_submission_id =
      v_submission.verification_submission_id
    and a.submission_version =
      v_submission.current_version
  for update;

  if not found then
    raise sqlstate 'PT409'
      using message =
        'The linked corrective action is unavailable.';
  end if;

  if v_action.status <> 'completed' then
    raise sqlstate 'PT409'
      using message =
        'Complete the linked corrective action before resubmitting.';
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
        'Every requirement must be internally assessed as compliant before resubmission.';
  end if;

  v_next_version := v_submission.current_version + 1;

  v_snapshot := jsonb_build_object(
    'snapshot_version',
      1,
    'captured_at',
      clock_timestamp(),
    'simulation_notice',
      'This is a VISION-OS simulated external verification record.',
    'business',
      (
        select jsonb_build_object(
          'business_id',
            b.business_id,
          'business_name',
            b.business_name,
          'registration_number',
            b.registration_number
        )
        from public.business b
        where b.business_id = v_business_id
      ),
    'scheme',
      jsonb_build_object(
        'verification_scheme_id',
          v_scheme.verification_scheme_id,
        'scheme_name',
          v_scheme.scheme_name,
        'authority_name',
          v_scheme.authority_name,
        'verification_mode',
          v_scheme.verification_mode,
        'is_simulated',
          v_scheme.is_simulated
      ),
    'readiness',
      v_readiness,
    'resubmission',
      jsonb_build_object(
        'previous_version',
          v_submission.current_version,
        'corrective_action_id',
          v_action.verification_corrective_action_id,
        'corrective_action_completed_at',
          v_action.completed_at
      )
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
    'resubmitted',
    'Submission v'
    || v_next_version
    || ' resubmitted after the linked corrective action was completed.',
    v_user_id
  );

  perform vision_private.verification_write_audit(
    v_business_id,
    v_user_id,
    'UPDATE',
    'verification_submission',
    v_submission.verification_submission_id::text,
    'Resubmitted Verification Hub package '
    || v_submission.submission_reference
    || ', version '
    || v_next_version
    || ' after corrective action '
    || v_action.verification_corrective_action_id
    || ' was completed.'
  );

  return jsonb_build_object(
    'submission',
    jsonb_build_object(
      'verification_submission_id',
        v_submission.verification_submission_id,
      'submission_reference',
        v_submission.submission_reference,
      'status',
        v_submission.status,
      'current_version',
        v_submission.current_version,
      'submitted_at',
        v_submission.submitted_at
    )
  );
end;
$$;


revoke all on function public.verification_corrective_workspace(
  text,
  jsonb
)
from public, anon;

grant execute on function public.verification_corrective_workspace(
  text,
  jsonb
)
to authenticated;


notify pgrst, 'reload schema';

commit;