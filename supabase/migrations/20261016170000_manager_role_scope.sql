begin;

-- Managers receive team-specific permissions. The underlying manage
-- permissions are also granted because the existing owner implementation
-- checks them; that implementation is revoked from API callers below.
insert into public.permission (permission_code, description)
values
  (
    'employees.manage_team',
    'Manage employee records assigned to the manager'
  ),
  (
    'employee_documents.manage_team',
    'Manage documents for employees assigned to the manager'
  )
on conflict (permission_code) do nothing;

-- Remove manager access to owner-level business areas. Keep read-only
-- compliance and project access; task assignment will be separated from
-- project management in a later phase.
delete from public.role_permission rp
using public.role r, public.permission p
where rp.role_id = r.role_id
  and rp.permission_id = p.permission_id
  and r.role_name = 'Manager'
  and p.permission_code in (
    'compliance.frameworks.manage',
    'crm.read',
    'crm.manage',
    'finance.read',
    'finance.manage',
    'projects.manage',
    'reports.read',
    'reports.generate',
    'reports.export',
    'settings.branches.manage',
    'users.read',
    'nerve.insights'
  );

-- The original employee function is retained as an internal worker.
-- The new public RPC below is the only API entry point and applies
-- manager team checks before forwarding operations.
alter function public.employee_workspace(text, jsonb)
  rename to employee_workspace_owner_impl;

revoke all on function public.employee_workspace_owner_impl(text, jsonb)
  from public, anon, authenticated;

-- The existing employee screen checks employees.manage to enable editing.
-- The team-specific permissions are used by the secure RPC wrapper.
insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role r
cross join public.permission p
where r.role_name = 'Manager'
  and p.permission_code in (
    'employees.read',
    'employees.manage',
    'employees.manage_team',
    'employee_documents.read',
    'employee_documents.manage',
    'employee_documents.manage_team'
  )
on conflict (role_id, permission_id) do nothing;

create function public.employee_workspace(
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
  v_is_owner boolean;
  v_is_team_manager boolean;
  v_employee_id integer;
  v_checked_employee_id integer;
  v_rows jsonb;
  v_scoped_input jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null
     or jsonb_typeof(p_input) is distinct from 'object' then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  if p_operation is null or p_operation not in (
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
    raise sqlstate 'PT400'
      using message = 'Unknown employee operation.';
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

  v_is_owner := vision_private.has_permission(
    v_user_id,
    'settings.business.manage'
  );

  v_is_team_manager := vision_private.has_permission(
    v_user_id,
    'employees.manage_team'
  );

  -- Owners retain the existing full employee-management behavior.
  if v_is_owner then
    return public.employee_workspace_owner_impl(
      p_operation,
      p_input
    );
  end if;

  -- Preserve the existing restricted behavior for any other role that has
  -- employees.read but is not a team manager.
  if not v_is_team_manager then
    return public.employee_workspace_owner_impl(
      p_operation,
      p_input
    );
  end if;

  -- A manager can list only employee records assigned to them.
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
        and e.manager_user_id = v_user_id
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
      jsonb_agg(
        to_jsonb(matching)
        order by lower(matching.last_name), lower(matching.first_name)
      ),
      '[]'::jsonb
    )
    into v_rows
    from matching;

    return jsonb_build_object('employees', v_rows);
  end if;

  -- The existing screen loads a manager list for editable employee records.
  -- Return only this manager so they can assign records to themselves.
  if p_operation = 'managers.list' then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', su.user_id,
          'name', concat_ws(' ', su.first_name, su.last_name)
        )
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.system_user su
    join public.user_role ur
      on ur.user_id = su.user_id
    join public.role r
      on r.role_id = ur.role_id
    where su.user_id = v_user_id
      and su.business_id = v_business_id
      and su.is_active
      and r.role_name = 'Manager';

    return jsonb_build_object('managers', v_rows);
  end if;

  if p_operation = 'employee.create' then
    -- Ignore a manager ID supplied by the client. New records belong to
    -- the manager performing the request.
    v_scoped_input :=
      p_input || jsonb_build_object('manager_user_id', v_user_id);

    return public.employee_workspace_owner_impl(
      p_operation,
      v_scoped_input
    );
  end if;

  if p_operation = 'employee.update' then
    v_employee_id := vision_private.pm_int(
      p_input,
      'employee_id',
      1,
      2147483647
    );

    -- Lock and verify the assigned employee before forwarding the update.
    select e.employee_id
    into v_checked_employee_id
    from public.employee e
    where e.employee_id = v_employee_id
      and e.business_id = v_business_id
      and e.manager_user_id = v_user_id
    for update;

    if v_checked_employee_id is null then
      raise sqlstate 'PT404'
        using message = 'Employee not found.';
    end if;

    -- A manager cannot transfer an employee to another manager.
    v_scoped_input :=
      p_input || jsonb_build_object('manager_user_id', v_user_id);

    return public.employee_workspace_owner_impl(
      p_operation,
      v_scoped_input
    );
  end if;

  if p_operation like 'document.%' then
    if not vision_private.has_permission(
      v_user_id,
      'employee_documents.manage_team'
    ) then
      raise sqlstate 'PT403'
        using message = 'Team document management permission is required.';
    end if;

    v_employee_id := vision_private.pm_int(
      p_input,
      'employee_id',
      1,
      2147483647
    );

    -- All document operations, including download, must belong to the
    -- manager's assigned team.
    select e.employee_id
    into v_checked_employee_id
    from public.employee e
    where e.employee_id = v_employee_id
      and e.business_id = v_business_id
      and e.manager_user_id = v_user_id
    for share;

    if v_checked_employee_id is null then
      raise sqlstate 'PT404'
        using message = 'Employee not found.';
    end if;

    return public.employee_workspace_owner_impl(
      p_operation,
      p_input
    );
  end if;

  raise sqlstate 'PT403'
    using message = 'This operation is not available to team managers.';
