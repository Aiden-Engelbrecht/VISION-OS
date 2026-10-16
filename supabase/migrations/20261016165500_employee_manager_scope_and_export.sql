begin;

create or replace function public.employee_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
  v_can_manage boolean;
  v_is_owner boolean;

  v_employee_id integer;
  v_manager_user_id integer;
  v_revision integer;
  v_document_id integer;

  v_first_name text;
  v_last_name text;
  v_email text;
  v_phone text;
  v_job_title text;
  v_department text;
  v_status text;
  v_file_name text;
  v_file_type text;
  v_storage_path text;
  v_byte_size integer;
  v_start_date date;

  v_result jsonb;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401' using message = 'Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400' using message = 'Send a JSON object.';
  end if;

  if p_operation not in (
    'employee.list',
    'employee.create',
    'employee.update',
    'managers.list',
    'document.list',
    'document.prepare',
    'document.complete',
    'document.cancel',
    'document.download_info'
  ) then
    raise sqlstate 'PT400' using message = 'Unknown employee operation.';
  end if;

  select su.business_id, su.user_id
  into v_business_id, v_user_id
  from public.system_user su
  join public.business b
    on b.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and b.is_active
  for share of su, b;

  if v_user_id is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  if not vision_private.has_permission(v_user_id, 'employees.read') then
    raise sqlstate 'PT403'
      using message = 'Employee read permission is required.';
  end if;

  v_can_manage :=
    vision_private.has_permission(v_user_id, 'employees.manage');

  select exists (
    select 1
    from public.user_role ur
    join public.role r on r.role_id = ur.role_id
    where ur.user_id = v_user_id
      and r.role_name = 'Business Owner'
  )
  into v_is_owner;

  if p_operation = 'employee.list' then
    with matching as (
      select
        e.*,
        nullif(
          concat_ws(' ', manager.first_name, manager.last_name),
          ''
        ) as manager_name
      from public.employee e
      left join public.system_user manager
        on manager.user_id = e.manager_user_id
       and manager.business_id = e.business_id
      where e.business_id = v_business_id
        and (v_is_owner or e.manager_user_id = v_user_id)
        and (
          nullif(btrim(p_input->>'q'), '') is null
          or strpos(
            lower(concat_ws(
              ' ',
              e.first_name,
              e.last_name,
              e.email,
              e.job_title,
              e.department
            )),
            lower(btrim(p_input->>'q'))
          ) > 0
        )
    )
    select coalesce(
      jsonb_agg(to_jsonb(matching) order by lower(matching.last_name), lower(matching.first_name)),
      '[]'::jsonb
    )
    into v_rows
    from matching;

    return jsonb_build_object('employees', v_rows);
  end if;

  if p_operation = 'managers.list' then
    if not v_is_owner then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can assign managers.';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', su.user_id,
          'name', concat_ws(' ', su.first_name, su.last_name)
        )
        order by lower(su.last_name), lower(su.first_name)
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.system_user su
    join public.user_role ur on ur.user_id = su.user_id
    join public.role r on r.role_id = ur.role_id
    where su.business_id = v_business_id
      and su.is_active
      and r.role_name = 'Manager';

    return jsonb_build_object('managers', v_rows);
  end if;

  if p_operation in ('employee.create', 'employee.update') then
    if not v_can_manage then
      raise sqlstate 'PT403'
        using message = 'Employee management permission is required.';
    end if;

    if p_operation = 'employee.create' then
      perform vision_private.fields(
        p_input,
        array[
          'first_name', 'last_name', 'email', 'phone',
          'job_title', 'department', 'employment_status',
          'start_date', 'manager_user_id'
        ]
      );
    else
      perform vision_private.fields(
        p_input,
        array[
          'employee_id', 'expected_revision',
          'first_name', 'last_name', 'email', 'phone',
          'job_title', 'department', 'employment_status',
          'start_date', 'manager_user_id'
        ]
      );

      v_employee_id := vision_private.pm_int(
        p_input, 'employee_id', 1, 2147483647
      );
      v_revision := vision_private.pm_int(
        p_input, 'expected_revision', 1, 2147483647
      );

      if not exists (
        select 1 from public.employee
        where employee_id = v_employee_id
          and business_id = v_business_id
          and revision = v_revision
          and (v_is_owner or manager_user_id = v_user_id)
      ) then
        raise sqlstate 'PT409'
          using message = 'Employee changed. Reload before saving.';
      end if;
    end if;

    v_first_name := nullif(btrim(p_input->>'first_name'), '');
    v_last_name := nullif(btrim(p_input->>'last_name'), '');
    v_email := nullif(lower(btrim(p_input->>'email')), '');
    v_phone := nullif(btrim(p_input->>'phone'), '');
    v_job_title := nullif(btrim(p_input->>'job_title'), '');
    v_department := nullif(btrim(p_input->>'department'), '');
    v_status := coalesce(
      nullif(p_input->>'employment_status', ''),
      'active'
    );
    v_start_date := nullif(p_input->>'start_date', '')::date;
    v_manager_user_id := nullif(p_input->>'manager_user_id', '')::integer;

    -- Managers may manage only their own team and cannot reassign staff.
    if not v_is_owner then
      v_manager_user_id := v_user_id;
    end if;

    if v_first_name is null or v_last_name is null then
      raise sqlstate 'PT400'
        using message = 'First name and last name are required.';
    end if;

    if v_email is not null
       and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      raise sqlstate 'PT400'
        using message = 'Enter a valid email address.';
    end if;

    if v_status not in ('active', 'on_leave', 'terminated') then
      raise sqlstate 'PT400'
        using message = 'Choose a valid employment status.';
    end if;

    if v_manager_user_id is not null
       and not exists (
         select 1
         from public.system_user su
         join public.user_role ur on ur.user_id = su.user_id
         join public.role r on r.role_id = ur.role_id
         where su.user_id = v_manager_user_id
           and su.business_id = v_business_id
           and su.is_active
           and r.role_name = 'Manager'
       ) then
      raise sqlstate 'PT400'
        using message = 'Choose an active manager in this business.';
    end if;

    if p_operation = 'employee.create' then
      insert into public.employee (
        business_id, first_name, last_name, email, phone,
        job_title, department, employment_status, start_date,
        manager_user_id, created_by
      )
      values (
        v_business_id, v_first_name, v_last_name, v_email, v_phone,
        v_job_title, v_department, v_status, v_start_date,
        v_manager_user_id, v_user_id
      )
      returning employee_id into v_employee_id;
    else
      update public.employee
      set
        first_name = v_first_name,
        last_name = v_last_name,
        email = v_email,
        phone = v_phone,
        job_title = v_job_title,
        department = v_department,
        employment_status = v_status,
        start_date = v_start_date,
        manager_user_id = v_manager_user_id,
        revision = revision + 1,
        updated_at = clock_timestamp()
      where employee_id = v_employee_id
        and business_id = v_business_id;
    end if;

    select to_jsonb(e) || jsonb_build_object(
      'manager_name',
      nullif(concat_ws(' ', m.first_name, m.last_name), '')
    )
    into v_result
    from public.employee e
    left join public.system_user m
      on m.user_id = e.manager_user_id
     and m.business_id = e.business_id
    where e.employee_id = v_employee_id
      and e.business_id = v_business_id;

    return jsonb_build_object('employee', v_result);
  end if;

  if p_operation like 'document.%' then
    if not v_can_manage
       or not (
         (
           v_is_owner
           and vision_private.has_permission(
             v_user_id,
             'employee_documents.manage'
           )
         )
         or (
           not v_is_owner
           and vision_private.has_permission(
             v_user_id,
             'employee_documents.manage_team'
           )
         )
       ) then
      raise sqlstate 'PT403'
        using message = 'You cannot access documents for this employee.';
    end if;
  end if;

  if p_operation in (
    'document.list',
    'document.prepare',
    'document.complete',
    'document.cancel',
    'document.download_info'
  ) then
    v_employee_id := vision_private.pm_int(
      p_input, 'employee_id', 1, 2147483647
    );

    if not exists (
      select 1
      from public.employee
      where employee_id = v_employee_id
        and business_id = v_business_id
        and (v_is_owner or manager_user_id = v_user_id)
    ) then
      raise sqlstate 'PT404'
        using message = 'Employee not found.';
    end if;
  end if;

  if p_operation = 'document.list' then
    select coalesce(
      jsonb_agg(to_jsonb(d) order by d.created_at desc),
      '[]'::jsonb
    )
    into v_rows
    from public.employee_document d
    where d.business_id = v_business_id
      and d.employee_id = v_employee_id
      and d.upload_state = 'ready';

    return jsonb_build_object(
      'employee_id', v_employee_id,
      'documents', v_rows
    );
  end if;

  if p_operation = 'document.prepare' then
    v_file_name := nullif(btrim(p_input->>'file_name'), '');
    v_file_type := p_input->>'file_type';
    v_byte_size := (p_input->>'byte_size')::integer;

    if v_file_name is null or length(v_file_name) > 255 then
      raise sqlstate 'PT400' using message = 'Enter a valid file name.';
    end if;

    if v_file_type not in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg'
    ) then
      raise sqlstate 'PT400' using message = 'This file type is not supported.';
    end if;

    if v_byte_size < 1 or v_byte_size > 10485760 then
      raise sqlstate 'PT400' using message = 'Files must be 10 MiB or smaller.';
    end if;

    v_storage_path := format(
      'business-%s/employee-%s/%s',
      v_business_id,
      v_employee_id,
      gen_random_uuid()::text
    );

    insert into public.employee_document (
      business_id, employee_id, file_name, file_type,
      byte_size, storage_path, uploaded_by
    )
    values (
      v_business_id, v_employee_id, v_file_name, v_file_type,
      v_byte_size, v_storage_path, v_user_id
    )
    returning employee_document_id into v_document_id;

    select to_jsonb(d) into v_result
    from public.employee_document d
    where d.employee_document_id = v_document_id;

    return jsonb_build_object('document', v_result);
  end if;

  if p_operation in (
    'document.complete',
    'document.cancel',
    'document.download_info'
  ) then
    v_document_id := vision_private.pm_int(
      p_input, 'employee_document_id', 1, 2147483647
    );

    select *
    into v_result
    from (
      select to_jsonb(d) as row_data
      from public.employee_document d
      where d.employee_document_id = v_document_id
        and d.employee_id = v_employee_id
        and d.business_id = v_business_id
    ) found_document;

    if v_result is null then
      raise sqlstate 'PT404' using message = 'Document not found.';
    end if;
  end if;

  if p_operation = 'document.complete' then
    update public.employee_document
    set upload_state = 'ready', uploaded_at = clock_timestamp()
    where employee_document_id = v_document_id
      and employee_id = v_employee_id
      and business_id = v_business_id
      and upload_state = 'pending';

    if not found then
      raise sqlstate 'PT409'
        using message = 'Document upload is no longer pending.';
    end if;
  elsif p_operation = 'document.cancel' then
    update public.employee_document
    set upload_state = 'cancelled'
    where employee_document_id = v_document_id
      and employee_id = v_employee_id
      and business_id = v_business_id
      and upload_state = 'pending';

    return jsonb_build_object(
      'cancelled', true,
      'storage_path', v_result->'row_data'->>'storage_path'
    );
  elsif p_operation = 'document.download_info' then
    if v_result->'row_data'->>'upload_state' <> 'ready' then
      raise sqlstate 'PT404' using message = 'Document is not available.';
    end if;

    return jsonb_build_object('document', v_result->'row_data');
  end if;

  if p_operation = 'document.complete' then
    select to_jsonb(d) into v_result
    from public.employee_document d
    where d.employee_document_id = v_document_id
      and d.business_id = v_business_id;

    return jsonb_build_object('document', v_result);
  end if;

  raise sqlstate 'PT400' using message = 'Unsupported employee operation.';
end;
$$;

revoke all on function public.employee_workspace(text, jsonb)
  from public, anon;

grant execute on function public.employee_workspace(text, jsonb)
  to authenticated;

notify pgrst, 'reload schema';

commit;
