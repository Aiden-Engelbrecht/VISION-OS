begin;

alter table public.project
  add column if not exists project_type text;

alter table public.project
  add column if not exists customer_id integer;

update public.project
set project_type = 'internal'
where project_type is null;

alter table public.project
  alter column project_type set default 'internal';

alter table public.project
  alter column project_type set not null;

alter table public.project
  drop constraint if exists project_project_type_check;

alter table public.project
  add constraint project_project_type_check
  check (
    project_type in ('internal', 'client')
  );

alter table public.project
  drop constraint if exists project_customer_business_fk;

alter table public.project
  add constraint project_customer_business_fk
  foreign key (
    customer_id,
    business_id
  )
  references public.customer (
    customer_id,
    business_id
  )
  on update restrict
  on delete restrict;

alter table public.project
  drop constraint if exists project_customer_requirement_check;

alter table public.project
  add constraint project_customer_requirement_check
  check (
    (
      project_type = 'internal'
      and customer_id is null
    )
    or
    (
      project_type = 'client'
      and customer_id is not null
    )
  );

create index if not exists project_business_customer_idx
  on public.project (
    business_id,
    customer_id
  )
  where customer_id is not null;

create index if not exists project_business_type_idx
  on public.project (
    business_id,
    project_type,
    project_id desc
  );

comment on column public.project.project_type is
  'Identifies whether the project is internal or linked to a CRM client.';

comment on column public.project.customer_id is
  'The CRM client that originated the project. Required for client projects and empty for internal projects.';

alter function public.projects_workspace(text, jsonb)
  rename to projects_workspace_core;

revoke all
on function public.projects_workspace_core(text, jsonb)
from public, anon, authenticated;

create or replace function vision_private.apply_project_client_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  configured_type text;
  configured_customer text;
begin
  configured_type :=
    nullif(
      current_setting(
        'vision_os.project_type',
        true
      ),
      ''
    );

  configured_customer :=
    nullif(
      current_setting(
        'vision_os.project_customer_id',
        true
      ),
      ''
    );

  if configured_type is not null then
    new.project_type := configured_type;
  elsif tg_op = 'INSERT' then
    new.project_type := 'internal';
  end if;

  if configured_customer = '__null__' then
    new.customer_id := null;
  elsif configured_customer is not null then
    new.customer_id := configured_customer::integer;
  elsif tg_op = 'INSERT' then
    new.customer_id := null;
  end if;

  return new;
end;
$$;

drop trigger if exists apply_project_client_link
on public.project;

create trigger apply_project_client_link
before insert or update on public.project
for each row
execute function vision_private.apply_project_client_link();

