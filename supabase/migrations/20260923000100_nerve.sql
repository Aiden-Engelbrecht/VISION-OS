begin;

do $$
begin
  if to_regprocedure(
    'vision_private.report_rows(integer,text)'
  ) is null then
    raise exception 'Apply Reports backend first';
  end if;

  if to_regclass('public.ai_interaction') is not null then
    raise exception
      'ai_interaction already exists; compare schema before applying this migration';
  end if;
end
$$;

create table vision_private.nerve_secret (
  singleton boolean primary key
    default true
    check (singleton),

  secret_hash text not null
    check (secret_hash ~ '^[0-9a-f]{64}$')
);

create table public.nerve_settings (
  business_id integer primary key
    references public.business,

  enabled boolean not null default false,

  updated_at timestamptz not null default now(),

  updated_by integer not null
    references public.system_user
);

create table public.nerve_conversation (
  conversation_id uuid primary key,

  business_id integer not null
    references public.business,

  user_id integer not null
    references public.system_user,

  title varchar(120) not null,

  scope_hash text not null,

  created_at timestamptz not null default now(),

  unique (
    conversation_id,
    business_id,
    user_id
  )
);

create table public.ai_interaction (
  ai_interaction_id bigint
    generated always as identity
    primary key,

  request_id uuid not null unique,

  conversation_id uuid not null,

  business_id integer not null,

  user_id integer not null,

  document_id integer
    references public.document,

  check_id integer
    references public.compliance_check,

  interaction_type text not null
    check (
      interaction_type in (
        'chat',
        'briefing'
      )
    ),

  prompt_summary text not null
    check (
      length(prompt_summary)
      between 1 and 4000
    ),

  response_summary text,

  result jsonb,

  state text not null
    check (
      state in (
        'pending',
        'completed',
        'failed'
      )
    ),

  claim_id uuid not null,

  lease_until timestamptz not null,

  model text,

  error_code text,

  created_at timestamptz not null default now(),

  completed_at timestamptz,

  foreign key (
    conversation_id,
    business_id,
    user_id
  )
    references public.nerve_conversation (
      conversation_id,
      business_id,
      user_id
    )
    on delete cascade
);

create index nerve_history
  on public.nerve_conversation (
    business_id,
    user_id,
    created_at desc
  );

create index nerve_messages
  on public.ai_interaction (
    conversation_id,
    ai_interaction_id
  );

create table vision_private.nerve_usage (
  business_id integer not null,

  user_id integer not null,

  usage_day date not null,

  attempts integer not null,

  primary key (
    business_id,
    user_id,
    usage_day
  )
);

alter table public.nerve_settings
  enable row level security;

alter table public.nerve_conversation
  enable row level security;

alter table public.ai_interaction
  enable row level security;

revoke all on
  public.nerve_settings,
  public.nerve_conversation,
  public.ai_interaction,
  vision_private.nerve_secret,
  vision_private.nerve_usage
from public, anon, authenticated;

revoke all on sequence
  public.ai_interaction_ai_interaction_id_seq
from public, anon, authenticated;

