begin;

-- ============================================================================
-- VERIFICATION HUB — PHASE 3 REVIEWER CONSOLE
-- ============================================================================
-- This migration adds a simulated external-review workflow.
--
-- The console is deliberately available only to the Business Owner because
-- it is a classroom/demo simulation, not a real authority integration.
-- Managers and Operations Staff remain excluded from Verification Hub data.
-- ============================================================================

do $$
begin
  if to_regclass('public.verification_submission') is null
     or to_regclass('public.verification_submission_version') is null
     or to_regclass('public.verification_submission_event') is null
     or to_regclass('public.audit_log') is null then
    raise exception
      'Apply the Verification Hub foundation migration first.';
  end if;

  if to_regprocedure(
    'public.verification_hub_workspace(text,jsonb)'
  ) is null then
    raise exception
      'Verification Hub workspace function is missing.';
  end if;
end;
$$;


-- ============================================================================
-- PERMISSION
-- ============================================================================

insert into public.permission (
  permission_code,
  description
)
values (
  'verification_hub.review',
  'Run the simulated external authority reviewer console.'
)
on conflict (permission_code) do nothing;


-- Simulation access remains Business Owner-only.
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
  and p.permission_code = 'verification_hub.review'
on conflict (role_id, permission_id) do nothing;


-- ============================================================================
-- REVIEW RECORD
-- ============================================================================

create table public.verification_review (
  verification_review_id integer
    generated always as identity primary key,

  verification_submission_id integer not null
    references public.verification_submission(
      verification_submission_id
    )
    on delete restrict,

  submission_version integer not null,

  reviewer_name varchar(200) not null,

  review_status varchar(30) not null default 'in_review',

  decision_comment text,

  resubmission_due_date date,

  verification_reference varchar(100) unique,

  valid_from date,

  valid_until date,

  conditions jsonb not null default '[]'::jsonb,

  started_at timestamptz not null default clock_timestamp(),

  decided_at timestamptz,

  created_at timestamptz not null default clock_timestamp(),

  updated_at timestamptz not null default clock_timestamp(),

  constraint verification_review_version_valid
    check (submission_version > 0),

  constraint verification_review_name_valid
    check (
      char_length(btrim(reviewer_name)) between 1 and 200
    ),

  constraint verification_review_status_valid
    check (
      review_status in (
        'in_review',
        'returned_for_action',
        'verified',
        'not_verified'
      )
    ),

  constraint verification_review_comment_valid
    check (
      decision_comment is null
      or char_length(btrim(decision_comment)) <= 10000
    ),

  constraint verification_review_reference_valid
    check (
      verification_reference is null
      or verification_reference ~ '^VOS-[A-Z0-9-]+-[0-9]{4}-[0-9]{6,}$'
    ),

  constraint verification_review_conditions_valid
    check (
      jsonb_typeof(conditions) = 'array'
    ),

  constraint verification_review_dates_valid
    check (
      valid_from is null
      or valid_until is null
      or valid_until >= valid_from
    ),

  constraint verification_review_decision_state_valid
    check (
      (
        review_status = 'in_review'
        and decided_at is null
        and decision_comment is null
        and resubmission_due_date is null
        and verification_reference is null
        and valid_from is null
        and valid_until is null
        and conditions = '[]'::jsonb
      )
      or
      (
        review_status = 'returned_for_action'
        and decided_at is not null
        and decision_comment is not null
        and resubmission_due_date is not null
        and verification_reference is null
        and valid_from is null
        and valid_until is null
      )
      or
      (
        review_status = 'verified'
        and decided_at is not null
        and verification_reference is not null
        and valid_from is not null
        and valid_until is not null
      )
      or
      (
        review_status = 'not_verified'
        and decided_at is not null
        and decision_comment is not null
        and resubmission_due_date is null
        and verification_reference is null
        and valid_from is null
        and valid_until is null
        and conditions = '[]'::jsonb
      )
    ),

  unique (
    verification_submission_id,
    submission_version
  )
);


create index verification_review_submission_idx
  on public.verification_review (
    verification_submission_id,
    submission_version desc
  );

create index verification_review_queue_idx
  on public.verification_review (
    review_status,
    started_at
  );


alter table public.verification_review
  enable row level security;

revoke all on public.verification_review
from public, anon, authenticated;


do $$
declare
  v_sequence text;
