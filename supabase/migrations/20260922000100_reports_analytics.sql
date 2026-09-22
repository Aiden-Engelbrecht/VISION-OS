begin;

create table public.report (
  report_id integer generated always as identity primary key,

  business_id integer not null
    references public.business(business_id),

  requested_by integer not null
    references public.system_user(user_id),

  report_type text not null check (
    report_type in (
      'invoices',
      'cash',
      'projects',
      'tasks',
      'compliance',
      'actions',
      'customers',
      'interactions'
    )
  ),

  output_format text not null default 'json'
    check (output_format = 'json'),

  storage_path text,
  scheduled_at timestamptz,

  generated_at timestamptz not null
    default statement_timestamp(),

  title varchar(160) not null,

  filters jsonb not null,
  snapshot jsonb not null,

  request_id uuid not null,
  request_payload jsonb not null,

  unique (business_id, requested_by, request_id),

  check (jsonb_typeof(snapshot) = 'object'),

  check (
    octet_length(snapshot::text) <= 2097152
  )
);

create index report_history_idx
  on public.report (
    business_id,
    requested_by,
    report_id desc
  );

alter table public.report enable row level security;

revoke all on public.report
  from public, anon, authenticated;

revoke all on sequence public.report_report_id_seq
  from public, anon, authenticated;


-- New report permissions.

insert into public.permission (
  permission_code,
  description
)
values
  (
    'reports.read',
    'Read business-wide analytics and own saved reports; source permissions also required'
  ),
  (
    'reports.generate',
    'Generate immutable report snapshots'
  ),
  (
    'reports.export',
    'Export own report snapshots as CSV or PDF'
  )
on conflict (permission_code) do nothing;

insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role as r
cross join public.permission as p
where r.role_name in (
  'Business Owner',
  'Manager'
)
and p.permission_code in (
  'reports.read',
  'reports.generate',
  'reports.export'
)
on conflict (role_id, permission_id) do nothing;


-- Fixed report templates.
-- No user-supplied SQL, table names or column names are executed.

create function vision_private.report_catalog()
returns table (
  kind text,
  label text,
  permission_code text,
  extra_permission text,
  date_basis text,
  columns text[]
)
language sql
immutable
set search_path = ''
as $$
  values
    (
      'invoices',
      'Invoices',
      'finance.read',
      null::text,
      'issue_date',
      array[
        'reference',
        'customer',
        'status',
        'payment_status',
        'issue_date',
        'due_date',
        'amount',
        'paid_amount',
        'outstanding_amount',
        'overdue'
      ]
    ),
    (
      'cash',
      'Cash movement',
      'finance.read',
      null::text,
      'occurred_on',
      array[
        'reference',
        'kind',
        'customer',
        'branch',
        'date',
        'cash_in',
        'cash_out',
        'description'
      ]
    ),
    (
      'projects',
      'Projects',
      'projects.read',
      null::text,
      'start_date',
      array[
        'project_id',
        'project_name',
        'status',
        'start_date',
        'end_date',
        'budget'
      ]
    ),
    (
      'tasks',
      'Tasks',
      'projects.read',
      'projects.manage',
      'due_date',
      array[
        'task_id',
        'task_title',
        'project_name',
        'status',
        'priority',
        'due_date',
        'overdue'
      ]
    ),
    (
      'compliance',
      'Compliance requirements',
      'compliance.frameworks.read',
      null::text,
      'next_due_date',
      array[
        'requirement_id',
        'framework_name',
        'framework_active',
        'requirement_title',
        'priority',
        'next_due_date',
        'latest_status',
        'latest_score',
        'last_assessed_at',
        'overdue'
      ]
    ),
    (
      'actions',
      'Corrective actions',
      'corrective_actions.read',
      'corrective_actions.manage',
      'due_date',
      array[
        'action_id',
        'action_title',
        'framework_name',
        'status',
        'due_date',
        'completed_at',
        'overdue'
      ]
    ),
    (
      'customers',
      'Customers',
      'crm.read',
      null::text,
      'created_at',
      array[
        'customer_id',
        'customer_name',
        'email',
        'phone',
        'contract_status',
        'is_active',
        'created_at'
      ]
    ),
    (
      'interactions',
      'Customer interactions',
      'crm.read',
      null::text,
      'interaction_date',
      array[
        'interaction_id',
        'customer_name',
        'interaction_type',
        'interaction_date'
      ]
    );
$$;


