begin;

-- ============================================================================
-- VERIFICATION HUB — AUDITED REQUEST WITHDRAWAL
-- ============================================================================
-- Withdrawal is a terminal, non-destructive workflow state.
--
-- The migration:
--   - preserves frozen submission versions, packages and evidence;
--   - preserves completed reviewer decisions;
--   - closes an active in-review record;
--   - cancels an open corrective action;
--   - records the owner, time and reason;
--   - writes submission-event and audit-log records;
--   - marks outstanding verification notifications as read.
-- ============================================================================

do $$
begin
  if to_regclass(
    'public.verification_submission'
  ) is null
  or to_regclass(
    'public.verification_submission_event'
  ) is null
  or to_regclass(
    'public.verification_review'
  ) is null
  or to_regclass(
    'public.verification_corrective_action'
  ) is null then
    raise exception
      'Apply the Verification Hub migrations before request withdrawal.';
  end if;

  if to_regprocedure(
    'vision_private.verification_hub_context(text)'
  ) is null then
    raise exception
      'The Verification Hub authorization helper is missing.';
  end if;

  if to_regprocedure(
    'vision_private.verification_write_audit(integer,integer,text,text,text,text)'
  ) is null then
    raise exception
      'The Verification Hub audit helper is missing.';
  end if;
end;
$$;


-- ============================================================================
-- SUBMISSION WITHDRAWAL RECORD
-- ============================================================================

alter table public.verification_submission
  add column withdrawn_at timestamptz,
  add column withdrawn_by integer
    references public.system_user(user_id)
    on delete restrict,
  add column withdrawal_reason text;


alter table public.verification_submission
  drop constraint
    if exists verification_submission_status_valid;

alter table public.verification_submission
  add constraint verification_submission_status_valid
  check (
    status in (
      'draft',
      'submitted',
      'under_review',
      'returned_for_action',
      'verified',
      'not_verified',
      'expired',
      'withdrawn'
    )
  );


alter table public.verification_submission
  drop constraint
    if exists verification_submission_declaration_state_valid;

alter table public.verification_submission
  add constraint
    verification_submission_declaration_state_valid
  check (
    (
      current_version = 0
      and status in (
        'draft',
        'withdrawn'
      )
      and declaration is null
      and declared_at is null
      and submitted_at is null
    )
    or
    (
      current_version > 0
      and status <> 'draft'
      and declaration is not null
      and declared_at is not null
      and submitted_at is not null
    )
  );


alter table public.verification_submission
  add constraint verification_submission_withdrawal_valid
  check (
    (
      status = 'withdrawn'
      and withdrawn_at is not null
      and withdrawn_by is not null
      and withdrawal_reason is not null
      and char_length(
        btrim(withdrawal_reason)
      ) between 10 and 1000
    )
    or
    (
      status <> 'withdrawn'
      and withdrawn_at is null
      and withdrawn_by is null
      and withdrawal_reason is null
    )
  );


-- ============================================================================
-- ACTIVE REVIEW CLOSURE
-- ============================================================================

alter table public.verification_review
  drop constraint
    if exists verification_review_status_valid;

alter table public.verification_review
  add constraint verification_review_status_valid
  check (
    review_status in (
      'in_review',
      'returned_for_action',
      'verified',
      'not_verified',
      'withdrawn'
    )
  );


alter table public.verification_review
  drop constraint
    if exists verification_review_decision_state_valid;

alter table public.verification_review
  add constraint verification_review_decision_state_valid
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
      review_status = 'withdrawn'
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
  );


-- ============================================================================
-- CORRECTIVE-ACTION CANCELLATION
-- ============================================================================

alter table public.verification_corrective_action
  add column cancelled_at timestamptz,
  add column cancelled_by integer
    references public.system_user(user_id)
    on delete restrict,
  add column cancellation_reason text;


alter table public.verification_corrective_action
  drop constraint
    if exists verification_corrective_action_status_valid;

alter table public.verification_corrective_action
  add constraint verification_corrective_action_status_valid
  check (
    status in (
      'open',
      'in_progress',
      'completed',
      'cancelled'
    )
  );


alter table public.verification_corrective_action
  add constraint
    verification_corrective_action_cancellation_valid
  check (
    (
      status = 'cancelled'
      and cancelled_at is not null
      and cancelled_by is not null
      and cancellation_reason is not null
      and char_length(
        btrim(cancellation_reason)
      ) between 10 and 1000
      and completed_at is null
      and completed_by is null
    )
    or
    (
      status <> 'cancelled'
      and cancelled_at is null
      and cancelled_by is null
      and cancellation_reason is null
    )
  );


-- ============================================================================
-- SUBMISSION EVENT
-- ============================================================================

alter table public.verification_submission_event
  drop constraint
    if exists verification_submission_event_type_valid;