end;
$$;

revoke all on function public.employee_workspace(text, jsonb)
  from public, anon;

grant execute on function public.employee_workspace(text, jsonb)
  to authenticated;

create or replace function public.list_audit_events(
  p_limit integer,
  p_offset integer,
  p_entity_name text,
  p_entity_id text,
  p_action text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
  v_is_owner boolean;
  v_total bigint;
  v_events jsonb;
begin
  v_business_id :=
    public.require_compliance_business('audit.read');

  select su.user_id
  into v_user_id
  from public.system_user su
  where su.auth_user_id = auth.uid()
    and su.business_id = v_business_id
    and su.is_active;

  if v_user_id is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  v_is_owner := vision_private.has_permission(
    v_user_id,
    'settings.business.manage'
  );

  if p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 or p_offset > 1000000
  then
    raise sqlstate 'PT400'
      using message = 'Invalid pagination values.';
  end if;

  if p_entity_name is not null and p_entity_name not in (
    'compliance_framework',
    'compliance_requirement',
    'compliance_check',
    'corrective_action'
  ) then
    raise sqlstate 'PT400'
      using message = 'Invalid entity filter.';
  end if;

  if p_entity_id is not null then
    if p_entity_name is null
      or p_entity_id !~ '^[1-9][0-9]{0,9}$'
    then
      raise sqlstate 'PT400'
        using message = 'A valid entity ID requires an entity name.';
    end if;

    if p_entity_id::bigint > 2147483647 then
      raise sqlstate 'PT400'
        using message = 'Entity ID is outside the allowed range.';
    end if;
  end if;

  if p_action is not null
    and p_action not in ('CREATE', 'UPDATE', 'DELETE')
  then
    raise sqlstate 'PT400'
      using message = 'Invalid action filter.';
  end if;

  select count(*)
  into v_total
  from public.audit_log a
  where a.business_id = v_business_id
    and (p_entity_name is null or a.entity_name = p_entity_name)
    and (p_entity_id is null or a.entity_id = p_entity_id)
    and (p_action is null or a.action = p_action)
    and (
      v_is_owner
      or exists (
        select 1
        from public.employee e
        join public.system_user staff
          on staff.business_id = e.business_id
         and staff.email = e.email
        where e.business_id = a.business_id
          and e.manager_user_id = v_user_id
          and staff.user_id = a.user_id
      )
    );

  select coalesce(
    jsonb_agg(
      to_jsonb(events) - 'sort_id'
      order by events.action_date desc, events.sort_id desc
    ),
    '[]'::jsonb
  )
  into v_events
  from (
    select
      a.audit_log_id as sort_id,
      a.audit_log_id::text as audit_log_id,
      a.business_id,
      a.user_id,
      nullif(
        btrim(concat_ws(' ', u.first_name, u.last_name)),
        ''
      ) as actor_name,
      a.action,
      a.entity_name,
      a.entity_id,
      a.description,
      a.ip_address,
      a.action_date
    from public.audit_log a
    left join public.system_user u
      on u.user_id = a.user_id
    where a.business_id = v_business_id
      and (p_entity_name is null or a.entity_name = p_entity_name)
      and (p_entity_id is null or a.entity_id = p_entity_id)
      and (p_action is null or a.action = p_action)
      and (
        v_is_owner
        or exists (
          select 1
          from public.employee e
          join public.system_user staff
            on staff.business_id = e.business_id
           and staff.email = e.email
          where e.business_id = a.business_id
            and e.manager_user_id = v_user_id
            and staff.user_id = a.user_id
        )
      )
    order by a.action_date desc, a.audit_log_id desc
    limit p_limit
    offset p_offset
  ) as events;

  return jsonb_build_object(
    'events', v_events,
    'pagination', jsonb_build_object(
      'limit', p_limit,
      'offset', p_offset,
      'total', v_total
    )
  );
end;
$$;

revoke all on function public.list_audit_events(
  integer, integer, text, text, text
) from public, anon;

grant execute on function public.list_audit_events(
  integer, integer, text, text, text
) to authenticated;

notify pgrst, 'reload schema';

commit;