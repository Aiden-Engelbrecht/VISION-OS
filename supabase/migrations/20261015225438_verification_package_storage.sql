begin;

-- Manual Supabase setup required:
-- Storage → New bucket → vision-verification-packages
-- Keep “Public bucket” OFF.

alter table public.verification_submission_event
  drop constraint verification_submission_event_type_valid;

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
      'decision_letter_generated'
    )
  );

commit;