insert into public.permission (
  permission_code,
  description
)
values
  (
    'nerve.read',
    'Read NERVE pulse using current source permissions'
  ),
  (
    'nerve.chat',
    'Use private AI conversations'
  ),
  (
    'nerve.insights',
    'Generate an AI business briefing'
  ),
  (
    'nerve.manage',
    'Enable or disable business AI data processing'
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
where
  (
    r.role_name in (
      'Business Owner',
      'Manager'
    )
    and p.permission_code in (
      'nerve.read',
      'nerve.chat',
      'nerve.insights'
    )
  )
  or
  (
    r.role_name = 'Operations Staff'
    and p.permission_code in (
      'nerve.read',
      'nerve.chat'
    )
  )
  or
  (
    r.role_name = 'Business Owner'
    and p.permission_code = 'nerve.manage'
  )
on conflict (
  role_id,
  permission_id
) do nothing;

create function vision_private.nerve_scope(
  u integer
)
returns text
language sql
stable
set search_path = ''
as $$
  select md5(
    coalesce(
      string_agg(
        p.permission_code,
        ','
        order by p.permission_code
      ),
      ''
    )
    ||
    coalesce(
      (
        select string_agg(
          t.task_id::text,
          ','
          order by t.task_id
        )
        from public.task as t
        where t.assigned_user_id = u
      ),
      ''
    )
    || ':' ||
    coalesce(
      (
        select string_agg(
          a.action_id::text,
          ','
          order by a.action_id
        )
        from public.corrective_action as a
        where a.assigned_user_id = u
      ),
      ''
    )
  )
  from public.permission as p
  where vision_private.has_permission(
    u,
    p.permission_code
  );
$$;

create function vision_private.nerve_allowed(
  u integer,
  k text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    vision_private.report_allowed(u, k)
    or
    (
      k = 'tasks'
      and vision_private.has_permission(
        u,
        'projects.read'
      )
    )
    or
    (
      k = 'actions'
      and vision_private.has_permission(
        u,
        'corrective_actions.read'
      )
    );
$$;

create function vision_private.nerve_rows(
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
language sql
stable
set search_path = ''
as $$
  select
    r.row_id,
    r.record_date,
    r.row_status,
    coalesce(r.overdue, false),

    (
      r.payload
      - 'email'
      - 'phone'
      - 'description'
    )
    ||
    jsonb_build_object(
      'source_id',
      k || ':' || r.row_id
    )
    ||
    case
      when k = 'compliance' then
        jsonb_build_object(
          'framework_id',
          (
            select cr.framework_id
            from public.compliance_requirement as cr
            where cr.requirement_id = r.row_id
          ),

          'requirement_description',
          (
            select left(cr.description, 1500)
            from public.compliance_requirement as cr
            where cr.requirement_id = r.row_id
          ),

          'latest_findings',
          (
            select left(cc.findings, 1500)
            from public.compliance_check as cc
            where cc.requirement_id = r.row_id
            order by
              cc.performed_at desc,
              cc.check_id desc
            limit 1
          ),

          'ready_evidence_count',
          case
            when vision_private.has_permission(
              u,
              'compliance.documents.read'
            ) then
              (
                select count(*)
                from public.document as d
                where d.business_id = b
                  and d.requirement_id = r.row_id
                  and d.upload_state = 'ready'
              )
            else null
          end
        )
      else '{}'::jsonb
    end

  from vision_private.report_rows(b, k) as r

  where vision_private.nerve_allowed(u, k)

    and
    (
      k <> 'tasks'
      or vision_private.has_permission(
        u,
        'projects.manage'
      )
      or exists (
        select 1
        from public.task as t
        where t.task_id = r.row_id
          and t.assigned_user_id = u
      )
    )

    and
    (
      k <> 'actions'
      or vision_private.has_permission(
        u,
        'corrective_actions.manage'
      )
      or exists (
        select 1
        from public.corrective_action as a
        where a.action_id = r.row_id
          and a.assigned_user_id = u
      )
    );
$$;

create function vision_private.nerve_dataset(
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
    from vision_private.nerve_rows(b, u, k) as r
    where
      q = ''
      or position(
        lower(q)
        in lower(r.payload::text)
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
      when
        (
          k = 'tasks'
          and not vision_private.has_permission(
            u,
            'projects.manage'
          )
        )
        or
        (
          k = 'actions'
          and not vision_private.has_permission(
            u,
            'corrective_actions.manage'
          )
        )
      then 'assigned_to_you'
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
          'invoices'
        )
        and coalesce(
          (payload ->> 'next_due_date')::date,
          (payload ->> 'due_date')::date
        )
        between
          (
            statement_timestamp()
            at time zone 'Africa/Johannesburg'
          )::date
          and
          (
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
          k not in ('tasks', 'actions')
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
          and payload ->> 'latest_status'
            = 'non_compliant'
      ),

      'partially_compliant_active',
      (
        select count(*)
        from rows
        where k = 'compliance'
          and (
            payload ->> 'framework_active'
          )::boolean
          and payload ->> 'latest_status'
            = 'partially_compliant'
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

create function vision_private.nerve_context(
  b integer,
  u integer
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  c record;
  modules jsonb := '{}';
begin
  for c in
    select *
    from vision_private.report_catalog()
  loop
    if vision_private.nerve_allowed(
      u,
      c.kind
    ) then
      modules := modules ||
        jsonb_build_object(
          c.kind,
          vision_private.nerve_dataset(
            b,
            u,
            c.kind,
            '',
            0
          )
        );
    end if;
  end loop;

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
      'Recorded requirements only; no live regulatory verification'
    )
  );
end
$$;

create function public.nerve_workspace(
  p_operation text,
  p_input jsonb default '{}',
  p_server_secret text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b integer;
  u integer;
  sc text;
  cid uuid;
  rid uuid;
  cl uuid;
  v_title text;
  msg text;
  kind text;

  cv public.nerve_conversation%rowtype;
  run public.ai_interaction%rowtype;

  answer jsonb;
  ctx jsonb;
  hist jsonb;

  k text;
  q text;
  offst integer;
  enabled boolean;
  day date;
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
    using (business_id)
  where su.auth_user_id = auth.uid()
    and su.is_active
    and biz.is_active
  for share of su, biz;

  if u is null
    or not vision_private.has_permission(
      u,
      'nerve.read'
    )
  then
    raise sqlstate 'PT403'
      using message = 'NERVE access unavailable';
  end if;

  if p_input is null
    or jsonb_typeof(p_input) <> 'object'
  then
    raise sqlstate 'PT400'
      using message = 'Expected an object';
  end if;

  sc := vision_private.nerve_scope(u);

  select coalesce(
    (
      select s.enabled
      from public.nerve_settings as s
      where s.business_id = b
    ),
    false
  )
  into enabled;

  if p_operation = 'settings' then
    perform vision_private.fields(
      p_input,
      array[]::text[]
    );

    return jsonb_build_object(
      'enabled',
      enabled,

      'can_manage',
      vision_private.has_permission(
        u,
        'nerve.manage'
      )
    );

  elsif p_operation = 'configure' then
    perform vision_private.fields(
      p_input,
      array['enabled']
    );

    if not vision_private.has_permission(
      u,
      'nerve.manage'
    ) then
      raise sqlstate 'PT403'
        using message = 'Owner permission required';
    end if;

    if jsonb_typeof(
      p_input -> 'enabled'
    ) is distinct from 'boolean' then
      raise sqlstate 'PT400'
        using message = 'enabled must be boolean';
    end if;

    insert into public.nerve_settings
    values (
      b,
      (p_input ->> 'enabled')::boolean,
      now(),
      u
    )
    on conflict (business_id)
    do update set
      enabled = excluded.enabled,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by;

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
      'UPDATE',
      'nerve_settings',
      b::text,
      'Changed AI processing setting',
      now()
    );

    return jsonb_build_object(
      'enabled',
      (p_input ->> 'enabled')::boolean
    );

  elsif p_operation = 'pulse' then
    perform vision_private.fields(
      p_input,
      array[]::text[]
    );

    return vision_private.nerve_context(b, u);

  elsif p_operation = 'sources' then
    perform vision_private.fields(
      p_input,
      array['kind', 'q', 'offset']
    );

    k := vision_private.txt(
      p_input,
      'kind',
      40,
      true
    );

    q := coalesce(
      vision_private.txt(
        p_input,
        'q',
        200
      ),
      ''
    );

    offst := vision_private.fin_int(
      p_input,
      'offset',
      0
    );

    if offst not between 0 and 10000 then
      raise sqlstate 'PT400'
        using message = 'Invalid offset';
    end if;

    if not vision_private.nerve_allowed(u, k) then
      raise sqlstate 'PT403'
        using message = 'Source access unavailable';
    end if;

    return vision_private.nerve_dataset(
      b,
      u,
      k,
      q,
      offst
    );
  end if;

  if not vision_private.has_permission(
    u,
    'nerve.chat'
  ) then
    raise sqlstate 'PT403'
      using message = 'Chat access unavailable';
  end if;

  if p_operation = 'conversations' then
    perform vision_private.fields(
      p_input,
      array['offset']
    );

    offst := vision_private.fin_int(
      p_input,
      'offset',
      0
    );

    if offst not between 0 and 10000 then
      raise sqlstate 'PT400'
        using message = 'Invalid offset';
    end if;

    return jsonb_build_object(
      'conversations',
      coalesce(
        (
          select jsonb_agg(to_jsonb(x))
          from (
            select
              conversation_id,
              title,
              created_at
            from public.nerve_conversation
            where business_id = b
              and user_id = u
              and scope_hash = sc
            order by
              created_at desc,
              conversation_id
            limit 20
            offset offst
          ) as x
        ),
        '[]'::jsonb
      ),

      'offset',
      offst,

      'limit',
      20,

      'total',
      (
        select count(*)
        from public.nerve_conversation
        where business_id = b
          and user_id = u
          and scope_hash = sc
      )
    );
  end if;

  if p_operation in (
    'begin',
    'finish',
    'fail'
  ) then
    if p_server_secret is null
      or not exists (
        select 1
        from vision_private.nerve_secret as s
        where s.secret_hash = encode(
          sha256(
            convert_to(
              p_server_secret,
              'UTF8'
            )
          ),
          'hex'
        )
      )
    then
      raise sqlstate 'PT403'
        using message = 'Server operation only';
    end if;
  end if;

  if p_operation = 'begin' then
    perform vision_private.fields(
      p_input,
      array[
        'conversation_id',
        'request_id',
        'kind',
        'message'
      ]
    );

  elsif p_operation in ('finish', 'fail') then
    perform vision_private.fields(
      p_input,
      array[
        'conversation_id',
        'request_id',
        'claim_id',
        'result',
        'model'
      ]
    );

  elsif p_operation in (
    'create',
    'delete',
    'messages'
  ) then
    perform vision_private.fields(
      p_input,
      case
        when p_operation = 'create' then
          array['conversation_id', 'title']
        when p_operation = 'messages' then
          array['conversation_id', 'offset']
        else array['conversation_id']
      end
    );

  else
    raise sqlstate 'PT400'
      using message = 'Unknown NERVE operation';
  end if;

  begin
    cid := (
      p_input ->> 'conversation_id'
    )::uuid;
  exception
    when invalid_text_representation then
      raise sqlstate 'PT400'
        using message = 'Invalid conversation ID';
  end;

  if cid is null then
    raise sqlstate 'PT400'
      using message = 'Conversation ID required';
  end if;

  perform pg_advisory_xact_lock(
    23092026,
    b
  );

  if p_operation = 'create' then
    v_title := vision_private.txt(
      p_input,
      'title',
      120,
      true
    );

    select *
    into cv
    from public.nerve_conversation
    where conversation_id = cid;

    if found then
      if cv.business_id <> b
        or cv.user_id <> u
      then
        raise sqlstate 'PT404'
          using message = 'Conversation not found';
      end if;

      if cv.title <> v_title
        or cv.scope_hash <> sc
      then
        raise sqlstate 'PT409'
          using message = 'Conversation ID already used';
      end if;

    else
      if (
        select count(*)
        from public.nerve_conversation
        where business_id = b
          and user_id = u
      ) >= 100 then
        raise sqlstate 'PT409'
          using message =
            'Conversation limit reached; delete an old conversation';
      end if;

      insert into public.nerve_conversation (
        conversation_id,
        business_id,
        user_id,
        title,
        scope_hash
      )
      values (
        cid,
        b,
        u,
        v_title,
        sc
      )
      returning * into cv;
    end if;

    return jsonb_build_object(
      'conversation',
      to_jsonb(cv) - 'scope_hash'
    );
  end if;

  select *
  into cv
  from public.nerve_conversation
  where conversation_id = cid
    and business_id = b
    and user_id = u
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Conversation not found';
  end if;

  if p_operation = 'delete' then
    delete from public.nerve_conversation
    where conversation_id = cid;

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
      'DELETE',
      'nerve_conversation',
      cid::text,
      'Deleted own AI conversation',
      now()
    );

    return jsonb_build_object(
      'deleted',
      true
    );
  end if;

  if cv.scope_hash <> sc then
    raise sqlstate 'PT403'
      using message =
        'Permissions changed; start a new conversation';
  end if;

  if p_operation = 'messages' then
    offst := vision_private.fin_int(
      p_input,
      'offset',
      0
    );

    if offst not between 0 and 10000 then
      raise sqlstate 'PT400'
        using message = 'Invalid offset';
    end if;

    return jsonb_build_object(
      'messages',
      coalesce(
        (
          select jsonb_agg(
            x.item
            order by x.id
          )
          from (
            select
              ai_interaction_id as id,

              (
                to_jsonb(a) - 'claim_id'
              )
              ||
              jsonb_build_object(
                'ai_interaction_id',
                a.ai_interaction_id::text
              ) as item

            from public.ai_interaction as a
            where conversation_id = cid
            order by ai_interaction_id
            limit 20
            offset offst
          ) as x
        ),
        '[]'::jsonb
      ),

      'offset',
      offst,

      'limit',
      20,

      'total',
      (
        select count(*)
        from public.ai_interaction
        where conversation_id = cid
      )
    );
  end if;

  if not enabled then
    raise sqlstate 'PT409'
      using message =
        'The business owner must enable AI processing first';
  end if;

  begin
    rid := (
      p_input ->> 'request_id'
    )::uuid;
  exception
    when invalid_text_representation then
      raise sqlstate 'PT400'
        using message = 'Invalid request ID';
  end;

  if rid is null then
    raise sqlstate 'PT400'
      using message = 'Request ID required';
  end if;

  select *
  into run
  from public.ai_interaction
  where request_id = rid
  for update;

  if found
    and (
      run.business_id <> b
      or run.user_id <> u
      or run.conversation_id <> cid
    )
  then
    raise sqlstate 'PT404'
      using message = 'Request not found';
  end if;

  if p_operation = 'begin' then
    kind := vision_private.txt(
      p_input,
      'kind',
      20,
      true
    );

    msg := vision_private.txt(
      p_input,
      'message',
      4000,
      true
    );

    if kind not in ('chat', 'briefing') then
      raise sqlstate 'PT400'
        using message = 'Invalid interaction kind';
    end if;

    if kind = 'briefing'
      and not vision_private.has_permission(
        u,
        'nerve.insights'
      )
    then
      raise sqlstate 'PT403'
        using message = 'Insights access unavailable';
    end if;

    if run.request_id is not null then
      if run.prompt_summary <> msg
        or run.interaction_type <> kind
      then
        raise sqlstate 'PT409'
          using message =
            'Request ID reused with different input';
      end if;

      if run.state = 'completed' then
        return jsonb_build_object(
          'replayed',
          true,

          'result',
          run.result,

          'request_id',
          rid
        );
      end if;

      if run.state = 'pending'
        and run.lease_until > clock_timestamp()
      then
        raise sqlstate 'PT409'
          using message =
            'Request still running; check conversation history';
      end if;
    end if;

    if exists (
      select 1
      from public.ai_interaction
      where conversation_id = cid
        and state = 'pending'
        and lease_until > clock_timestamp()
    ) then
      raise sqlstate 'PT409'
        using message = 'Wait for the current reply';
    end if;

    if run.request_id is null
      and (
        select count(*)
        from public.ai_interaction
        where conversation_id = cid
      ) >= 100
    then
      raise sqlstate 'PT409'
        using message = 'Start a new conversation';
    end if;

    day := (
      statement_timestamp()
      at time zone 'UTC'
    )::date;

    if coalesce(
      (
        select sum(attempts)
        from vision_private.nerve_usage
        where business_id = b
          and usage_day = day
      ),
      0
    ) >= 100
    or coalesce(
      (
        select attempts
        from vision_private.nerve_usage
        where business_id = b
          and user_id = u
          and usage_day = day
      ),
      0
    ) >= 30
    then
      raise sqlstate 'PT429'
        using message = 'Daily AI attempt limit reached';
    end if;

    insert into vision_private.nerve_usage
    values (
      b,
      u,
      day,
      1
    )
    on conflict (
      business_id,
      user_id,
      usage_day
    )
    do update set
      attempts =
        vision_private.nerve_usage.attempts + 1;

    cl := gen_random_uuid();

    insert into public.ai_interaction (
      request_id,
      conversation_id,
      business_id,
      user_id,
      interaction_type,
      prompt_summary,
      state,
      claim_id,
      lease_until
    )
    values (
      rid,
      cid,
      b,
      u,
      kind,
      msg,
      'pending',
      cl,
      clock_timestamp() + interval '90 seconds'
    )
    on conflict (request_id)
    do update set
      state = 'pending',
      claim_id = cl,
      lease_until = excluded.lease_until,
      error_code = null;

    select coalesce(
      jsonb_agg(
        x.item
        order by x.id
      ),
      '[]'::jsonb
    )
    into hist
    from (
      select
        ai_interaction_id as id,

        jsonb_build_object(
          'question',
          prompt_summary,

          'answer',
          response_summary
        ) as item

      from public.ai_interaction
      where conversation_id = cid
        and state = 'completed'
      order by ai_interaction_id desc
      limit 6
    ) as x;

    ctx := vision_private.nerve_context(b, u);

    return jsonb_build_object(
      'replayed',
      false,

      'claim_id',
      cl,

      'context',
      ctx,

      'history',
      hist,

      'request_id',
      rid
    );
  end if;

  if run.request_id is null then
    raise sqlstate 'PT404'
      using message = 'Request not found';
  end if;

  begin
    cl := (
      p_input ->> 'claim_id'
    )::uuid;
  exception
    when invalid_text_representation then
      raise sqlstate 'PT400'
        using message = 'Invalid claim';
  end;

  if cl is null
    or run.claim_id <> cl
    or run.state <> 'pending'
    or run.lease_until < clock_timestamp()
  then
    raise sqlstate 'PT409'
      using message =
        'Request expired or already completed';
  end if;

  if p_operation = 'fail' then
    update public.ai_interaction
    set
      state = 'failed',
      error_code = 'AI_UNAVAILABLE'
    where request_id = rid;

    return jsonb_build_object(
      'failed',
      true
    );
  end if;

  answer := p_input -> 'result';

  if jsonb_typeof(answer)
    is distinct from 'object'
    or octet_length(answer::text) > 150000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid AI result';
  end if;

  update public.ai_interaction
  set
    state = 'completed',
    result = answer,
    response_summary = answer ->> 'answer',
    model = vision_private.txt(
      p_input,
      'model',
      100,
      true
    ),
    completed_at = now()
  where request_id = rid;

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
    'ai_interaction',
    run.ai_interaction_id::text,
    'Completed NERVE ' || run.interaction_type,
    now()
  );

  return jsonb_build_object(
    'request_id',
    rid,

    'result',
    answer,

    'replayed',
    false
  );
end
$$;

revoke all on function
  vision_private.nerve_scope(integer),
  vision_private.nerve_allowed(integer, text),
  vision_private.nerve_rows(integer, integer, text),
  vision_private.nerve_dataset(
    integer,
    integer,
    text,
    text,
    integer
  ),
  vision_private.nerve_context(integer, integer)
from public, anon, authenticated;

revoke all on function
  public.nerve_workspace(text, jsonb, text)
from public, anon, authenticated;

grant execute on function
  public.nerve_workspace(text, jsonb, text)
to authenticated;

notify pgrst, 'reload schema';

commit;