begin
  v_sequence := pg_get_serial_sequence(
    'public.verification_review',
    'verification_review_id'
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
-- INTERNAL HELPERS
-- ============================================================================

create or replace function vision_private.verification_review_date(
  p_input jsonb,
  p_key text,
  p_required boolean default false
)
returns date
language plpgsql
set search_path = ''
as $$
declare
  v_text text;
  v_date date;
begin
  v_text := vision_private.verification_text(
    p_input,
    p_key,
    10,
    p_required
  );

  if v_text is null then
    return null;
  end if;

  if v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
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

  if v_date not between date '1900-01-01'
                    and date '9999-12-31' then
    raise sqlstate 'PT400'
      using message = 'Invalid ' || p_key || '.';
  end if;

  return v_date;
end;
$$;


create or replace function vision_private.verification_conditions(
  p_input jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conditions jsonb;
begin
  if not (p_input ? 'conditions')
     or p_input -> 'conditions' = 'null'::jsonb then
    return '[]'::jsonb;
  end if;

  v_conditions := p_input -> 'conditions';

  if jsonb_typeof(v_conditions) <> 'array'
     or jsonb_array_length(v_conditions) > 20
     or exists (
       select 1
       from jsonb_array_elements(v_conditions) value
       where jsonb_typeof(value) <> 'string'
          or length(btrim(value #>> '{}')) not between 1 and 500
     ) then
    raise sqlstate 'PT400'
      using message = 'conditions must be an array of short text items.';
  end if;

  return (
    select coalesce(
      jsonb_agg(to_jsonb(btrim(value #>> '{}'))),
      '[]'::jsonb
    )
    from jsonb_array_elements(v_conditions) value
  );
end;
$$;


revoke all on function
  vision_private.verification_review_date(jsonb, text, boolean),
  vision_private.verification_conditions(jsonb)
from public, anon, authenticated;


-- ============================================================================
-- REVIEWER RPC
-- ============================================================================

create or replace function public.verification_reviewer_workspace(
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
  v_limit integer;
  v_offset integer;
  v_total bigint;

  v_submission public.verification_submission%rowtype;
  v_review public.verification_review%rowtype;

  v_reviewer_name text;
  v_decision text;
  v_comment text;
  v_due_date date;
  v_valid_from date;
  v_valid_until date;
  v_conditions jsonb;
  v_reference text;

  v_rows jsonb;
begin
  v_context := vision_private.verification_hub_context(
    'verification_hub.review'
  );

  v_business_id := (v_context ->> 'business_id')::integer;
  v_user_id := (v_context ->> 'user_id')::integer;


  -- --------------------------------------------------------------------------
  -- Queue
  -- --------------------------------------------------------------------------
  if p_operation = 'queue.list' then
    perform vision_private.verification_fields(
      p_input,
      array['queue', 'limit', 'offset']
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

    v_decision := coalesce(
      vision_private.verification_text(
        p_input,
        'queue',
        20,
        false
      ),
      'awaiting'
    );

    if v_decision not in ('awaiting', 'decided') then
      raise sqlstate 'PT400'
        using message = 'queue must be awaiting or decided.';
    end if;

    select count(*)
    into v_total
    from public.verification_submission s
    where s.business_id = v_business_id
      and (
        (
          v_decision = 'awaiting'
          and s.status in ('submitted', 'under_review')
        )
        or
        (
          v_decision = 'decided'
          and s.status in (
            'returned_for_action',
            'verified',
            'not_verified'
          )
        )
      );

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
          'business_name', page.business_name,
          'submitted_at', page.submitted_at,
          'review_status', page.review_status,
          'reviewer_name', page.reviewer_name,
          'started_at', page.started_at,
          'decided_at', page.decided_at
        )
        order by
          page.sort_time asc,
          page.verification_submission_id asc
      ),
      '[]'::jsonb
    )
    into v_rows
    from (
      select
        s.verification_submission_id,
        s.verification_scheme_id,
        s.submission_reference,
        s.status,
        s.current_version,
        s.submitted_at,
        vs.scheme_name,
        vs.authority_name,
        b.business_name,
        vr.review_status,
        vr.reviewer_name,
        vr.started_at,
        vr.decided_at,
        coalesce(
          vr.decided_at,
          vr.started_at,
          s.submitted_at,
          s.created_at
        ) as sort_time
      from public.verification_submission s
      join public.verification_scheme vs
        on vs.verification_scheme_id =
             s.verification_scheme_id
      join public.business b
        on b.business_id = s.business_id
      left join public.verification_review vr
        on vr.verification_submission_id =
             s.verification_submission_id
       and vr.submission_version = s.current_version
      where s.business_id = v_business_id
        and (
          (
            v_decision = 'awaiting'
            and s.status in ('submitted', 'under_review')
          )
          or
          (
            v_decision = 'decided'
            and s.status in (
              'returned_for_action',
              'verified',
              'not_verified'
            )
          )
        )
      order by
        sort_time asc,
        s.verification_submission_id asc
      limit v_limit
      offset v_offset
    ) page;

    return jsonb_build_object(
      'queue', v_decision,
      'submissions', v_rows,
      'pagination', jsonb_build_object(
        'limit', v_limit,
        'offset', v_offset,
        'total', v_total
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Detail — same frozen owner package, accessed from reviewer simulation mode.
  -- --------------------------------------------------------------------------
  if p_operation = 'submission.get' then
    perform vision_private.verification_fields(
      p_input,
      array['id']
    );

    return public.verification_hub_workspace(
      'submission.get',
      p_input
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Pick up a submitted package.
  -- --------------------------------------------------------------------------
  if p_operation = 'review.start' then
    perform vision_private.verification_fields(
      p_input,
      array['id', 'reviewer_name']
    );

    v_submission_id := vision_private.verification_int(
      p_input,
      'id'
    );

    v_reviewer_name := vision_private.verification_text(
      p_input,
      'reviewer_name',
      200,
      true
    );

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

    if v_submission.status <> 'submitted' then
      raise sqlstate 'PT409'
        using message =
          'Only a submitted package can be picked up for review.';
    end if;

    insert into public.verification_review (
      verification_submission_id,
      submission_version,
      reviewer_name
    )
    values (
      v_submission.verification_submission_id,
      v_submission.current_version,
      v_reviewer_name
    )
    returning *
    into v_review;

    update public.verification_submission
    set
      status = 'under_review',
      updated_at = clock_timestamp(),
      revision = revision + 1
    where verification_submission_id =
      v_submission.verification_submission_id;

    insert into public.verification_submission_event (
      verification_submission_id,
      submission_version,
      event_type,
      event_summary,
      actor_user_id
    )
    values (
      v_submission.verification_submission_id,
      v_submission.current_version,
      'under_review',
      'Picked up for simulated review by '
      || v_review.reviewer_name
      || '.',
      v_user_id
    );

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'UPDATE',
      'verification_submission',
      v_submission.verification_submission_id::text,
      'Reviewer simulation started for '
      || v_submission.submission_reference
      || '.'
    );

    return jsonb_build_object(
      'review',
      jsonb_build_object(
        'verification_review_id',
          v_review.verification_review_id,
        'review_status', v_review.review_status,
        'reviewer_name', v_review.reviewer_name,
        'started_at', v_review.started_at
      )
    );
  end if;


  -- --------------------------------------------------------------------------
  -- Structured reviewer decision.
  -- --------------------------------------------------------------------------
  if p_operation = 'review.decide' then
    perform vision_private.verification_fields(
      p_input,
      array[
        'id',
        'decision',
        'comment',
        'resubmission_due_date',
        'verification_reference',
        'valid_from',
        'valid_until',
        'conditions'
      ]
    );

    v_submission_id := vision_private.verification_int(
      p_input,
      'id'
    );

    v_decision := vision_private.verification_text(
      p_input,
      'decision',
      30,
      true
    );

    v_comment := vision_private.verification_text(
      p_input,
      'comment',
      10000,
      false
    );

    if v_decision not in (
      'returned_for_action',
      'verified',
      'not_verified'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid reviewer decision.';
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

    if v_submission.status <> 'under_review' then
      raise sqlstate 'PT409'
        using message =
          'This submission is not currently under review.';
    end if;

    select *
    into v_review
    from public.verification_review r
    where r.verification_submission_id =
            v_submission.verification_submission_id
      and r.submission_version =
            v_submission.current_version
      and r.review_status = 'in_review'
    for update;

    if not found then
      raise sqlstate 'PT409'
        using message =
          'No active reviewer record exists for this submission.';
    end if;

    if v_decision = 'returned_for_action' then
      if v_comment is null then
        raise sqlstate 'PT400'
          using message =
            'A return-for-action comment is required.';
      end if;

      v_due_date := vision_private.verification_review_date(
        p_input,
        'resubmission_due_date',
        true
      );

      update public.verification_review
      set
        review_status = 'returned_for_action',
        decision_comment = v_comment,
        resubmission_due_date = v_due_date,
        decided_at = clock_timestamp(),
        updated_at = clock_timestamp()
      where verification_review_id =
        v_review.verification_review_id;

    elsif v_decision = 'verified' then
      v_valid_from := vision_private.verification_review_date(
        p_input,
        'valid_from',
        true
      );

      v_valid_until := vision_private.verification_review_date(
        p_input,
        'valid_until',
        true
      );

      if v_valid_until < v_valid_from then
        raise sqlstate 'PT400'
          using message =
            'valid_until must be on or after valid_from.';
      end if;

      v_conditions := vision_private.verification_conditions(
        p_input
      );

      v_reference := upper(
        coalesce(
          vision_private.verification_text(
            p_input,
            'verification_reference',
            100,
            false
          ),
          'VOS-VER-'
          || to_char(
            clock_timestamp() at time zone
              'Africa/Johannesburg',
            'YYYY'
          )
          || '-'
          || lpad(
            v_review.verification_review_id::text,
            6,
            '0'
          )
        )
      );

      if v_reference !~
        '^VOS-[A-Z0-9-]+-[0-9]{4}-[0-9]{6,}$' then
        raise sqlstate 'PT400'
          using message =
            'Invalid verification_reference.';
      end if;

      update public.verification_review
      set
        review_status = 'verified',
        decision_comment = v_comment,
        verification_reference = v_reference,
        valid_from = v_valid_from,
        valid_until = v_valid_until,
        conditions = v_conditions,
        decided_at = clock_timestamp(),
        updated_at = clock_timestamp()
      where verification_review_id =
        v_review.verification_review_id;

    else
      if v_comment is null then
        raise sqlstate 'PT400'
          using message =
            'A not-verified reason is required.';
      end if;

      update public.verification_review
      set
        review_status = 'not_verified',
        decision_comment = v_comment,
        decided_at = clock_timestamp(),
        updated_at = clock_timestamp()
      where verification_review_id =
        v_review.verification_review_id;
    end if;

    update public.verification_submission
    set
      status = v_decision,
      updated_at = clock_timestamp(),
      revision = revision + 1
    where verification_submission_id =
      v_submission.verification_submission_id;

    insert into public.verification_submission_event (
      verification_submission_id,
      submission_version,
      event_type,
      event_summary,
      actor_user_id
    )
    values (
      v_submission.verification_submission_id,
      v_submission.current_version,
      v_decision,
      case v_decision
        when 'returned_for_action' then
          'Returned for action by '
          || v_review.reviewer_name
          || '.'
        when 'verified' then
          'Verified in simulation by '
          || v_review.reviewer_name
          || '.'
        else
          'Marked not verified in simulation by '
          || v_review.reviewer_name
          || '.'
      end,
      v_user_id
    );

    perform vision_private.verification_write_audit(
      v_business_id,
      v_user_id,
      'UPDATE',
      'verification_submission',
      v_submission.verification_submission_id::text,
      'Reviewer simulation decision: '
      || v_decision
      || ' for '
      || v_submission.submission_reference
      || '.'
    );

    select *
    into v_review
    from public.verification_review r
    where r.verification_review_id =
      v_review.verification_review_id;

    return jsonb_build_object(
      'review',
      jsonb_build_object(
        'verification_review_id',
          v_review.verification_review_id,
        'review_status', v_review.review_status,
        'reviewer_name', v_review.reviewer_name,
        'decision_comment', v_review.decision_comment,
        'resubmission_due_date',
          v_review.resubmission_due_date,
        'verification_reference',
          v_review.verification_reference,
        'valid_from', v_review.valid_from,
        'valid_until', v_review.valid_until,
        'conditions', v_review.conditions,
        'decided_at', v_review.decided_at
      )
    );
  end if;

  raise sqlstate 'PT400'
    using message =
      'Unknown Verification Reviewer operation.';
end;
$$;


revoke all on function public.verification_reviewer_workspace(
  text,
  jsonb
)
from public, anon;

grant execute on function public.verification_reviewer_workspace(
  text,
  jsonb
)
to authenticated;

notify pgrst, 'reload schema';

commit;