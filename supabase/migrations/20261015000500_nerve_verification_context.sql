begin;

do $$
begin
  if to_regclass(
    'public.verification_submission'
  ) is null then
    raise exception
      'Apply Verification Hub migrations first.';
  end if;

  if to_regclass(
    'public.verification_corrective_action'
  ) is null then
    raise exception
      'Apply the Verification corrective-loop migration first.';
  end if;

  if to_regprocedure(
    'vision_private.nerve_context(integer,integer)'
  ) is null then
    raise exception
      'Apply the NERVE backend migration first.';
  end if;
end
$$;

create or replace function vision_private.nerve_allowed(
  u integer,
  k text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when k = 'verification' then
      vision_private.has_permission(
        u,
        'verification_hub.read'
      )
    else
      vision_private.report_allowed(u, k)
      or (
        k = 'tasks'
        and vision_private.has_permission(
          u,
          'projects.read'
        )
      )
      or (
        k = 'actions'
        and vision_private.has_permission(
          u,
          'corrective_actions.read'
        )
      )
  end;
$$;

create or replace function vision_private.nerve_rows(
  b integer,
  u integer,
  k text
)
returns table (
  row_id integer,
  record_date date,
  row_status text,
  overdue boolean,
  payload jsonb
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if k = 'verification' then
    if not vision_private.nerve_allowed(u, k) then
      return;
    end if;

    return query
    select
      submission.verification_submission_id,

      coalesce(
        action.due_date,
        review.resubmission_due_date,
        review.valid_until,
        submission.submitted_at::date,
        submission.created_at::date
      ) as record_date,

      submission.status::text,

      (
        submission.status = 'returned_for_action'
        and coalesce(action.status, 'open') <> 'completed'
      )
      or (
        coalesce(
          action.due_date,
          review.resubmission_due_date
        ) < (
          statement_timestamp()
          at time zone 'Africa/Johannesburg'
        )::date
        and submission.status not in (
          'verified',
          'not_verified'
        )
      )
      or (
        submission.status = 'verified'
        and review.valid_until is not null
        and review.valid_until < (
          statement_timestamp()
          at time zone 'Africa/Johannesburg'
        )::date
      ) as overdue,

      jsonb_build_object(
        'source_id',
        'verification:' ||
          submission.verification_submission_id,

        'verification_submission_id',
        submission.verification_submission_id,

        'submission_reference',
        submission.submission_reference,

        'submission_status',
        submission.status,

        'submission_version',
        submission.current_version,

        'scheme_id',
        scheme.verification_scheme_id,

        'scheme_name',
        scheme.scheme_name,

        'authority_name',
        scheme.authority_name,

        'verification_mode',
        scheme.verification_mode,

        'is_simulated',
        scheme.is_simulated,

        'submitted_at',
        submission.submitted_at,

        'review_status',
        review.review_status,

        'reviewer_name',
        review.reviewer_name,

        'reviewer_comment',
        case
          when review.decision_comment is null then null
          else left(review.decision_comment, 1500)
        end,

        'resubmission_due_date',
        review.resubmission_due_date,

        'verification_reference',
        review.verification_reference,

        'valid_from',
        review.valid_from,

        'valid_until',
        review.valid_until,

        'corrective_action_id',
        action.verification_corrective_action_id,

        'corrective_action_status',
        action.status,

        'corrective_action_due_date',
        action.due_date,

        'next_due_date',
        coalesce(
          action.due_date,
          review.resubmission_due_date,
          review.valid_until
        )
      )

    from public.verification_submission as submission

    join public.verification_scheme as scheme
      on scheme.verification_scheme_id =
        submission.verification_scheme_id
     and scheme.business_id = submission.business_id

    left join lateral (
      select
        reviewer.verification_review_id,
        reviewer.review_status,
        reviewer.reviewer_name,
        reviewer.decision_comment,
        reviewer.resubmission_due_date,
        reviewer.verification_reference,
        reviewer.valid_from,
        reviewer.valid_until
      from public.verification_review as reviewer
      where reviewer.verification_submission_id =
        submission.verification_submission_id
        and reviewer.submission_version =
          submission.current_version
      order by
        reviewer.created_at desc,
        reviewer.verification_review_id desc
      limit 1
    ) as review
      on true

    left join lateral (
      select
        corrective.verification_corrective_action_id,
        corrective.status,
        corrective.due_date
      from public.verification_corrective_action
        as corrective
      where corrective.verification_submission_id =
        submission.verification_submission_id
        and corrective.submission_version =
          submission.current_version
      order by
        corrective.created_at desc,
        corrective.verification_corrective_action_id desc
      limit 1
    ) as action
      on true

    where submission.business_id = b;

    return;
  end if;

  return query
  select
    report.row_id,
    report.record_date,
    report.row_status::text,
    coalesce(report.overdue, false),

    (
      report.payload
      - 'email'
      - 'phone'
      - 'description'
    )
    ||
    jsonb_build_object(
      'source_id',
      k || ':' || report.row_id
    )
    ||
    case
      when k = 'compliance' then
        jsonb_build_object(
          'framework_id',
          (
            select requirement.framework_id
            from public.compliance_requirement as requirement
            where requirement.requirement_id =
              report.row_id
          ),

          'requirement_description',
          (
            select left(
              requirement.description,
              1500
            )
            from public.compliance_requirement
              as requirement
            where requirement.requirement_id =
              report.row_id
          ),

          'latest_findings',
          (
            select left(
              check_record.findings,
              1500
            )
            from public.compliance_check
              as check_record
            where check_record.requirement_id =
              report.row_id
            order by
              check_record.performed_at desc,
              check_record.check_id desc
            limit 1
          ),

          'ready_evidence_count',
          case
            when vision_private.has_permission(
              u,
              'compliance.documents.read'
            ) then (
              select count(*)
              from public.document as document_record
              where document_record.business_id = b
                and document_record.requirement_id =
                  report.row_id
                and document_record.upload_state = 'ready'
            )
            else null
          end
        )
      else '{}'::jsonb
    end

  from vision_private.report_rows(b, k) as report

  where vision_private.nerve_allowed(u, k)

    and (
      k <> 'tasks'
      or vision_private.has_permission(
        u,
        'projects.manage'
      )
      or exists (
        select 1
        from public.task as task_record
        where task_record.task_id = report.row_id
          and task_record.assigned_user_id = u
      )
    )

    and (
      k <> 'actions'
      or vision_private.has_permission(
        u,
        'corrective_actions.manage'
      )
      or exists (
        select 1
        from public.corrective_action
          as corrective_action
        where corrective_action.action_id =
          report.row_id
          and corrective_action.assigned_user_id = u
      )
    );
end;
$$;

create or replace function vision_private.nerve_dataset(
  b integer,
  u integer,
  k text,
  q text,
  offst integer
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with rows as materialized (
    select *
    from vision_private.nerve_rows(b, u, k)
      as row_record
    where
      q = ''
      or position(
        lower(q)
        in lower(row_record.payload::text)
      ) > 0
  ),

  states as (
    select
      row_status,
      count(*) as n
    from rows
    group by row_status
  ),

  page as (
    select *
    from rows
    order by
      overdue desc,
      record_date asc nulls last,
      row_id
    limit 10
    offset offst
  )

  select jsonb_build_object(
    'kind',
    k,

    'source_id',
    case
      when q = '' then 'summary:' || k
      else 'query:' || k || ':' || md5(q)
    end,

    'as_of',
    statement_timestamp(),

    'scope',
    case
      when (
        k = 'tasks'
        and not vision_private.has_permission(
          u,
          'projects.manage'
        )
      )
      or (
        k = 'actions'
        and not vision_private.has_permission(
          u,
          'corrective_actions.manage'
        )
      ) then 'assigned_to_you'
      else 'business'
    end,

    'query',
    q,

    'offset',
    offst,

    'limit',
    10,

    'summary',
    jsonb_build_object(
      'total',
      (
        select count(*)
        from rows
      ),

      'overdue',
      (
        select count(*)
        from rows
        where overdue
      ),

      'due_next_14_days',
      (
        select count(*)
        from rows
        where k in (
          'compliance',
          'tasks',
          'actions',
          'invoices',
          'verification'
        )
        and coalesce(
          (payload ->> 'next_due_date')::date,
          (payload ->> 'due_date')::date
        )
        between (
          statement_timestamp()
          at time zone 'Africa/Johannesburg'
        )::date
        and (
          statement_timestamp()
          at time zone 'Africa/Johannesburg'
        )::date + 14

        and (
          k <> 'compliance'
          or (
            payload ->> 'framework_active'
          )::boolean
        )

        and (
          k <> 'invoices'
          or (
            row_status = 'issued'
            and (
              payload ->> 'outstanding_amount'
            )::numeric > 0
          )
        )

        and (
          k not in (
            'tasks',
            'actions'
          )
          or row_status not in (
            'done',
            'completed',
            'cancelled',
            'canceled'
          )
        )
      ),

      'by_status',
      coalesce(
        (
          select jsonb_object_agg(
            coalesce(row_status, 'unspecified'),
            n
          )
          from states
        ),
        '{}'::jsonb
      ),

      'outstanding_amount',
      (
        select coalesce(
          sum(
            (
              payload ->> 'outstanding_amount'
            )::numeric
          ),
          0
        )::text
        from rows
      ),

      'cash_in',
      (
        select coalesce(
          sum(
            (payload ->> 'cash_in')::numeric
          ),
          0
        )::text
        from rows
      ),

      'cash_out',
      (
        select coalesce(
          sum(
            (payload ->> 'cash_out')::numeric
          ),
          0
        )::text
        from rows
      ),

      'unassessed_active',
      (
        select count(*)
        from rows
        where k = 'compliance'
          and (
            payload ->> 'framework_active'
          )::boolean
          and payload ->> 'latest_status' is null
      ),

      'missing_evidence_active',
      (
        select count(*)
        from rows
        where k = 'compliance'
          and (
            payload ->> 'framework_active'
          )::boolean
          and (
            payload ->> 'ready_evidence_count'
          )::integer = 0
      ),

      'non_compliant_active',
      (
        select count(*)
        from rows
        where k = 'compliance'
          and (
            payload ->> 'framework_active'
          )::boolean
          and payload ->> 'latest_status' =
            'non_compliant'
      ),

      'partially_compliant_active',
      (
        select count(*)
        from rows
        where k = 'compliance'
          and (
            payload ->> 'framework_active'
          )::boolean
          and payload ->> 'latest_status' =
            'partially_compliant'
      ),

      'evidence_visibility',
      vision_private.has_permission(
        u,
        'compliance.documents.read'
      )
    ),

    'records',
    coalesce(
      (
        select jsonb_agg(
          payload
          order by
            overdue desc,
            record_date asc nulls last,
            row_id
        )
        from page
      ),
      '[]'::jsonb
    ),

    'has_more',
    (
      select count(*)
      from rows
    ) > offst + 10
  );
$$;

create or replace function vision_private.nerve_context(
  b integer,
  u integer
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  catalog_record record;
  modules jsonb := '{}';
begin
  for catalog_record in
    select *
    from vision_private.report_catalog()
  loop
    if vision_private.nerve_allowed(
      u,
      catalog_record.kind
    ) then
      modules := modules ||
        jsonb_build_object(
          catalog_record.kind,
          vision_private.nerve_dataset(
            b,
            u,
            catalog_record.kind,
            '',
            0
          )
        );
    end if;
  end loop;

  if vision_private.nerve_allowed(
    u,
    'verification'
  ) then
    modules := modules ||
      jsonb_build_object(
        'verification',
        vision_private.nerve_dataset(
          b,
          u,
          'verification',
          '',
          0
        )
      );
  end if;

  return jsonb_build_object(
    'business_id',
    b,

    'user_id',
    u,

    'scope_hash',
    vision_private.nerve_scope(u),

    'business_name',
    (
      select business_name
      from public.business
      where business_id = b
    ),

    'as_of',
    statement_timestamp(),

    'timezone',
    'Africa/Johannesburg',

    'modules',
    modules,

    'coverage',
    jsonb_build_object(
      'aggregates',
      'All currently authorised records',

      'record_samples',
      '10 per source; additional records available through search',

      'evidence',
      'Ready upload counts only; no document content analysis',

      'regulations',
      'Recorded requirements only; no live regulatory verification',

      'verification',
      'Simulation records only; not real authority approval'
    )
  );
end;
$$;

revoke all on function
  vision_private.nerve_allowed(integer, text),
  vision_private.nerve_rows(
    integer,
    integer,
    text
  ),
  vision_private.nerve_dataset(
    integer,
    integer,
    text,
    text,
    integer
  ),
  vision_private.nerve_context(
    integer,
    integer
  )
from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;