-- ============================================================
-- VISION-OS
-- Allow Business Owners to review manager task submissions
-- ============================================================

create or replace function
vision_private.guard_task_completion_review()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  submission_record
    public.task_completion_submission%rowtype;

  reviewer_is_owner boolean;
begin
  if tg_op <> 'INSERT' then
    raise sqlstate 'PT409'
      using message =
        'A recorded review decision is immutable.';
  end if;

  select *
  into submission_record
  from public.task_completion_submission
  where task_completion_submission_id =
      new.task_completion_submission_id
    and business_id =
      new.business_id
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message =
        'Completion submission not found.';
  end if;

  if submission_record.status <> 'submitted' then
    raise sqlstate 'PT409'
      using message =
        'Only a submitted task can be reviewed.';
  end if;

  reviewer_is_owner := exists (
    select 1
    from public.system_user reviewer
    join public.user_role reviewer_role
      on reviewer_role.user_id =
        reviewer.user_id
    join public.role role_record
      on role_record.role_id =
        reviewer_role.role_id
    where reviewer.user_id =
        new.manager_user_id
      and reviewer.business_id =
        new.business_id
      and reviewer.is_active
      and role_record.role_name =
        'Business Owner'
  );

  if submission_record.manager_user_id
       <> new.manager_user_id
     and not reviewer_is_owner
  then
    raise sqlstate 'PT403'
      using message =
        'This reviewer is not responsible for the submission.';
  end if;

  if submission_record.employee_user_id =
       new.manager_user_id
  then
    raise sqlstate 'PT403'
      using message =
        'A user cannot approve their own work.';
  end if;

  if new.decision = 'returned'
     and (
       new.feedback is null
       or length(btrim(new.feedback)) = 0
     )
  then
    raise sqlstate 'PT400'
      using message =
        'Feedback is required when returning work.';
  end if;

  new.reviewed_at := clock_timestamp();
  new.created_at := new.reviewed_at;

  return new;
end;
$function$;


create or replace function
public.team_work_decide_review(
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  business_id_value integer;
  user_id_value integer;

  reviewer_is_owner boolean;
  can_review boolean;

  submission_id_value integer;
  decision_value text;
  feedback_value text;

  submission_record
    public.task_completion_submission%rowtype;

  review_record
    public.task_completion_review%rowtype;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null
     or jsonb_typeof(p_input) <> 'object'
  then
    raise sqlstate 'PT400'
      using message =
        'Send a JSON object.';
  end if;

  perform vision_private.fields(
    p_input,
    array[
      'task_completion_submission_id',
      'decision',
      'feedback'
    ]
  );

    select
      su.business_id,
      su.user_id
    into
      business_id_value,
      user_id_value
    from public.system_user su
    join public.business business_record
    on business_record.business_id =
      su.business_id
    where su.auth_user_id =
        auth.uid()
      and su.is_active
      and business_record.is_active
    for share of su, business_record;
    
  if user_id_value is null then
    raise sqlstate 'PT403'
      using message =
        'An active business account is required.';
  end if;

  can_review :=
    vision_private.has_permission(
      user_id_value,
      'team_work.review'
    );

  if not can_review then
    raise sqlstate 'PT403'
      using message =
        'Task review permission is required.';
  end if;

  reviewer_is_owner := exists (
    select 1
    from public.user_role user_role_record
    join public.role role_record
      on role_record.role_id =
        user_role_record.role_id
    where user_role_record.user_id =
        user_id_value
      and role_record.role_name =
        'Business Owner'
  );

  submission_id_value :=
    vision_private.pm_int(
      p_input,
      'task_completion_submission_id',
      1,
      2147483647
    );

  decision_value :=
    vision_private.pm_choice(
      p_input,
      'decision',
      array[
        'approved',
        'returned'
      ]
    );

  feedback_value :=
    vision_private.txt(
      p_input,
      'feedback',
      5000
    );

  select *
  into submission_record
  from public.task_completion_submission submission
  where submission.task_completion_submission_id =
      submission_id_value
    and submission.business_id =
      business_id_value
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message =
        'The submitted work was not found.';
  end if;

  if not reviewer_is_owner
     and submission_record.manager_user_id
       <> user_id_value
  then
    raise sqlstate 'PT404'
      using message =
        'Assigned review was not found.';
  end if;

  if submission_record.employee_user_id =
       user_id_value
  then
    raise sqlstate 'PT403'
      using message =
        'You cannot review your own work.';
  end if;

  if submission_record.status <> 'submitted' then
    raise sqlstate 'PT409'
      using message =
        'This submission is no longer awaiting review.';
  end if;

  if decision_value = 'returned'
     and (
       feedback_value is null
       or length(btrim(feedback_value)) = 0
     )
  then
    raise sqlstate 'PT400'
      using message =
        'Explain what must be corrected.';
  end if;

  insert into public.task_completion_review (
    business_id,
    task_completion_submission_id,
    manager_user_id,
    decision,
    feedback
  )
  values (
    business_id_value,
    submission_id_value,
    user_id_value,
    decision_value,
    feedback_value
  )
  returning *
  into review_record;

  return jsonb_build_object(
    'review',
    to_jsonb(review_record)
  );
end;
$function$;

revoke all
on function public.team_work_decide_review(jsonb)
from public;

revoke all
on function public.team_work_decide_review(jsonb)
from anon;

grant execute
on function public.team_work_decide_review(jsonb)
to authenticated;

comment on function
public.team_work_decide_review(jsonb)
is
  'Records Team Work decisions. Assigned managers may review their employee submissions, while Business Owners may review submitted manager work.';