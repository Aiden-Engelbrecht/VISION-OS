begin;

with created_actions as (
  insert into public.verification_corrective_action (
    business_id,
    verification_submission_id,
    verification_review_id,
    submission_version,
    action_title,
    description,
    due_date,
    status
  )
  select
    submission.business_id,
    submission.verification_submission_id,
    review.verification_review_id,
    review.submission_version,
    'Address reviewer feedback for ' ||
      submission.submission_reference,
    coalesce(
      review.decision_comment,
      'The reviewer returned this submission for further action.'
    ),
    coalesce(
      review.resubmission_due_date,
      current_date + 14
    ),
    'open'
  from public.verification_submission as submission
  join public.verification_review as review
    on review.verification_submission_id =
      submission.verification_submission_id
   and review.submission_version =
      submission.current_version
  where submission.status = 'returned_for_action'
    and review.review_status = 'returned_for_action'
    and not exists (
      select 1
      from public.verification_corrective_action as action
      where action.verification_review_id =
        review.verification_review_id
    )
  returning
    verification_submission_id,
    submission_version
)

insert into public.verification_submission_event (
  verification_submission_id,
  submission_version,
  event_type,
  event_summary
)
select
  created_actions.verification_submission_id,
  created_actions.submission_version,
  'returned_for_action',
  'Corrective action created for reviewer feedback.'
from created_actions;

notify pgrst, 'reload schema';

commit;