create function vision_private.report_allowed(
  u integer,
  k text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select
        vision_private.has_permission(
          u,
          c.permission_code
        )
        and (
          c.extra_permission is null
          or vision_private.has_permission(
            u,
            c.extra_permission
          )
        )
      from vision_private.report_catalog() as c
      where c.kind = k
    ),
    false
  );
$$;


-- Produce only explicitly selected report fields.
-- Every branch is scoped to the authenticated business.

create function vision_private.report_rows(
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
      f.status,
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
      f.kind,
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
        latest.compliance_status,
        'not_assessed'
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
        when c.is_active then 'active'
        else 'inactive'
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


-- Aggregate the full filtered result, then paginate the rows.

create function vision_private.report_dataset(
  b integer,
  k text,
  f jsonb,
  lim integer,
  offst integer
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with rows as materialized (
    select *
    from vision_private.report_rows(b, k) as r

    where (
      f ->> 'from_date' is null
      or r.record_date >= (
        f ->> 'from_date'
      )::date
    )

    and (
      f ->> 'to_date' is null
      or r.record_date <= (
        f ->> 'to_date'
      )::date
    )

    and (
      coalesce(f ->> 'q', '') = ''
      or position(
        lower(f ->> 'q')
        in lower(r.payload::text)
      ) > 0
    )

    and (
      f ->> 'status' is null
      or r.row_status = f ->> 'status'
    )
  ),

  page as (
    select *
    from rows

    order by
      record_date desc nulls last,
      row_id desc

    limit lim
    offset offst
  ),

  states as (
    select
      coalesce(
        row_status,
        'unspecified'
      ) as s,

      count(*) as n

    from rows
    group by 1
  ),

  months as (
    select
      to_char(
        record_date,
        'YYYY-MM'
      ) as month,

      count(*) as records,

      coalesce(
        sum(
          (
            payload ->> 'cash_in'
          )::numeric
        ),
        0
      )::text as cash_in,

      coalesce(
        sum(
          (
            payload ->> 'cash_out'
          )::numeric
        ),
        0
      )::text as cash_out

    from rows
    where record_date is not null

    group by 1
    order by 1
  )

  select jsonb_build_object(
    'report_type', k,
    'filters', f,
    'as_of', statement_timestamp(),

    'date_basis',
      (
        select date_basis
        from vision_private.report_catalog()
        where kind = k
      ),

    'columns',
      (
        select to_jsonb(columns)
        from vision_private.report_catalog()
        where kind = k
      ),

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

        'by_status',
          coalesce(
            (
              select jsonb_object_agg(s, n)
              from states
            ),
            '{}'::jsonb
          ),

        'paid_amount',
          (
            select coalesce(
              sum(
                (
                  payload ->> 'paid_amount'
                )::numeric
              ),
              0
            )::text
            from rows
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
                (
                  payload ->> 'cash_in'
                )::numeric
              ),
              0
            )::text
            from rows
          ),

        'cash_out',
          (
            select coalesce(
              sum(
                (
                  payload ->> 'cash_out'
                )::numeric
              ),
              0
            )::text
            from rows
          ),

        'net_cash_movement',
          (
            select (
              coalesce(
                sum(
                  (
                    payload ->> 'cash_in'
                  )::numeric
                ),
                0
              )
              -
              coalesce(
                sum(
                  (
                    payload ->> 'cash_out'
                  )::numeric
                ),
                0
              )
            )::text

            from rows
          )
      ),

    'monthly',
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(months)
            order by month
          )
          from months
        ),
        '[]'::jsonb
      ),

    'rows',
      coalesce(
        (
          select jsonb_agg(
            payload
            order by
              record_date desc nulls last,
              row_id desc
          )
          from page
        ),
        '[]'::jsonb
      ),

    'pagination',
      jsonb_build_object(
        'limit', lim,
        'offset', offst,

        'total',
          (
            select count(*)
            from rows
          )
      )
  );
$$;


