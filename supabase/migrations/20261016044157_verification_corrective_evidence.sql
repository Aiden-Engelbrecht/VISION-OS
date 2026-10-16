begin;

-- ============================================================================
-- VERIFICATION HUB — PHASE 7H CORRECTIVE EVIDENCE
-- ============================================================================
-- Corrective evidence remains separate from the original submitted evidence.
-- When the owner resubmits, the evidence is frozen against the new submission
-- version and a NERVE summary is included in the immutable version snapshot.
-- ============================================================================

do $$
begin
  if to_regclass(
    'public.verification_corrective_action'
  ) is null then
    raise exception
      'Apply the Verification corrective-action migration first.';
  end if;

  if to_regclass(
    'public.verification_submission_version'
  ) is null then
    raise exception
      'Apply the Verification package foundation migration first.';
  end if;
end;
$$;


create table public.verification_corrective_evidence (
  verification_corrective_evidence_id integer
    generated always as identity
    primary key,

  business_id integer not null
    references public.business(business_id)
    on delete restrict,

  verification_submission_id integer not null
    references public.verification_submission(
      verification_submission_id
    )
    on delete restrict,

  verification_corrective_action_id integer not null
    references public.verification_corrective_action(
      verification_corrective_action_id
    )
    on delete restrict,

  source_submission_version integer not null,

  frozen_submission_version integer,

  file_name varchar(255) not null,

  file_type varchar(150) not null,

  byte_size integer not null,

  storage_path text not null,

  content_sha256 varchar(64) not null,

  correction_note text not null,

  nerve_summary text not null,

  uploaded_by integer not null
    references public.system_user(user_id)
    on delete restrict,

  uploaded_at timestamptz not null
    default clock_timestamp(),

  constraint verification_corrective_evidence_source_version_valid
    check (
      source_submission_version > 0
    ),

  constraint verification_corrective_evidence_frozen_version_valid
    check (
      frozen_submission_version is null
      or frozen_submission_version >
        source_submission_version
    ),

  constraint verification_corrective_evidence_file_name_valid
    check (
      char_length(
        btrim(file_name)
      ) between 1 and 255
    ),

  constraint verification_corrective_evidence_file_type_valid
    check (
      file_type in (
        'application/pdf',
        'image/png',
        'image/jpeg',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    ),

  constraint verification_corrective_evidence_byte_size_valid
    check (
      byte_size between 1 and 10485760
    ),

  constraint verification_corrective_evidence_storage_path_valid
    check (
      char_length(
        btrim(storage_path)
      ) between 1 and 1000
    ),

  constraint verification_corrective_evidence_sha_valid
    check (
      content_sha256 ~ '^[0-9a-f]{64}$'
    ),

  constraint verification_corrective_evidence_note_valid
    check (
      char_length(
        btrim(correction_note)
      ) between 20 and 1500
    ),

  constraint verification_corrective_evidence_summary_valid
    check (
      char_length(
        btrim(nerve_summary)
      ) between 20 and 2500
    ),

  unique (storage_path)
);


create index verification_corrective_evidence_action_idx
  on public.verification_corrective_evidence (
    verification_corrective_action_id,
    uploaded_at desc
  );


create index verification_corrective_evidence_submission_idx
  on public.verification_corrective_evidence (
    verification_submission_id,
    source_submission_version,
    frozen_submission_version
  );


alter table public.verification_corrective_evidence
  enable row level security;


revoke all
on table public.verification_corrective_evidence
from public, anon, authenticated;


grant
  select,
  insert,
  update,
  delete
on table public.verification_corrective_evidence
to service_role;


do $$
declare
  v_sequence text;
begin
  v_sequence := pg_get_serial_sequence(
    'public.verification_corrective_evidence',
    'verification_corrective_evidence_id'
  );

  if v_sequence is not null then
    execute format(
      'revoke all on sequence %s from public, anon, authenticated',
      v_sequence
    );

    execute format(
      'grant usage, select on sequence %s to service_role',
      v_sequence
    );
  end if;
end;
$$;


comment on table public.verification_corrective_evidence is
  'Owner evidence uploaded in response to a simulated verification review. Evidence becomes immutable when frozen into the next submission version.';


comment on column
  public.verification_corrective_evidence.frozen_submission_version is
  'The resubmitted version containing this corrective evidence. Null while the owner is still working.';


-- ============================================================================
-- FROZEN RECORDS CANNOT BE CHANGED
-- ============================================================================

create or replace function
vision_private.protect_frozen_verification_corrective_evidence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.frozen_submission_version is not null then
    raise sqlstate 'PT409'
      using message =
        'Frozen corrective evidence cannot be changed or deleted.';
  end if;

  return case
    when tg_op = 'DELETE' then old
    else new
  end;
end;
$$;


revoke all on function
vision_private.protect_frozen_verification_corrective_evidence()
from public, anon, authenticated;


create trigger protect_frozen_verification_corrective_evidence
before update or delete
on public.verification_corrective_evidence
for each row
execute function
vision_private.protect_frozen_verification_corrective_evidence();


-- ============================================================================
-- RESUBMISSION VALIDATION AND NERVE SNAPSHOT
-- ============================================================================

create or replace function
vision_private.prepare_verification_corrective_resubmission()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_action public.verification_corrective_action%rowtype;
  v_evidence_count integer;
  v_manifest jsonb;
  v_summary text;
begin
  if new.version_number <= 1 then
    return new;
  end if;

  select action.*
  into v_action
  from public.verification_corrective_action action
  where action.verification_submission_id =
      new.verification_submission_id
    and action.submission_version =
      new.version_number - 1;

  if not found then
    return new;
  end if;

  if v_action.status <> 'completed' then
    raise sqlstate 'PT409'
      using message =
        'Complete the corrective action before resubmitting.';
  end if;

  select
    count(*)::integer,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'corrective_evidence_id',
            evidence.verification_corrective_evidence_id,
          'file_name',
            evidence.file_name,
          'file_type',
            evidence.file_type,
          'byte_size',
            evidence.byte_size,
          'correction_note',
            evidence.correction_note,
          'nerve_summary',
            evidence.nerve_summary,
          'uploaded_at',
            evidence.uploaded_at,
          'content_sha256',
            evidence.content_sha256
        )
        order by
          evidence.verification_corrective_evidence_id
      ),
      '[]'::jsonb
    ),
    string_agg(
      '- '
      || evidence.file_name
      || ': '
      || evidence.nerve_summary,
      E'\n'
      order by
        evidence.verification_corrective_evidence_id
    )
  into
    v_evidence_count,
    v_manifest,
    v_summary
  from public.verification_corrective_evidence evidence
  where evidence.verification_corrective_action_id =
      v_action.verification_corrective_action_id
    and evidence.frozen_submission_version is null;

  if coalesce(
    v_evidence_count,
    0
  ) = 0 then
    raise sqlstate 'PT409'
      using message =
        'Attach at least one corrective evidence file before resubmitting.';
  end if;

  new.snapshot :=
    coalesce(
      new.snapshot,
      '{}'::jsonb
    )
    ||
    jsonb_build_object(
      'corrective_response',
      jsonb_build_object(
        'source_submission_version',
          v_action.submission_version,
        'corrective_action_id',
          v_action.verification_corrective_action_id,
        'evidence_count',
          v_evidence_count,
        'compiled_at',
          clock_timestamp(),
        'compiled_by',
          'VISION-OS NERVE',
        'summary',
          left(
            coalesce(
              v_summary,
              'Corrective evidence was supplied.'
            ),
            4000
          ),
        'evidence',
          v_manifest
      )
    );

  new.declaration :=
    new.declaration
    || E'\n\n'
    || 'NERVE corrective evidence summary'
    || E'\n'
    || left(
      coalesce(
        v_summary,
        'Corrective evidence was supplied.'
      ),
      2000
    );

  return new;
end;
$$;


revoke all on function
vision_private.prepare_verification_corrective_resubmission()
from public, anon, authenticated;


create trigger prepare_verification_corrective_resubmission
before insert
on public.verification_submission_version
for each row
execute function
vision_private.prepare_verification_corrective_resubmission();


-- ============================================================================
-- FREEZE EVIDENCE AFTER THE VERSION IS SUCCESSFULLY CREATED
-- ============================================================================

create or replace function
vision_private.freeze_verification_corrective_evidence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.version_number <= 1 then
    return new;
  end if;

  update public.verification_corrective_evidence
  set frozen_submission_version =
    new.version_number
  where verification_submission_id =
      new.verification_submission_id
    and source_submission_version =
      new.version_number - 1
    and frozen_submission_version is null;

  return new;
end;
$$;


revoke all on function
vision_private.freeze_verification_corrective_evidence()
from public, anon, authenticated;


create trigger freeze_verification_corrective_evidence
after insert
on public.verification_submission_version
for each row
execute function
vision_private.freeze_verification_corrective_evidence();

commit;