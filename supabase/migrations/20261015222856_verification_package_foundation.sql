begin;

-- Phase 7A:
-- Freeze the evidence attached to each submitted verification version.
-- Reserve secure records for the generated owner package and reviewer decision
-- letter that will be added in Phase 7B.
--
-- Important:
-- Existing historical submissions are intentionally not backfilled. We cannot
-- truthfully reconstruct the exact evidence that was available at their original
-- submission time. New versions created after this migration are frozen correctly.

create table public.verification_submission_evidence (
  verification_submission_evidence_id integer
    generated always as identity
    primary key,

  business_id integer not null
    references public.business (business_id)
    on delete restrict,

  verification_submission_id integer not null
    references public.verification_submission (verification_submission_id)
    on delete restrict,

  submission_version integer not null
    check (submission_version >= 1),

  document_id integer not null
    references public.document (document_id)
    on delete restrict,

  requirement_id integer not null
    references public.compliance_requirement (requirement_id)
    on delete restrict,

  file_name varchar(200) not null,

  file_type varchar(100) not null,

  storage_path text not null,

  document_version_number integer not null
    check (document_version_number >= 1),

  uploaded_at timestamptz not null,

  captured_at timestamptz not null
    default clock_timestamp(),

  constraint verification_submission_evidence_unique_document
    unique (
      verification_submission_id,
      submission_version,
      document_id
    )
);

create index verification_submission_evidence_submission_idx
  on public.verification_submission_evidence (
    verification_submission_id,
    submission_version
  );

create index verification_submission_evidence_business_idx
  on public.verification_submission_evidence (
    business_id,
    captured_at desc
  );

comment on table public.verification_submission_evidence is
  'Immutable evidence manifest captured automatically when a verification submission version is created.';

comment on column public.verification_submission_evidence.storage_path is
  'Frozen storage reference captured at submission time. Original uploaded files are never stamped or altered.';

create table public.verification_package_document (
  verification_package_document_id integer
    generated always as identity
    primary key,

  business_id integer not null
    references public.business (business_id)
    on delete restrict,

  verification_submission_id integer not null
    references public.verification_submission (verification_submission_id)
    on delete restrict,

  submission_version integer not null
    check (submission_version >= 1),

  package_document_type text not null
    check (
      package_document_type in (
        'owner_submission_package',
        'reviewer_decision_letter'
      )
    ),

  file_name varchar(200) not null,

  file_type varchar(100) not null
    default 'application/pdf'
    check (file_type = 'application/pdf'),

  storage_path text not null
    unique,

  content_sha256 char(64) not null
    check (content_sha256 ~ '^[0-9a-f]{64}$'),

  document_metadata jsonb not null
    default '{}'::jsonb
    check (jsonb_typeof(document_metadata) = 'object'),

  generated_at timestamptz not null
    default clock_timestamp(),

  generated_by integer null
    references public.system_user (user_id)
    on delete set null,

  constraint verification_package_document_unique_type
    unique (
      verification_submission_id,
      submission_version,
      package_document_type
    )
);

create index verification_package_document_submission_idx
  on public.verification_package_document (
    verification_submission_id,
    submission_version,
    generated_at desc
  );

create index verification_package_document_business_idx
  on public.verification_package_document (
    business_id,
    generated_at desc
  );

comment on table public.verification_package_document is
  'Secure record of a generated VISION-OS simulation PDF. Original owner evidence remains separate and unchanged.';

comment on column public.verification_package_document.package_document_type is
  'owner_submission_package is the frozen owner package. reviewer_decision_letter is the formal simulated reviewer response.';

alter table public.verification_submission_evidence
  enable row level security;

alter table public.verification_package_document
  enable row level security;

revoke all on table public.verification_submission_evidence
  from public, anon, authenticated;

revoke all on table public.verification_package_document
  from public, anon, authenticated;

-- Captures only the newest ready version of each document chain.
-- The trigger runs immediately after a submission version is created, so a later
-- upload cannot silently change what the reviewer received.
create or replace function vision_private.capture_verification_submission_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.verification_submission_evidence (
    business_id,
    verification_submission_id,
    submission_version,
    document_id,
    requirement_id,
    file_name,
    file_type,
    storage_path,
    document_version_number,
    uploaded_at
  )
  select
    submission.business_id,
    new.verification_submission_id,
    new.version_number,
    source_document.document_id,
    source_document.requirement_id,
    source_document.file_name,
    source_document.file_type,
    source_document.storage_path,
    source_document.version_number,
    source_document.uploaded_at
  from public.verification_submission as submission
  join public.verification_scheme as scheme
    on scheme.verification_scheme_id =
      submission.verification_scheme_id
  join public.document as source_document
    on source_document.business_id = submission.business_id
  join public.compliance_requirement as requirement
    on requirement.requirement_id =
      source_document.requirement_id
   and requirement.framework_id = scheme.framework_id
  where submission.verification_submission_id =
      new.verification_submission_id
    and source_document.upload_state = 'ready'
    and source_document.storage_path is not null
    and not exists (
      select 1
      from public.document as newer_document
      where newer_document.business_id =
          source_document.business_id
        and newer_document.requirement_id =
          source_document.requirement_id
        and newer_document.upload_state = 'ready'
        and coalesce(
          newer_document.root_document_id,
          newer_document.document_id
        ) = coalesce(
          source_document.root_document_id,
          source_document.document_id
        )
        and (
          newer_document.version_number,
          newer_document.document_id
        ) > (
          source_document.version_number,
          source_document.document_id
        )
    )
  on conflict (
    verification_submission_id,
    submission_version,
    document_id
  ) do nothing;

  return new;
end;
$$;

revoke all on function
  vision_private.capture_verification_submission_evidence()
  from public, anon, authenticated;

drop trigger if exists
  capture_verification_submission_evidence
  on public.verification_submission_version;

create trigger capture_verification_submission_evidence
after insert
on public.verification_submission_version
for each row
execute function
  vision_private.capture_verification_submission_evidence();

notify pgrst, 'reload schema';

commit;