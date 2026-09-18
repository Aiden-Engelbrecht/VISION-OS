begin;

create function public.compliance_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable

declare
  c jsonb;
  b integer;
  u integer;
  id integer;
  fid integer;
  rid integer;
  rev integer;
  lim integer;
  offst integer;
  total bigint;
  rows jsonb;
  outrow jsonb;
  q text;
  filter text;

  f public.compliance_framework%rowtype;
  r public.compliance_requirement%rowtype;
  a public.corrective_action%rowtype;
  d public.document%rowtype;
  rootdoc public.document%rowtype;
  ar public.automation_rule%rowtype;
  obj record;

  title text;
  auth text;
  descr text;
  freq text;
  priority text;
  due date;
  active boolean;
  assignee integer;
  request uuid;
  fname text;
  mime text;
  bytes integer;
  version integer;
  path text;
  manage boolean;

  today date :=
    (now() at time zone 'Africa/Johannesburg')::date;

begin
  if p_operation in (
    'framework.update',
    'requirement.update'
  ) then
    c := vision_private.context(
      'compliance.frameworks.manage'
    );

  elsif p_operation in (
    'framework.search',
    'requirement.search',
    'overview'
  ) then
    c := vision_private.context(
      'compliance.frameworks.read'
    );

  elsif p_operation = 'action.update' then
    c := vision_private.context(
      'corrective_actions.manage'
    );

  elsif p_operation = 'action.search' then
    c := vision_private.context(
      'corrective_actions.read'
    );

  elsif p_operation in (
    'document.prepare',
    'document.complete',
    'document.cancel',
    'document.upload_info'
  ) then
    c := vision_private.context(
      'compliance.documents.manage'
    );

  elsif p_operation in (
    'document.list',
    'document.download_info'
  ) then
    c := vision_private.context(
      'compliance.documents.read'
    );

  elsif p_operation in (
    'reminder.get',
    'reminder.save'
  ) then
    c := vision_private.context(
      'compliance.reminders.manage'
    );

  elsif p_operation in (
    'notification.list',
    'notification.read'
  ) then
    c := vision_private.context(
      'notifications.read'
    );

  elsif p_operation = 'audit.search' then
    c := vision_private.context('audit.read');

  else
    raise sqlstate 'PT400'
      using message = 'Unknown operation.';
  end if;

  b := (c ->> 'business_id')::integer;
  u := (c ->> 'user_id')::integer;

  if p_operation = 'framework.update' then
    perform vision_private.fields(
      p_input,
      array[
        'id',
        'expected_revision',
        'framework_name',
        'authority',
        'description',
        'is_active'
      ]
    );

    id := vision_private.num(
      p_input, 'id', 1, 2147483647
    );

    rev := vision_private.num(
      p_input, 'expected_revision', 1, 2147483647
    );

    select *
    into f
    from public.compliance_framework
    where framework_id = id
      and business_id = b
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework not found.';
    end if;

    if f.revision <> rev then
      raise sqlstate 'PT409'
        using message =
          'Framework changed. Refresh before saving.';
    end if;

    title := case
      when p_input ? 'framework_name'
        then vision_private.txt(
          p_input, 'framework_name', 200, true
        )
      else f.framework_name
    end;

    auth := case
      when p_input ? 'authority'
        then vision_private.txt(
          p_input, 'authority', 200
        )
      else f.authority
    end;

    descr := case
      when p_input ? 'description'
        then vision_private.txt(
          p_input, 'description', 10000
        )
      else f.description
    end;

    active := vision_private.bool(
      p_input, 'is_active', f.is_active
    );

    update public.compliance_framework
    set
      framework_name = title,
      authority = auth,
      description = descr,
      is_active = active
    where framework_id = id
    returning to_jsonb(compliance_framework.*)
    into outrow;

    return jsonb_build_object(
      'framework', outrow
    );
  end if;

  if p_operation = 'requirement.update' then
    perform vision_private.fields(
      p_input,
      array[
        'id',
        'expected_revision',
        'requirement_title',
        'description',
        'frequency',
        'next_due_date',
        'priority'
      ]
    );

    id := vision_private.num(
      p_input, 'id', 1, 2147483647
    );

    rev := vision_private.num(
      p_input, 'expected_revision', 1, 2147483647
    );

    select f0.*
    into f
    from public.compliance_framework f0
    join public.compliance_requirement r0
      using (framework_id)
    where r0.requirement_id = id
      and f0.business_id = b
    for share of f0;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Requirement not found.';
    end if;

    if not f.is_active then
      raise sqlstate 'PT409'
        using message = 'Framework is inactive.';
    end if;

    select *
    into r
    from public.compliance_requirement
    where requirement_id = id
    for update;

    if r.revision <> rev then
      raise sqlstate 'PT409'
        using message =
          'Requirement changed. Refresh before saving.';
    end if;

    title := case
      when p_input ? 'requirement_title'
        then vision_private.txt(
          p_input, 'requirement_title', 200, true
        )
      else r.requirement_title
    end;

    descr := case
      when p_input ? 'description'
        then vision_private.txt(
          p_input, 'description', 10000
        )
      else r.description
    end;

    freq := case
      when p_input ? 'frequency'
        then vision_private.txt(
          p_input, 'frequency', 50
        )
      else r.frequency
    end;

    due := case
      when p_input ? 'next_due_date'
        then vision_private.day(
          p_input, 'next_due_date'
        )
      else r.next_due_date
    end;

    priority := case
      when p_input ? 'priority'
        then vision_private.txt(
          p_input, 'priority', 20, true
        )
      else r.priority
    end;

    if priority not in (
      'low', 'medium', 'high', 'critical'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid priority.';
    end if;

    update public.compliance_requirement
    set
      requirement_title = title,
      description = descr,
      frequency = freq,
      next_due_date = due,
      priority = priority
    where requirement_id = id
    returning to_jsonb(compliance_requirement.*)
    into outrow;

    return jsonb_build_object(
      'requirement', outrow
    );
  end if;

  if p_operation = 'action.update' then
    perform vision_private.fields(
      p_input,
      array[
        'id',
        'expected_revision',
        'action_title',
        'description',
        'due_date',
        'assigned_user_id'
      ]
    );

    id := vision_private.num(
      p_input, 'id', 1, 2147483647
    );

    rev := vision_private.num(
      p_input, 'expected_revision', 1, 2147483647
    );

    select f0.*
    into f
    from public.compliance_framework f0
    join public.compliance_requirement r0
      using (framework_id)
    join public.compliance_check cc
      using (requirement_id)
    join public.corrective_action ca
      using (check_id)
    where ca.action_id = id
      and f0.business_id = b
    for share of f0;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Corrective action not found.';
    end if;

    if not f.is_active then
      raise sqlstate 'PT409'
        using message = 'Framework is inactive.';
    end if;

    select *
    into a
    from public.corrective_action
    where action_id = id
    for update;

    if a.revision <> rev then
      raise sqlstate 'PT409'
        using message =
          'Action changed. Refresh before saving.';
    end if;

    if a.status = 'completed' then
      raise sqlstate 'PT409'
        using message =
          'Reopen the action before editing its details.';
    end if;

    title := case
      when p_input ? 'action_title'
        then vision_private.txt(
          p_input, 'action_title', 200, true
        )
      else a.action_title
    end;

    descr := case
      when p_input ? 'description'
        then vision_private.txt(
          p_input, 'description', 10000
        )
      else a.description
    end;

    due := case
      when p_input ? 'due_date'
        then vision_private.day(
          p_input, 'due_date', true
        )
      else a.due_date
    end;

    assignee := case
      when p_input ? 'assigned_user_id'
        then vision_private.num(
          p_input, 'assigned_user_id', 1, 2147483647
        )
      else a.assigned_user_id
    end;

    perform 1
    from public.system_user
    where user_id = assignee
      and business_id = b
      and is_active
    for share;

    if not found then
      raise sqlstate 'PT400'
        using message =
          'Choose an active user in your business.';
    end if;

    update public.corrective_action
    set
      action_title = title,
      description = descr,
      due_date = due,
      assigned_user_id = assignee
    where action_id = id
    returning to_jsonb(corrective_action.*)
    into outrow;

    return jsonb_build_object(
      'action', outrow
    );
  end if;

  if p_operation in (
    'framework.search',
    'requirement.search',
    'action.search',
    'document.list',
    'notification.list',
    'audit.search'
  ) then
    lim := vision_private.num(
      p_input, 'limit', 1, 100, 25
    );

    offst := vision_private.num(
      p_input, 'offset', 0, 1000000, 0
    );
  end if;

  if p_operation = 'framework.search' then
    perform vision_private.fields(
      p_input,
      array['limit', 'offset', 'q', 'active']
    );

    q := coalesce(
      vision_private.txt(p_input, 'q', 200),
      ''
    );

    filter := coalesce(
      vision_private.txt(p_input, 'active', 10),
      'all'
    );

    if filter not in ('all', 'true', 'false') then
      raise sqlstate 'PT400'
        using message = 'Invalid active filter.';
    end if;

    select count(*)
    into total
    from public.compliance_framework x
    where x.business_id = b
      and (
        filter = 'all'
        or x.is_active = (filter = 'true')
      )
      and strpos(
        lower(x.framework_name), lower(q)
      ) > 0;

    select coalesce(
      jsonb_agg(
        to_jsonb(t)
        order by t.framework_id desc
      ),
      '[]'
    )
    into rows
    from (
      select x.*
      from public.compliance_framework x
      where x.business_id = b
        and (
          filter = 'all'
          or x.is_active = (filter = 'true')
        )
        and strpos(
          lower(x.framework_name), lower(q)
        ) > 0
      order by x.framework_id desc
      limit lim offset offst
    ) t;

    return jsonb_build_object(
      'frameworks', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  if p_operation = 'requirement.search' then
    perform vision_private.fields(
      p_input,
      array[
        'limit',
        'offset',
        'framework_id',
        'q',
        'priority',
        'due'
      ]
    );

    fid := vision_private.num(
      p_input, 'framework_id', 1, 2147483647
    );

    select *
    into f
    from public.compliance_framework
    where framework_id = fid
      and business_id = b;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Framework not found.';
    end if;

    q := coalesce(
      vision_private.txt(p_input, 'q', 200),
      ''
    );

    priority := vision_private.txt(
      p_input, 'priority', 20
    );

    filter := coalesce(
      vision_private.txt(p_input, 'due', 20),
      'all'
    );

    if priority is not null
       and priority not in (
         'low', 'medium', 'high', 'critical'
       ) then
      raise sqlstate 'PT400'
        using message = 'Invalid priority.';
    end if;

    if filter not in (
      'all', 'overdue', 'upcoming', 'undated'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid due filter.';
    end if;

    with matching as (
      select
        x.*,
        cc.compliance_status as latest_status,
        cc.compliance_score as latest_score,
        cc.performed_at as last_assessed_at
      from public.compliance_requirement x
      left join lateral (
        select z.*
        from public.compliance_check z
        where z.requirement_id = x.requirement_id
        order by z.performed_at desc, z.check_id desc
        limit 1
      ) cc on true
      where x.framework_id = fid
        and strpos(
          lower(x.requirement_title), lower(q)
        ) > 0
        and (
          priority is null
          or x.priority = priority
        )
        and (
          filter = 'all'
          or (
            filter = 'overdue'
            and x.next_due_date < today
          )
          or (
            filter = 'upcoming'
            and x.next_due_date
              between today and today + 7
          )
          or (
            filter = 'undated'
            and x.next_due_date is null
          )
        )
    ),
    page as (
      select *
      from matching
      order by requirement_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by requirement_id desc
          )
          from page
        ),
        '[]'
      )
    into total, rows;

    return jsonb_build_object(
      'framework', to_jsonb(f),
      'requirements', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  if p_operation = 'action.search' then
    perform vision_private.fields(
      p_input,
      array[
        'limit',
        'offset',
        'q',
        'status',
        'assigned_user_id',
        'due'
      ]
    );

    q := coalesce(
      vision_private.txt(p_input, 'q', 200),
      ''
    );

    filter := vision_private.txt(
      p_input, 'status', 20
    );

    if filter is not null
       and filter not in (
         'open', 'in_progress', 'completed'
       ) then
      raise sqlstate 'PT400'
        using message = 'Invalid status.';
    end if;

    assignee := case
      when p_input ? 'assigned_user_id'
        then vision_private.num(
          p_input, 'assigned_user_id', 1, 2147483647
        )
      else null
    end;

    freq := coalesce(
      vision_private.txt(p_input, 'due', 20),
      'all'
    );

    if freq not in (
      'all', 'overdue', 'upcoming'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid due filter.';
    end if;

    manage := vision_private.has_permission(
      u, 'corrective_actions.manage'
    );

    with matching as (
      select
        x.*,
        r0.requirement_id,
        r0.requirement_title,
        f0.framework_id,
        f0.framework_name,
        f0.is_active as framework_active,
        concat_ws(
          ' ', su.first_name, su.last_name
        ) as assignee_name
      from public.corrective_action x
      join public.compliance_check cc
        using (check_id)
      join public.compliance_requirement r0
        using (requirement_id)
      join public.compliance_framework f0
        using (framework_id)
      join public.system_user su
        on su.user_id = x.assigned_user_id
       and su.business_id = f0.business_id
      where f0.business_id = b
        and (
          manage
          or x.assigned_user_id = u
        )
        and (
          filter is null
          or x.status = filter
        )
        and (
          assignee is null
          or x.assigned_user_id = assignee
        )
        and strpos(
          lower(x.action_title), lower(q)
        ) > 0
        and (
          freq = 'all'
          or (
            x.status <> 'completed'
            and (
              (
                freq = 'overdue'
                and x.due_date < today
              )
              or (
                freq = 'upcoming'
                and x.due_date
                  between today and today + 7
              )
            )
          )
        )
    ),
    page as (
      select *
      from matching
      order by due_date, action_id
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by due_date, action_id
          )
          from page
        ),
        '[]'
      )
    into total, rows;

    return jsonb_build_object(
      'actions', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  if p_operation = 'overview' then
    perform vision_private.fields(
      p_input, array[]::text[]
    );

    with reqs as (
      select
        x.*,
        cc.compliance_status,
        cc.compliance_score
      from public.compliance_requirement x
      join public.compliance_framework f0
        using (framework_id)
      left join lateral (
        select
          z.compliance_status,
          z.compliance_score
        from public.compliance_check z
        where z.requirement_id = x.requirement_id
        order by z.performed_at desc, z.check_id desc
        limit 1
      ) cc on true
      where f0.business_id = b
        and f0.is_active
    )
    select jsonb_build_object(
      'requirements', count(*),
      'assessed', count(compliance_status),

      'not_assessed',
      count(*) filter (
        where compliance_status is null
      ),

      'compliant',
      count(*) filter (
        where compliance_status = 'compliant'
      ),

      'partially_compliant',
      count(*) filter (
        where compliance_status = 'partially_compliant'
      ),

      'non_compliant',
      count(*) filter (
        where compliance_status = 'non_compliant'
      ),

      'internal_average_score',
      round(avg(compliance_score), 2),

      'overdue_requirements',
      count(*) filter (
        where next_due_date < today
      ),

      'upcoming_requirements',
      count(*) filter (
        where next_due_date
          between today and today + 7
      )
    )
    into outrow
    from reqs;

    select count(*)
    into total
    from public.corrective_action x
    join public.compliance_check cc
      using (check_id)
    join public.compliance_requirement r0
      using (requirement_id)
    join public.compliance_framework f0
      using (framework_id)
    where f0.business_id = b
      and f0.is_active
      and x.status <> 'completed';

    return jsonb_build_object(
      'business_id', b,
      'as_of_date', today,
      'timezone', 'Africa/Johannesburg',
      'scope', 'active_frameworks',
      'assessment_summary', outrow,
      'open_actions', total,
      'score_notice',
      'Internal assessment average, not certification; unassessed requirements excluded.'
    );
  end if;

  if p_operation = 'document.prepare' then
    perform vision_private.fields(
      p_input,
      array[
        'requirement_id',
        'file_name',
        'file_type',
        'expected_bytes',
        'request_id',
        'root_document_id'
      ]
    );

    rid := vision_private.num(
      p_input, 'requirement_id', 1, 2147483647
    );

    fname := vision_private.txt(
      p_input, 'file_name', 200, true
    );

    mime := vision_private.txt(
      p_input, 'file_type', 100, true
    );

    bytes := vision_private.num(
      p_input, 'expected_bytes', 1, 10485760
    );

    if fname ~ E'[\\\\/\\r\\n]'
       or fname ~ '[[:cntrl:]]'
       or fname in ('.', '..') then
      raise sqlstate 'PT400'
        using message = 'Invalid filename.';
    end if;

    if mime not in (
      'application/pdf',
      'image/png',
      'image/jpeg'
    ) then
      raise sqlstate 'PT400'
        using message = 'Use PDF, PNG or JPEG.';
    end if;

    begin
      request := vision_private.txt(
        p_input, 'request_id', 36, true
      )::uuid;
    exception when invalid_text_representation then
      raise sqlstate 'PT400'
        using message = 'request_id must be a UUID.';
    end;

    perform pg_advisory_xact_lock(
      hashtextextended(
        b::text || ':' || request::text,
        0
      )
    );

    select *
    into d
    from public.document
    where business_id = b
      and request_id = request;

    if found then
      if d.uploaded_by <> u
         or d.requirement_id <> rid
         or d.file_name <> fname
         or d.file_type <> mime
         or d.expected_bytes <> bytes
         or (
           case
             when p_input ? 'root_document_id'
               then vision_private.num(
                 p_input,
                 'root_document_id',
                 1,
                 2147483647
               )
             else d.document_id
           end
         ) <> d.root_document_id then
        raise sqlstate 'PT409'
          using message =
            'request_id already used for another upload.';
      end if;

      return jsonb_build_object(
        'document', to_jsonb(d),
        'bucket', 'vision-compliance-evidence'
      );
    end if;

    select f0.*
    into f
    from public.compliance_framework f0
    join public.compliance_requirement r0
      using (framework_id)
    where r0.requirement_id = rid
      and f0.business_id = b
    for share of f0;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Requirement not found.';
    end if;

    if not f.is_active then
      raise sqlstate 'PT409'
        using message = 'Framework is inactive.';
    end if;

    id := null;
    version := 1;

    if p_input ? 'root_document_id' then
      id := vision_private.num(
        p_input,
        'root_document_id',
        1,
        2147483647
      );

      select *
      into rootdoc
      from public.document
      where document_id = id
        and business_id = b
        and requirement_id = rid
      for update;

      if not found then
        raise sqlstate 'PT404'
          using message = 'Document series not found.';
      end if;

      if rootdoc.root_document_id <> rootdoc.document_id
         or rootdoc.upload_state <> 'ready' then
        raise sqlstate 'PT409'
          using message =
            'Use a ready original document as the version root.';
      end if;

      select coalesce(max(version_number), 0) + 1
      into version
      from public.document
      where root_document_id = id;
    end if;

    path :=
      b::text
      || '/'
      || rid::text
      || '/'
      || gen_random_uuid()::text;

    insert into public.document (
      business_id,
      requirement_id,
      uploaded_by,
      file_name,
      file_type,
      storage_path,
      version_number,
      root_document_id,
      request_id,
      expected_bytes
    )
    values (
      b,
      rid,
      u,
      fname,
      mime,
      path,
      version,
      id,
      request,
      bytes
    )
    returning *
    into d;

    if id is null then
      update public.document
      set root_document_id = d.document_id
      where document_id = d.document_id
      returning *
      into d;
    end if;

    return jsonb_build_object(
      'document', to_jsonb(d),
      'bucket', 'vision-compliance-evidence'
    );
  end if;

  if p_operation in (
    'document.upload_info',
    'document.complete',
    'document.cancel',
    'document.download_info'
  ) then
    perform vision_private.fields(
      p_input, array['id']
    );

    id := vision_private.num(
      p_input, 'id', 1, 2147483647
    );

    select f0.*
    into f
    from public.compliance_framework f0
    join public.compliance_requirement r0
      using (framework_id)
    join public.document dd
      on dd.requirement_id = r0.requirement_id
    where dd.document_id = id
      and dd.business_id = b
      and f0.business_id = b
    for share of f0;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Document not found.';
    end if;

    select *
    into d
    from public.document
    where document_id = id
      and business_id = b
    for update;

    if p_operation = 'document.download_info' then
      if d.upload_state <> 'ready' then
        raise sqlstate 'PT404'
          using message = 'Document not available.';
      end if;

      return jsonb_build_object(
        'document', to_jsonb(d)
      );
    end if;

    if d.uploaded_by <> u then
      raise sqlstate 'PT403'
        using message =
          'Only the uploader can finish or cancel this reservation.';
    end if;

    if p_operation = 'document.cancel' then
      if d.upload_state = 'ready' then
        raise sqlstate 'PT409'
          using message =
            'Completed evidence is retained; upload a new version.';
      end if;

      update public.document
      set upload_state = 'cancelled'
      where document_id = id
      returning *
      into d;

      return jsonb_build_object(
        'document', to_jsonb(d)
      );
    end if;

    if p_operation = 'document.complete'
       and d.upload_state = 'ready' then
      return jsonb_build_object(
        'document', to_jsonb(d)
      );
    end if;

    if not f.is_active then
      raise sqlstate 'PT409'
        using message = 'Framework is inactive.';
    end if;

    if d.upload_state <> 'pending'
       or d.expires_at <= now() then
      raise sqlstate 'PT409'
        using message =
          'Upload reservation expired or closed. Cancel and reserve again.';
    end if;

    if p_operation = 'document.upload_info' then
      return jsonb_build_object(
        'document', to_jsonb(d)
      );
    end if;

    select metadata
    into obj
    from storage.objects
    where bucket_id = 'vision-compliance-evidence'
      and name = d.storage_path;

    if not found then
      raise sqlstate 'PT409'
        using message =
          'Upload the file before completing the reservation.';
    end if;

    if (obj.metadata ->> 'size') is null
       or (obj.metadata ->> 'size') !~ '^[0-9]+$'
       or (obj.metadata ->> 'size')::numeric
          <> d.expected_bytes
       or (obj.metadata ->> 'mimetype')
          is distinct from d.file_type then
      raise sqlstate 'PT409'
        using message =
          'Stored file size or type does not match the reservation. Cancel and upload again.';
    end if;

    update public.document
    set
      upload_state = 'ready',
      uploaded_at = clock_timestamp()
    where document_id = id
    returning *
    into d;

    return jsonb_build_object(
      'document', to_jsonb(d)
    );
  end if;

  if p_operation = 'document.list' then
    perform vision_private.fields(
      p_input,
      array[
        'requirement_id',
        'root_document_id',
        'limit',
        'offset',
        'state'
      ]
    );

    rid := vision_private.num(
      p_input, 'requirement_id', 1, 2147483647
    );

    perform 1
    from public.compliance_requirement r0
    join public.compliance_framework f0
      using (framework_id)
    where r0.requirement_id = rid
      and f0.business_id = b;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Requirement not found.';
    end if;

    id := case
      when p_input ? 'root_document_id'
        then vision_private.num(
          p_input, 'root_document_id', 1, 2147483647
        )
      else null
    end;

    filter := coalesce(
      vision_private.txt(p_input, 'state', 20),
      'ready'
    );

    if filter not in (
      'ready', 'pending', 'cancelled', 'all'
    ) then
      raise sqlstate 'PT400'
        using message = 'Invalid state.';
    end if;

    with matching as (
      select x.*
      from public.document x
      where x.business_id = b
        and x.requirement_id = rid
        and (
          id is null
          or x.root_document_id = id
        )
        and (
          filter = 'all'
          or x.upload_state = filter
        )
        and (
          x.upload_state = 'ready'
          or x.uploaded_by = u
        )
    ),
    page as (
      select *
      from matching
      order by document_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by document_id desc
          )
          from page
        ),
        '[]'
      )
    into total, rows;

    return jsonb_build_object(
      'documents', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  if p_operation = 'reminder.get' then
    perform vision_private.fields(
      p_input, array[]::text[]
    );

    select to_jsonb(x)
    into outrow
    from public.automation_rule x
    where x.business_id = b
      and trigger_type = 'compliance_deadlines';

    return jsonb_build_object(
      'rule', outrow
    );
  end if;

  if p_operation = 'reminder.save' then
    perform vision_private.fields(
      p_input,
      array[
        'expected_revision',
        'reminder_days',
        'is_active'
      ]
    );

    rev := vision_private.num(
      p_input, 'expected_revision', 0, 2147483647
    );

    lim := vision_private.num(
      p_input, 'reminder_days', 0, 30
    );

    active := vision_private.bool(
      p_input, 'is_active', true
    );

    perform pg_advisory_xact_lock(
      hashtextextended(
        'reminders:' || b::text,
        0
      )
    );

    select *
    into ar
    from public.automation_rule
    where business_id = b
      and trigger_type = 'compliance_deadlines'
    for update;

    if not found then
      if rev <> 0 then
        raise sqlstate 'PT409'
          using message =
            'Reminder rule changed. Refresh.';
      end if;

      insert into public.automation_rule (
        business_id,
        created_by,
        rule_name,
        trigger_type,
        trigger_condition,
        action_type,
        is_active,
        reminder_days
      )
      values (
        b,
        u,
        'Compliance deadline reminders',
        'compliance_deadlines',
        'Upcoming, due and overdue dates',
        'in_app_notification',
        active,
        lim
      )
      returning to_jsonb(automation_rule.*)
      into outrow;

    else
      if ar.revision <> rev then
        raise sqlstate 'PT409'
          using message =
            'Reminder rule changed. Refresh.';
      end if;

      update public.automation_rule
      set
        reminder_days = lim,
        is_active = active
      where automation_rule_id = ar.automation_rule_id
      returning to_jsonb(automation_rule.*)
      into outrow;
    end if;

    return jsonb_build_object(
      'rule', outrow
    );
  end if;

  if p_operation = 'notification.list' then
    perform vision_private.fields(
      p_input,
      array['limit', 'offset', 'unread']
    );

    filter := coalesce(
      vision_private.txt(p_input, 'unread', 10),
      'false'
    );

    if filter not in ('true', 'false') then
      raise sqlstate 'PT400'
        using message = 'Invalid unread filter.';
    end if;

    with matching as (
      select x.*
      from public.notification x
      where x.business_id = b
        and x.user_id = u
        and vision_private.notification_visible(
          b, u, x.entity_name, x.entity_id
        )
        and (
          filter = 'false'
          or not x.is_read
        )
    ),
    page as (
      select *
      from matching
      order by notification_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by notification_id desc
          )
          from page
        ),
        '[]'
      )
    into total, rows;

    return jsonb_build_object(
      'notifications', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  if p_operation = 'notification.read' then
    perform vision_private.fields(
      p_input,
      array['id', 'is_read']
    );

    id := vision_private.num(
      p_input, 'id', 1, 2147483647
    );

    active := vision_private.bool(
      p_input, 'is_read', true
    );

    update public.notification
    set is_read = active
    where notification_id = id
      and business_id = b
      and user_id = u
      and vision_private.notification_visible(
        b,
        u,
        notification.entity_name,
        notification.entity_id
      )
    returning to_jsonb(notification.*)
    into outrow;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Notification not found.';
    end if;

    return jsonb_build_object(
      'notification', outrow
    );
  end if;

  if p_operation = 'audit.search' then
    perform vision_private.fields(
      p_input,
      array[
        'limit',
        'offset',
        'entity_name',
        'entity_id',
        'action'
      ]
    );

    title := vision_private.txt(
      p_input, 'entity_name', 80
    );

    filter := vision_private.txt(
      p_input, 'action', 20
    );

    id := case
      when p_input ? 'entity_id'
        then vision_private.num(
          p_input, 'entity_id', 1, 2147483647
        )
      else null
    end;

    if id is not null and title is null then
      raise sqlstate 'PT400'
        using message =
          'entity_id requires entity_name.';
    end if;

    if title is not null
       and title not in (
         'compliance_framework',
         'compliance_requirement',
         'compliance_check',
         'corrective_action',
         'document',
         'automation_rule'
       ) then
      raise sqlstate 'PT400'
        using message = 'Invalid audit entity.';
    end if;

    if filter is not null
       and filter not in (
         'CREATE', 'UPDATE', 'DELETE'
       ) then
      raise sqlstate 'PT400'
        using message = 'Invalid action.';
    end if;

    with matching as (
      select
        x.*,
        concat_ws(
          ' ', su.first_name, su.last_name
        ) as actor_name
      from public.audit_log x
      left join public.system_user su
        on su.user_id = x.user_id
       and su.business_id = x.business_id
      where x.business_id = b
        and (
          title is null
          or x.entity_name = title
        )
        and (
          id is null
          or x.entity_id = id::text
        )
        and (
          filter is null
          or x.action = filter
        )
    ),
    page as (
      select *
      from matching
      order by action_date desc, audit_log_id desc
      limit lim offset offst
    )
    select
      (select count(*) from matching),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            || jsonb_build_object(
              'audit_log_id',
              page.audit_log_id::text
            )
            order by action_date desc, audit_log_id desc
          )
          from page
        ),
        '[]'
      )
    into total, rows;

    return jsonb_build_object(
      'events', rows,
      'pagination', jsonb_build_object(
        'limit', lim,
        'offset', offst,
        'total', total
      )
    );
  end if;

  raise sqlstate 'PT400'
    using message = 'Unsupported operation.';
end
$$;

revoke all
on function public.compliance_workspace(text, jsonb)
from public, anon;

grant execute
on function public.compliance_workspace(text, jsonb)
to authenticated;

revoke all on all functions in schema vision_private
from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;