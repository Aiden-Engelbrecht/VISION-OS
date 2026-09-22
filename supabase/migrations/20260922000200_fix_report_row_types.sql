begin;

create or replace function vision_private.report_rows(
  b integer,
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
declare
  today date := (
    statement_timestamp()
    at time zone 'Africa/Johannesburg'
  )::date;

begin

  if k = 'invoices' then

    return query
    select
      f.transaction_id,
      f.issue_date,
      f.status::text,
      f.overdue,

      jsonb_build_object(
        'reference', f.reference_number,
        'customer', f.customer_name,
        'status', f.status,
        'payment_status', f.payment_status,
        'issue_date', f.issue_date,
        'due_date', f.due_date,
        'amount', f.amount,
        'paid_amount', f.paid_amount,
        'outstanding_amount', f.outstanding_amount,
        'overdue', f.overdue
      )

    from vision_private.fin_rows as f

    where f.business_id = b
      and f.kind = 'invoice';

  elsif k = 'cash' then

    return query
    select
      f.transaction_id,
      f.occurred_on,
      f.kind::text,
      false,

      jsonb_build_object(
        'reference', f.reference_number,
        'kind', f.kind,
        'customer', f.customer_name,
        'branch', f.branch_name,
        'date', f.occurred_on,

        'cash_in',
          case
            when f.category = 'cash_in'
              then f.amount
            else '0.00'
          end,

        'cash_out',
          case
            when f.category = 'cash_out'
              then f.amount
            else '0.00'
          end,

        'description', f.description
      )

    from vision_private.fin_rows as f

    where f.business_id = b
      and f.status = 'posted'
      and f.kind in (
        'payment',
        'income',
        'expense'
      );

  elsif k = 'projects' then

    return query
    select
      p.project_id,
      p.start_date,
      p.status::text,
      false,

      jsonb_build_object(
        'project_id', p.project_id,
        'project_name', p.project_name,
        'status', p.status,
        'start_date', p.start_date,
        'end_date', p.end_date,
        'budget', p.budget::text
      )

    from public.project as p

    where p.business_id = b;

  elsif k = 'tasks' then

    return query
    select
      t.task_id,
      t.due_date,
      t.status::text,

      coalesce(
        t.due_date < today
        and lower(t.status::text) not in (
          'done',
          'completed',
          'cancelled',
          'canceled'
        )
        and nullif(
          to_jsonb(t) ->> 'completed_at',
          ''
        ) is null,
        false
      ),

      jsonb_build_object(
        'task_id', t.task_id,
        'task_title', t.task_title,
        'project_name', p.project_name,
        'status', t.status,
        'priority', t.priority,
        'due_date', t.due_date,

        'overdue',
          coalesce(
            t.due_date < today
            and lower(t.status::text) not in (
              'done',
              'completed',
              'cancelled',
              'canceled'
            )
            and nullif(
              to_jsonb(t) ->> 'completed_at',
              ''
            ) is null,
            false
          )
      )

    from public.task as t

    join public.project as p
      on p.project_id = t.project_id

    where p.business_id = b

      and coalesce(
        (
          to_jsonb(t) ->> 'is_archived'
        )::boolean,
        false
      ) = false

      and nullif(
        to_jsonb(t) ->> 'archived_at',
        ''
      ) is null;

  elsif k = 'compliance' then

    return query
    select
      r.requirement_id,
      r.next_due_date,

      coalesce(
        latest.compliance_status::text,
        'not_assessed'::text
      ),

      coalesce(
        f.is_active
        and r.next_due_date < today,
        false
      ),

      jsonb_build_object(
        'requirement_id', r.requirement_id,
        'framework_name', f.framework_name,
        'framework_active', f.is_active,
        'requirement_title', r.requirement_title,
        'priority', r.priority,
        'next_due_date', r.next_due_date,

        'latest_status',
          latest.compliance_status,

        'latest_score',
          latest.compliance_score::text,

        'last_assessed_at',
          latest.performed_at,

        'overdue',
          coalesce(
            f.is_active
            and r.next_due_date < today,
            false
          )
      )

    from public.compliance_requirement as r

    join public.compliance_framework as f
      using (framework_id)

    left join lateral (
      select
        c.compliance_status,
        c.compliance_score,
        c.performed_at

      from public.compliance_check as c

      where c.requirement_id = r.requirement_id

      order by
        c.performed_at desc,
        c.check_id desc

      limit 1
    ) as latest on true

    where f.business_id = b;

  elsif k = 'actions' then

    return query
    select
      a.action_id,
      a.due_date,
      a.status::text,

      coalesce(
        a.due_date < today
        and a.status::text <> 'completed',
        false
      ),

      jsonb_build_object(
        'action_id', a.action_id,
        'action_title', a.action_title,
        'framework_name', f.framework_name,
        'status', a.status,
        'due_date', a.due_date,
        'completed_at', a.completed_at,

        'overdue',
          coalesce(
            a.due_date < today
            and a.status::text <> 'completed',
            false
          )
      )

    from public.corrective_action as a

    join public.compliance_check as c
      using (check_id)

    join public.compliance_requirement as r
      using (requirement_id)

    join public.compliance_framework as f
      using (framework_id)

    where f.business_id = b;

  elsif k = 'customers' then

    return query
    select
      c.customer_id,

      (
        c.created_at
        at time zone 'Africa/Johannesburg'
      )::date,

      case
        when c.is_active then 'active'::text
        else 'inactive'::text
      end,

      false,

      jsonb_build_object(
        'customer_id', c.customer_id,
        'customer_name', c.customer_name,
        'email', c.email,
        'phone', c.phone,
        'contract_status', c.contract_status,
        'is_active', c.is_active,
        'created_at', c.created_at
      )

    from public.customer as c

    where c.business_id = b;

  elsif k = 'interactions' then

    return query
    select
      i.interaction_id,

      (
        i.interaction_date
        at time zone 'Africa/Johannesburg'
      )::date,

      i.interaction_type::text,
      false,

      jsonb_build_object(
        'interaction_id', i.interaction_id,
        'customer_name', c.customer_name,
        'interaction_type', i.interaction_type,
        'interaction_date', i.interaction_date
      )

    from public.customer_interaction as i

    join public.customer as c
      using (customer_id)

    where c.business_id = b

      and nullif(
        to_jsonb(i) ->> 'voided_at',
        ''
      ) is null

      and coalesce(
        (
          to_jsonb(i) ->> 'is_void'
        )::boolean,
        false
      ) = false;

  else

    raise sqlstate 'PT400'
      using message = 'Unknown report type';

  end if;

end;
$$;

commit;