create or replace function vision_private.enrich_project_workspace_result(
  payload jsonb,
  business_scope integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb := payload;
  project_item jsonb;
begin
  if result is null then
    return result;
  end if;

  if result ? 'projects' then
    result := jsonb_set(
      result,
      '{projects}',
      coalesce(
        (
          select jsonb_agg(
            project_row.item
            ||
            jsonb_build_object(
              'customer_name',
              customer.customer_name
            )
            order by project_row.position
          )
          from jsonb_array_elements(
            coalesce(
              result->'projects',
              '[]'::jsonb
            )
          )
          with ordinality as project_row(
            item,
            position
          )
          left join public.customer customer
            on customer.business_id = business_scope
           and customer.customer_id =
             case
               when jsonb_typeof(
                 project_row.item->'customer_id'
               ) = 'number'
               then (
                 project_row.item->>'customer_id'
               )::integer
               else null
             end
        ),
        '[]'::jsonb
      ),
      true
    );
  end if;

  if result ? 'project' then
    project_item := result->'project';

    result := jsonb_set(
      result,
      '{project}',
      project_item
      ||
      jsonb_build_object(
        'customer_name',
        (
          select customer.customer_name
          from public.customer customer
          where customer.business_id =
            business_scope
            and customer.customer_id =
              case
                when jsonb_typeof(
                  project_item->'customer_id'
                ) = 'number'
                then (
                  project_item->>'customer_id'
                )::integer
                else null
              end
        )
      ),
      true
    );
  end if;

  return result;
end;
$$;

revoke all
on function vision_private.enrich_project_workspace_result(
  jsonb,
  integer
)
from public, anon, authenticated;

create or replace function public.projects_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business_scope integer;
  user_scope integer;
  project_kind text;
  customer_value integer;
  forwarded_input jsonb;
  result jsonb;
  list_limit integer;
  list_offset integer;
  list_total bigint;
  list_rows jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null
     or jsonb_typeof(p_input) <> 'object'
  then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  select
    su.business_id,
    su.user_id
  into
    business_scope,
    user_scope
  from public.system_user as su
  join public.business as business_row
    on business_row.business_id =
        su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and business_row.is_active;

  if user_scope is null then
    raise sqlstate 'PT403'
      using message =
        'An active business account is required.';
  end if;

  if p_operation = 'project.client.list' then
    if not vision_private.has_permission(
      user_scope,
      'projects.manage'
    ) then
      raise sqlstate 'PT403'
        using message =
          'Project management permission required.';
    end if;

    perform vision_private.fields(
      p_input,
      array[
        'limit',
        'offset',
        'q'
      ]
    );

    list_limit :=
      vision_private.pm_int(
        p_input,
        'limit',
        1,
        100,
        100
      );

    list_offset :=
      vision_private.pm_int(
        p_input,
        'offset',
        0,
        1000000,
        0
      );

    with matching as (
      select
        customer.customer_id,
        customer.customer_name,
        customer.contact_person,
        customer.is_active
      from public.customer customer
      where customer.business_id =
        business_scope
        and customer.is_active
        and (
          not (p_input ? 'q')
          or nullif(
            btrim(p_input->>'q'),
            ''
          ) is null
          or strpos(
            lower(customer.customer_name),
            lower(
              btrim(p_input->>'q')
            )
          ) > 0
        )
    ),
    page as (
      select *
      from matching
      order by
        lower(customer_name),
        customer_id
      limit list_limit
      offset list_offset
    )
    select
      (
        select count(*)
        from matching
      ),
      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by
              lower(page.customer_name),
              page.customer_id
          )
          from page
        ),
        '[]'::jsonb
      )
    into
      list_total,
      list_rows;

    return jsonb_build_object(
      'clients',
      list_rows,
      'pagination',
      jsonb_build_object(
        'limit',
        list_limit,
        'offset',
        list_offset,
        'total',
        list_total
      )
    );
  end if;

  forwarded_input :=
    p_input
    - 'project_type'
    - 'customer_id';

  if p_operation in (
    'project.create',
    'project.update'
  ) then
    if p_operation = 'project.create' then
      project_kind :=
        coalesce(
          nullif(
            btrim(
              p_input->>'project_type'
            ),
            ''
          ),
          'internal'
        );
    elsif p_input ? 'project_type' then
      project_kind :=
        nullif(
          btrim(
            p_input->>'project_type'
          ),
          ''
        );
    else
      project_kind := null;
    end if;

    if project_kind is not null
       and project_kind not in (
         'internal',
         'client'
       )
    then
      raise sqlstate 'PT400'
        using message =
          'Project type must be internal or client.';
    end if;

    if p_input ? 'customer_id'
       and p_input->'customer_id' <>
         'null'::jsonb
    then
      if jsonb_typeof(
        p_input->'customer_id'
      ) not in ('number', 'string')
         or (
           p_input->>'customer_id'
         ) !~ '^[1-9][0-9]*$'
         or length(
           p_input->>'customer_id'
         ) > 10
      then
        raise sqlstate 'PT400'
          using message =
            'Choose a valid client.';
      end if;

      customer_value :=
        (
          p_input->>'customer_id'
        )::integer;
    else
      customer_value := null;
    end if;

    if project_kind = 'internal' then
      customer_value := null;
    end if;

    if project_kind = 'client'
       and customer_value is null
    then
      raise sqlstate 'PT400'
        using message =
          'Choose the client linked to this project.';
    end if;

    if customer_value is not null
       and not exists (
         select 1
         from public.customer customer
         where customer.customer_id =
           customer_value
           and customer.business_id =
             business_scope
           and customer.is_active
       )
    then
      raise sqlstate 'PT400'
        using message =
          'Choose an active client from this business.';
    end if;

    perform set_config(
      'vision_os.project_type',
      coalesce(
        project_kind,
        ''
      ),
      true
    );

    perform set_config(
      'vision_os.project_customer_id',
      case
        when project_kind = 'internal'
          then '__null__'
        when customer_value is not null
          then customer_value::text
        when p_input ? 'customer_id'
          then '__null__'
        else ''
      end,
      true
    );
  end if;

  result :=
    public.projects_workspace_core(
      p_operation,
      forwarded_input
    );

  if p_operation in (
    'project.list',
    'project.get',
    'project.create',
    'project.update'
  ) then
    result :=
      vision_private.enrich_project_workspace_result(
        result,
        business_scope
      );
  end if;

  return result;
end;
$$;

revoke all
on function public.projects_workspace(text, jsonb)
from public, anon;

grant execute
on function public.projects_workspace(text, jsonb)
to authenticated;

commit;