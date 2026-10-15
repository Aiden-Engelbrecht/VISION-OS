-- ============================================================================
-- VERIFICATION HUB — PHASE 6 READ-ONLY SMOKE TEST
-- ============================================================================
-- Change these IDs only if your active Business Owner is not business 1/user 1.
-- Run this file in the Supabase SQL Editor.
-- It does not insert, update, or delete data.
-- ============================================================================

with parameters as (
  select
    1::integer as business_id,
    1::integer as user_id
),

nerve_context as (
  select vision_private.nerve_context(
    parameters.business_id,
    parameters.user_id
  ) as payload
  from parameters
),

verification_dataset as (
  select
    payload -> 'modules' -> 'verification' as dataset
  from nerve_context
),

checks as (
  select
    'NERVE context has the Verification Hub module' as check_name,

    (
      jsonb_typeof(dataset) = 'object'
      and dataset ->> 'kind' = 'verification'
    ) as passed,

    coalesce(
      dataset ->> 'source_id',
      'Verification module was not returned.'
    ) as detail
  from verification_dataset

  union all

  select
    'Verification dataset has the required NERVE summary fields',

    (
      jsonb_typeof(dataset -> 'summary' -> 'total') = 'number'
      and jsonb_typeof(
        dataset -> 'summary' -> 'overdue'
      ) = 'number'
      and jsonb_typeof(
        dataset -> 'summary' -> 'due_next_14_days'
      ) = 'number'
      and jsonb_typeof(
        dataset -> 'summary' -> 'evidence_visibility'
      ) = 'boolean'
    ),

    coalesce(
      (dataset -> 'summary')::text,
      'Verification summary was not returned.'
    )
  from verification_dataset

  union all

  select
    'Every Verification Hub record is marked as simulated',

    coalesce(
      (
        select bool_and(
          record_item.value -> 'is_simulated'
            = 'true'::jsonb
        )
        from verification_dataset
        cross join lateral jsonb_array_elements(
          dataset -> 'records'
        ) as record_item(value)
      ),
      true
    ),

    'Verification records must never be presented as real authority approval.'
  from verification_dataset

  union all

  select
    'Every Verification Hub record has a valid NERVE source ID',

    coalesce(
      (
        select bool_and(
          coalesce(
            record_item.value ->> 'source_id',
            ''
          ) ~ '^verification:[0-9]+$'
        )
        from verification_dataset
        cross join lateral jsonb_array_elements(
          dataset -> 'records'
        ) as record_item(value)
      ),
      true
    ),

    'Expected format: verification:<submission-id>.'
  from verification_dataset

  union all

  select
    'Verified records include a simulated reference and validity date',

    not exists (
      select 1
      from verification_dataset
      cross join lateral jsonb_array_elements(
        dataset -> 'records'
      ) as record_item(value)
      where record_item.value ->> 'submission_status' = 'verified'
        and (
          nullif(
            record_item.value ->> 'verification_reference',
            ''
          ) is null
          or nullif(
            record_item.value ->> 'valid_until',
            ''
          ) is null
        )
    ),

    'A verified record must still be described as simulated.'
  from verification_dataset

  union all

  select
    'Notification category supports Verification Hub records',

    exists (
      select 1
      from pg_constraint
      where conrelid = 'public.notification'::regclass
        and conname = 'notification_category_check'
        and pg_get_constraintdef(oid) like '%verification%'
    ),

    'notification.category accepts verification.'
  from parameters

  union all

  select
    'Notification entity types support Verification Hub records',

    exists (
      select 1
      from pg_constraint
      where conrelid = 'public.notification'::regclass
        and conname = 'notification_entity_name_check'
        and pg_get_constraintdef(oid)
          like '%verification_submission%'
        and pg_get_constraintdef(oid)
          like '%verification_corrective_action%'
    ),

    'Verification submissions and corrective actions are supported.'
  from parameters

  union all

  select
    'Hourly Verification Hub reminder job is scheduled',

    exists (
      select 1
      from cron.job
      where jobname = 'vision-verification-hub-reminders'
    ),

    'Returned-for-action reminders run hourly.'
  from parameters
)

select
  case
    when passed then 'PASS'
    else 'FAIL'
  end as result,

  check_name,
  detail
from checks
order by
  passed,
  check_name;