alter table public.verification_submission_event
  add constraint verification_submission_event_type_valid
  check (
    event_type in (
      'draft_created',
      'submitted',
      'under_review',
      'returned_for_action',
      'resubmitted',
      'verified',
      'not_verified',
      'expired',
      'package_compiled',
      'decision_letter_generated',
      'withdrawn'
    )
  );


-- ============================================================================
-- OWNER WITHDRAWAL RPC
-- ============================================================================

create or replace function
public.withdraw_verification_submission(
  p_submission_id integer,
  p_reason text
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

  v_reason text;
  v_action_id integer;

  v_submission
    public.verification_submission%rowtype;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_submission_id is null
     or p_submission_id < 1 then
    raise sqlstate 'PT400'
      using message =
        'A valid verification submission ID is required.';
  end if;

  v_reason := nullif(
    btrim(p_reason),
    ''
  );

  if v_reason is null
     or char_length(v_reason) < 10
     or char_length(v_reason) > 1000 then
    raise sqlstate 'PT400'
      using message =
        'Withdrawal reason must contain 10 to 1000 characters.';
  end if;

  v_context :=
    vision_private.verification_hub_context(
      'verification_hub.manage'
    );

  v_business_id :=
    (v_context ->> 'business_id')::integer;

  v_user_id :=
    (v_context ->> 'user_id')::integer;


  select submission.*
  into v_submission
  from public.verification_submission as submission
  where submission.verification_submission_id =
      p_submission_id
    and submission.business_id =
      v_business_id
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message =
        'Verification submission not found.';
  end if;


  if v_submission.status = 'withdrawn' then
    raise sqlstate 'PT409'
      using message =
        'This verification request has already been withdrawn.';
  end if;


  if v_submission.status not in (
    'draft',
    'submitted',
    'under_review',
    'returned_for_action'
  ) then
    raise sqlstate 'PT409'
      using message =
        'A completed verification decision cannot be withdrawn.';
  end if;


  -- Close only an active review. A returned-for-action review remains
  -- preserved as the reviewer decision that preceded withdrawal.
  if v_submission.status = 'under_review' then
    update public.verification_review
    set
      review_status = 'withdrawn',
      updated_at = clock_timestamp()
    where verification_submission_id =
        v_submission.verification_submission_id
      and submission_version =
        v_submission.current_version
      and review_status = 'in_review';

    if not found then
      raise sqlstate 'PT409'
        using message =
          'The active reviewer record could not be closed.';
    end if;
  end if;


  -- Cancel only unfinished corrective work. Completed corrective work
  -- remains preserved as completed history.
  if v_submission.status = 'returned_for_action' then
    update public.verification_corrective_action
    set
      status = 'cancelled',
      cancelled_at = clock_timestamp(),
      cancelled_by = v_user_id,
      cancellation_reason = v_reason,
      updated_at = clock_timestamp()
    where verification_submission_id =
        v_submission.verification_submission_id
      and submission_version =
        v_submission.current_version
      and status in (
        'open',
        'in_progress'
      )
    returning
      verification_corrective_action_id
    into v_action_id;
  end if;


  update public.verification_submission
  set
    status = 'withdrawn',
    withdrawn_at = clock_timestamp(),
    withdrawn_by = v_user_id,
    withdrawal_reason = v_reason,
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
    nullif(
      v_submission.current_version,
      0
    ),
    'withdrawn',
    'Verification request withdrawn by the Business Owner. '
    || 'Frozen versions, packages, evidence and reviewer history '
    || 'were preserved.',
    v_user_id
  );


  -- Remove obsolete reminders from the unread bell without deleting them.
  if to_regclass(
    'public.notification'
  ) is not null then
    update public.notification
    set is_read = true
    where business_id =
        v_business_id
      and not is_read
      and (
        (
          entity_name =
            'verification_submission'
          and entity_id =
            v_submission.verification_submission_id
        )
        or
        (
          v_action_id is not null
          and entity_name =
            'verification_corrective_action'
          and entity_id =
            v_action_id
        )
      );
  end if;


  perform vision_private.verification_write_audit(
    v_business_id,
    v_user_id,
    'UPDATE',
    'verification_submission',
    v_submission.verification_submission_id::text,
    left(
      'Withdrew Verification Hub request '
      || v_submission.submission_reference
      || '. Reason: '
      || v_reason,
      2000
    )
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
      'withdrawn_at',
        v_submission.withdrawn_at,
      'withdrawn_by',
        v_submission.withdrawn_by,
      'withdrawal_reason',
        v_submission.withdrawal_reason
    )
  );
end;
$$;


revoke all on function
  public.withdraw_verification_submission(
    integer,
    text
  )
from public, anon, authenticated;

grant execute on function
  public.withdraw_verification_submission(
    integer,
    text
  )
to authenticated;


notify pgrst, 'reload schema';

commit;