create function public.reports_workspace(
  p_operation text,
  p_input jsonb default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b integer;
  u integer;

  k text;
  f jsonb;

  d1 date;
  d2 date;

  l integer;
  o integer;

  saved public.report%rowtype;

  rid integer;
  req uuid;
  v_title text;

  result jsonb;
  cat record;
  cards jsonb := '{}';

begin

  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in';
  end if;

  select
    su.business_id,
    su.user_id

  into b, u

  from public.system_user as su

  join public.business as biz
    on biz.business_id = su.business_id

  where su.auth_user_id = auth.uid()
    and su.is_active
    and biz.is_active

  for share of su, biz;

  if u is null then
    raise sqlstate 'PT403'
      using message = 'Business access unavailable';
  end if;

  if not vision_private.has_permission(
    u,
    'reports.read'
  ) then
    raise sqlstate 'PT403'
      using message = 'Reports access denied';
  end if;

  if p_input is null
    or jsonb_typeof(p_input) <> 'object'
  then
    raise sqlstate 'PT400'
      using message = 'Expected a JSON object';
  end if;


  if p_operation = 'catalog' then

    perform vision_private.fields(
      p_input,
      array[]::text[]
    );

    return jsonb_build_object(
      'reports',
        coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'report_type', c.kind,
                'label', c.label,
                'date_basis', c.date_basis,
                'columns', c.columns
              )
              order by c.kind
            )

            from vision_private.report_catalog() as c

            where vision_private.report_allowed(
              u,
              c.kind
            )
          ),
          '[]'::jsonb
        ),

      'max_snapshot_rows', 1000
    );

  end if;


  if p_operation in ('detail', 'export') then

    perform vision_private.fields(
      p_input,
      array['id']
    );

    rid := vision_private.fin_int(
      p_input,
      'id'
    );

    if rid is null or rid < 1 then
      raise sqlstate 'PT400'
        using message = 'Invalid report ID';
    end if;

    select *
    into saved

    from public.report

    where report_id = rid
      and business_id = b
      and requested_by = u;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Report not found';
    end if;

    if not vision_private.report_allowed(
      u,
      saved.report_type
    ) then
      raise sqlstate 'PT403'
        using message = 'Source module access denied';
    end if;

    if p_operation = 'export'
      and not vision_private.has_permission(
        u,
        'reports.export'
      )
    then
      raise sqlstate 'PT403'
        using message = 'Export access denied';
    end if;

    return jsonb_build_object(
      'report',
      to_jsonb(saved) - 'request_payload'
    );

  end if;


  if p_operation = 'history' then

    perform vision_private.fields(
      p_input,
      array['limit', 'offset']
    );

  elsif p_operation = 'preview' then

    perform vision_private.fields(
      p_input,
      array[
        'report_type',
        'from_date',
        'to_date',
        'q',
        'status',
        'limit',
        'offset'
      ]
    );

  elsif p_operation = 'generate' then

    perform vision_private.fields(
      p_input,
      array[
        'report_type',
        'from_date',
        'to_date',
        'q',
        'status',
        'title',
        'request_id'
      ]
    );

  elsif p_operation = 'dashboard' then

    perform vision_private.fields(
      p_input,
      array['from_date', 'to_date']
    );

  else

    raise sqlstate 'PT400'
      using message = 'Unknown reports operation';

  end if;


  l := vision_private.fin_int(
    p_input,
    'limit',
    25
  );

  o := vision_private.fin_int(
    p_input,
    'offset',
    0
  );

  if l not between 1 and 100
    or o not between 0 and 1000000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid pagination';
  end if;


  if p_operation = 'history' then

    return jsonb_build_object(
      'reports',
        coalesce(
          (
            select jsonb_agg(
              x.item
              order by x.id desc
            )

            from (
              select
                r.report_id as id,

                to_jsonb(r)
                  - 'snapshot'
                  - 'request_payload' as item

              from public.report as r

              where r.business_id = b
                and r.requested_by = u

                and vision_private.report_allowed(
                  u,
                  r.report_type
                )

              order by r.report_id desc

              limit l
              offset o
            ) as x
          ),
          '[]'::jsonb
        ),

      'pagination',
        jsonb_build_object(
          'limit', l,
          'offset', o,

          'total',
            (
              select count(*)

              from public.report as r

              where r.business_id = b
                and r.requested_by = u

                and vision_private.report_allowed(
                  u,
                  r.report_type
                )
            )
        )
    );

  end if;


  d1 := vision_private.day(
    p_input,
    'from_date'
  );

  d2 := vision_private.day(
    p_input,
    'to_date'
  );

  if (d1 is null) <> (d2 is null)
    or d1 > d2
    or d2 - d1 > 366
  then
    raise sqlstate 'PT400'
      using message =
        'Provide both dates, in order, spanning at most 367 days';
  end if;

  f := jsonb_strip_nulls(
    jsonb_build_object(
      'from_date', d1,
      'to_date', d2,

      'q',
        vision_private.txt(
          p_input,
          'q',
          200
        ),

      'status',
        vision_private.txt(
          p_input,
          'status',
          50
        )
    )
  );


  if p_operation = 'dashboard' then

    for cat in
      select *
      from vision_private.report_catalog()
    loop

      if vision_private.report_allowed(
        u,
        cat.kind
      ) then

        result := vision_private.report_dataset(
          b,
          cat.kind,
          f,
          0,
          0
        );

        cards := cards || jsonb_build_object(
          cat.kind,
          result - 'rows' - 'pagination'
        );

      end if;

    end loop;

    return jsonb_build_object(
      'business_id', b,
      'as_of', statement_timestamp(),
      'modules', cards
    );

  end if;


  k := vision_private.txt(
    p_input,
    'report_type',
    40,
    true
  );

  if not exists (
    select 1
    from vision_private.report_catalog()
    where kind = k
  ) then
    raise sqlstate 'PT400'
      using message = 'Unknown report type';
  end if;

  if not vision_private.report_allowed(u, k) then
    raise sqlstate 'PT403'
      using message = 'Source module access denied';
  end if;


  if p_operation = 'preview' then

    return vision_private.report_dataset(
      b,
      k,
      f,
      l,
      o
    );

  end if;


  if not vision_private.has_permission(
    u,
    'reports.generate'
  ) then
    raise sqlstate 'PT403'
      using message = 'Report generation denied';
  end if;

  v_title := vision_private.txt(
    p_input,
    'title',
    160,
    true
  );

  begin

    req := vision_private.txt(
      p_input,
      'request_id',
      36,
      true
    )::uuid;

  exception
    when invalid_text_representation then

      raise sqlstate 'PT400'
        using message = 'Invalid request ID';

  end;


  -- Serialize snapshot creation for the business.
  -- A repeated request ID cannot create two reports.

  perform pg_advisory_xact_lock(
    22092026,
    b
  );

  select *
  into saved

  from public.report

  where business_id = b
    and requested_by = u
    and request_id = req;

  if found then

    if saved.request_payload <> p_input then
      raise sqlstate 'PT409'
        using message =
          'Request ID already used with different input';
    end if;

    return jsonb_build_object(
      'report',
        to_jsonb(saved) - 'request_payload',

      'replayed',
        true
    );

  end if;


  -- Database quota also applies to direct RPC calls.
  -- Exact replays above do not consume another quota slot.

  if (
    select count(*)

    from public.report

    where business_id = b
      and requested_by = u

      and generated_at >= (
        date_trunc(
          'day',
          statement_timestamp() at time zone 'UTC'
        ) at time zone 'UTC'
      )
  ) >= 50 then

    raise sqlstate 'PT429'
      using message =
        'Daily limit of 50 saved reports reached';

  end if;


  result := vision_private.report_dataset(
    b,
    k,
    f,
    1000,
    0
  );

  if (
    result #>> '{summary,total}'
  )::integer > 1000 then

    raise sqlstate 'PT409'
      using message =
        'More than 1000 rows. Narrow the filters before saving';

  end if;

  result := result || jsonb_build_object(
    'business_id', b,

    'business_name',
      (
        select business_name
        from public.business
        where business_id = b
      )
  );

  if octet_length(result::text) > 2097152 then

    raise sqlstate 'PT409'
      using message =
        'Report exceeds 2 MiB. Narrow the filters';

  end if;


  insert into public.report (
    business_id,
    requested_by,
    report_type,
    title,
    filters,
    snapshot,
    request_id,
    request_payload
  )
  values (
    b,
    u,
    k,
    v_title,
    f,
    result,
    req,
    p_input
  )
  returning *
  into saved;


  insert into public.audit_log (
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    action_date
  )
  values (
    b,
    u,
    'CREATE',
    'report',
    saved.report_id::text,
    'Generated report: ' || k,
    statement_timestamp()
  );


  return jsonb_build_object(
    'report',
      to_jsonb(saved) - 'request_payload',

    'replayed',
      false
  );

end;
$$;


revoke all on function
  vision_private.report_catalog()
from public, anon, authenticated;

revoke all on function
  vision_private.report_allowed(integer, text)
from public, anon, authenticated;

revoke all on function
  vision_private.report_rows(integer, text)
from public, anon, authenticated;

revoke all on function
  vision_private.report_dataset(
    integer,
    text,
    jsonb,
    integer,
    integer
  )
from public, anon, authenticated;

revoke all on function
  public.reports_workspace(text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.reports_workspace(text, jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;