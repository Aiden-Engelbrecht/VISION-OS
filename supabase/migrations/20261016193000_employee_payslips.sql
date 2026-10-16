begin;

alter table public.employee
  add column if not exists linked_user_id integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'employee_linked_user_business_fk'
      and conrelid = 'public.employee'::regclass
  ) then
    alter table public.employee
      add constraint employee_linked_user_business_fk
      foreign key (business_id, linked_user_id)
      references public.system_user (business_id, user_id)
      on delete restrict;
  end if;
end;
$$;

-- Safely link existing records when the employee email exactly matches
-- an active login account in the same business.
update public.employee e
set linked_user_id = su.user_id
from public.system_user su
where e.business_id = su.business_id
  and lower(e.email) = lower(su.email)
  and su.is_active
  and e.linked_user_id is null;

create unique index if not exists employee_business_linked_user_unique
  on public.employee (business_id, linked_user_id)
  where linked_user_id is not null;

create table public.employee_payslip (
  payslip_id integer generated always as identity primary key,
  business_id integer not null,
  employee_id integer not null,

  pay_period date not null
    check (extract(day from pay_period) = 1),

  file_name varchar(255) not null
    check (length(btrim(file_name)) between 1 and 255),
  byte_size integer not null
    check (byte_size between 1 and 10485760),
  storage_path text not null unique,

  upload_state varchar(20) not null default 'pending'
    check (upload_state in ('pending', 'ready', 'cancelled')),

  created_by integer not null,
  created_at timestamptz not null default clock_timestamp(),
  uploaded_at timestamptz,

  unique (business_id, employee_id, pay_period),

  foreign key (business_id, employee_id)
    references public.employee (business_id, employee_id)
    on delete restrict,

  foreign key (business_id, created_by)
    references public.system_user (business_id, user_id)
    on delete restrict,

  check (
    (upload_state = 'ready' and uploaded_at is not null)
    or
    (upload_state <> 'ready' and uploaded_at is null)
  )
);

create index employee_payslip_business_period
  on public.employee_payslip (
    business_id,
    pay_period desc,
    employee_id
  );

alter table public.employee_payslip enable row level security;

revoke all on public.employee_payslip
  from public, anon, authenticated;

revoke all on sequence public.employee_payslip_payslip_id_seq
  from public, anon, authenticated;

insert into public.permission (permission_code, description)
values
  ('payslips.read', 'Read payslips permitted for the signed-in user'),
  ('payslips.manage', 'Link employee accounts and upload employee payslips')
on conflict (permission_code) do nothing;

insert into public.role_permission (role_id, permission_id)
select r.role_id, p.permission_id
from public.role r
cross join public.permission p
where
  (r.role_name = 'Business Owner'
    and p.permission_code in ('payslips.read', 'payslips.manage'))
  or
  (r.role_name in ('Manager', 'Operations Staff')
    and p.permission_code = 'payslips.read')
on conflict (role_id, permission_id) do nothing;

create or replace function public.employee_payslip_workspace(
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
  v_is_manager boolean;

  v_employee_id integer;
  v_linked_user_id integer;
  v_payslip_id integer;
  v_byte_size integer;
  v_file_name text;
  v_storage_path text;
  v_pay_period date;

  v_row jsonb;
  v_rows jsonb;
  v_accounts jsonb;
  v_employees jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401' using message = 'Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400' using message = 'Send a JSON object.';
  end if;

  if p_operation not in (
    'payslip.list',
    'accounts.list',
    'account.link',
    'payslip.prepare',
    'payslip.complete',
    'payslip.cancel',
    'payslip.download_info'
  ) then
    raise sqlstate 'PT400' using message = 'Unknown payslip operation.';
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

  if not vision_private.has_permission(v_user_id, 'payslips.read') then
    raise sqlstate 'PT403'
      using message = 'Payslip read permission is required.';
  end if;

  select exists (
    select 1
    from public.user_role ur
    join public.role r on r.role_id = ur.role_id
    where ur.user_id = v_user_id
      and r.role_name = 'Business Owner'
  )
  into v_is_owner;

  select exists (
    select 1
    from public.user_role ur
    join public.role r on r.role_id = ur.role_id
    where ur.user_id = v_user_id
      and r.role_name = 'Manager'
  )
  into v_is_manager;

  if p_operation = 'payslip.list' then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'payslip_id', ps.payslip_id,
          'employee_id', e.employee_id,
          'employee_name', concat_ws(' ', e.first_name, e.last_name),
          'pay_period', ps.pay_period,
          'file_name', ps.file_name,
          'byte_size', ps.byte_size,
          'uploaded_at', ps.uploaded_at
        )
        order by ps.pay_period desc, lower(e.last_name), lower(e.first_name)
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.employee_payslip ps
    join public.employee e
      on e.business_id = ps.business_id
     and e.employee_id = ps.employee_id
    where ps.business_id = v_business_id
      and ps.upload_state = 'ready'
      and (
        v_is_owner
        or e.linked_user_id = v_user_id
        or (v_is_manager and e.manager_user_id = v_user_id)
      );

    return jsonb_build_object('payslips', v_rows);
  end if;

  if p_operation = 'accounts.list' then
    if not v_is_owner
       or not vision_private.has_permission(v_user_id, 'payslips.manage') then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can manage payslip account links.';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', su.user_id,
          'name', concat_ws(' ', su.first_name, su.last_name),
          'email', su.email
        )
        order by lower(su.last_name), lower(su.first_name)
      ),
      '[]'::jsonb
    )
    into v_accounts
    from public.system_user su
    where su.business_id = v_business_id
      and su.is_active
      and exists (
        select 1
        from public.user_role ur
        join public.role r on r.role_id = ur.role_id
        where ur.user_id = su.user_id
          and r.role_name in ('Manager', 'Operations Staff')
      );

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'employee_id', e.employee_id,
          'name', concat_ws(' ', e.first_name, e.last_name),
          'linked_user_id', e.linked_user_id,
          'linked_user_name',
            case
              when linked.user_id is null then null
              else concat_ws(' ', linked.first_name, linked.last_name)
            end,
          'linked_user_email', linked.email
        )
        order by lower(e.last_name), lower(e.first_name)
      ),
      '[]'::jsonb
    )
    into v_employees
    from public.employee e
    left join public.system_user linked
      on linked.user_id = e.linked_user_id
     and linked.business_id = e.business_id
    where e.business_id = v_business_id;

    return jsonb_build_object(
      'accounts', v_accounts,
      'employees', v_employees
    );
  end if;

  if p_operation = 'account.link' then
    if not v_is_owner
       or not vision_private.has_permission(v_user_id, 'payslips.manage') then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can link employee accounts.';
    end if;

    perform vision_private.fields(
      p_input,
      array['employee_id', 'linked_user_id']
    );

    v_employee_id := vision_private.pm_int(
      p_input, 'employee_id', 1, 2147483647
    );
    v_linked_user_id := nullif(p_input->>'linked_user_id', '')::integer;

    if not exists (
      select 1
      from public.employee
      where business_id = v_business_id
        and employee_id = v_employee_id
    ) then
      raise sqlstate 'PT404' using message = 'Employee not found.';
    end if;

    if v_linked_user_id is not null
       and not exists (
         select 1
         from public.system_user su
         where su.user_id = v_linked_user_id
           and su.business_id = v_business_id
           and su.is_active
           and exists (
             select 1
             from public.user_role ur
             join public.role r on r.role_id = ur.role_id
             where ur.user_id = su.user_id
               and r.role_name in ('Manager', 'Operations Staff')
           )
       ) then
      raise sqlstate 'PT400'
        using message = 'Choose an active manager or operations staff account in this business.';
    end if;

    update public.employee
    set linked_user_id = v_linked_user_id,
        revision = revision + 1,
        updated_at = clock_timestamp()
    where business_id = v_business_id
      and employee_id = v_employee_id;

    return jsonb_build_object('linked', true);
  end if;

  if p_operation = 'payslip.prepare' then
    if not v_is_owner
       or not vision_private.has_permission(v_user_id, 'payslips.manage') then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can upload payslips.';
    end if;

    perform vision_private.fields(
      p_input,
      array['employee_id', 'pay_period', 'file_name', 'byte_size']
    );

    v_employee_id := vision_private.pm_int(
      p_input, 'employee_id', 1, 2147483647
    );
    v_pay_period := (p_input->>'pay_period')::date;
    v_file_name := nullif(btrim(p_input->>'file_name'), '');
    v_byte_size := (p_input->>'byte_size')::integer;

    if v_pay_period is null
       or extract(day from v_pay_period) <> 1 then
      raise sqlstate 'PT400'
        using message = 'Choose a valid monthly pay period.';
    end if;

    if v_file_name is null or length(v_file_name) > 255 then
      raise sqlstate 'PT400' using message = 'Enter a valid file name.';
    end if;

    if v_byte_size < 1 or v_byte_size > 10485760 then
      raise sqlstate 'PT400'
        using message = 'Payslip files must be 10 MiB or smaller.';
    end if;

    if not exists (
      select 1
      from public.employee
      where business_id = v_business_id
        and employee_id = v_employee_id
    ) then
      raise sqlstate 'PT404' using message = 'Employee not found.';
    end if;

    v_storage_path := format(
      'business-%s/employee-%s/%s',
      v_business_id,
      v_employee_id,
      gen_random_uuid()::text
    );

    insert into public.employee_payslip (
      business_id,
      employee_id,
      pay_period,
      file_name,
      byte_size,
      storage_path,
      created_by
    )
    values (
      v_business_id,
      v_employee_id,
      v_pay_period,
      v_file_name,
      v_byte_size,
      v_storage_path,
      v_user_id
    )
    returning payslip_id into v_payslip_id;

    select to_jsonb(ps)
    into v_row
    from public.employee_payslip ps
    where ps.payslip_id = v_payslip_id;

    return jsonb_build_object('payslip', v_row);
  end if;

  if p_operation in (
    'payslip.complete',
    'payslip.cancel',
    'payslip.download_info'
  ) then
    v_payslip_id := vision_private.pm_int(
      p_input, 'payslip_id', 1, 2147483647
    );

    select to_jsonb(ps) || jsonb_build_object(
      'employee_name', concat_ws(' ', e.first_name, e.last_name),
      'manager_user_id', e.manager_user_id,
      'linked_user_id', e.linked_user_id
    )
    into v_row
    from public.employee_payslip ps
    join public.employee e
      on e.business_id = ps.business_id
     and e.employee_id = ps.employee_id
    where ps.business_id = v_business_id
      and ps.payslip_id = v_payslip_id
      and (
        v_is_owner
        or e.linked_user_id = v_user_id
        or (v_is_manager and e.manager_user_id = v_user_id)
      );

    if v_row is null then
      raise sqlstate 'PT404' using message = 'Payslip not found.';
    end if;
  end if;

  if p_operation = 'payslip.download_info' then
    if v_row->>'upload_state' <> 'ready' then
      raise sqlstate 'PT404' using message = 'Payslip is not available.';
    end if;

    return jsonb_build_object('payslip', v_row);
  end if;

  if p_operation = 'payslip.complete' then
    if not v_is_owner then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can complete an upload.';
    end if;

    update public.employee_payslip
    set upload_state = 'ready',
        uploaded_at = clock_timestamp()
    where payslip_id = v_payslip_id
      and business_id = v_business_id
      and upload_state = 'pending';

    if not found then
      raise sqlstate 'PT409'
        using message = 'Payslip upload is no longer pending.';
    end if;

    return jsonb_build_object('completed', true);
  end if;

  if p_operation = 'payslip.cancel' then
    if not v_is_owner then
      raise sqlstate 'PT403'
        using message = 'Only the business owner can cancel an upload.';
    end if;

    update public.employee_payslip
    set upload_state = 'cancelled'
    where payslip_id = v_payslip_id
      and business_id = v_business_id
      and upload_state = 'pending';

    return jsonb_build_object(
      'cancelled', true,
      'storage_path', v_row->>'storage_path'
    );
  end if;

  raise sqlstate 'PT400' using message = 'Unsupported payslip operation.';
end;
$$;

revoke all on function public.employee_payslip_workspace(text, jsonb)
  from public, anon;

grant execute on function public.employee_payslip_workspace(text, jsonb)
  to authenticated;

notify pgrst, 'reload schema';

commit;