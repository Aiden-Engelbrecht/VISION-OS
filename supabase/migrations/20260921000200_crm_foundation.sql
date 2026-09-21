begin;

create unique index if not exists pm_system_user_business_key
  on public.system_user(user_id, business_id);

create table public.customer (
  customer_id integer generated always as identity primary key,

  business_id integer not null
    references public.business(business_id) on delete restrict,

  customer_name varchar(200) not null
    check (length(btrim(customer_name)) between 1 and 200),

  contact_person varchar(200),
  email varchar(254),
  phone varchar(40),

  contract_status varchar(20) not null default 'none'
    check (
      contract_status in (
        'none', 'pending', 'active', 'expired', 'terminated'
      )
    ),

  is_active boolean not null default true,
  created_by integer not null,

  revision integer not null default 1
    check (revision > 0),

  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  unique(customer_id, business_id),

  foreign key(created_by, business_id)
    references public.system_user(user_id, business_id)
    on delete restrict
);

create table public.customer_interaction (
  interaction_id integer generated always as identity primary key,

  business_id integer not null,
  customer_id integer not null,
  user_id integer not null,

  interaction_type varchar(20) not null
    check (
      interaction_type in (
        'call', 'email', 'meeting', 'note', 'other'
      )
    ),

  notes text not null
    check (length(btrim(notes)) between 1 and 10000),

  interaction_date timestamptz not null default clock_timestamp(),

  voided_at timestamptz,
  voided_by integer,
  void_reason varchar(500),

  revision integer not null default 1
    check (revision > 0),

  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  foreign key(customer_id, business_id)
    references public.customer(customer_id, business_id)
    on delete restrict,

  foreign key(user_id, business_id)
    references public.system_user(user_id, business_id)
    on delete restrict,

  foreign key(voided_by, business_id)
    references public.system_user(user_id, business_id)
    on delete restrict,

  check (
    (
      voided_at is null
      and voided_by is null
      and void_reason is null
    )
    or
    (
      voided_at is not null
      and voided_by is not null
      and void_reason is not null
      and length(btrim(void_reason)) between 1 and 500
    )
  )
);

create index crm_customer_business_name
  on public.customer(
    business_id,
    lower(customer_name),
    customer_id
  );

create index crm_customer_status
  on public.customer(
    business_id,
    is_active,
    contract_status
  );

create index crm_interaction_customer_date
  on public.customer_interaction(
    business_id,
    customer_id,
    interaction_date desc,
    interaction_id desc
  );

create index crm_interaction_author
  on public.customer_interaction(user_id);

create index crm_interaction_void_actor
  on public.customer_interaction(voided_by);

alter table public.customer enable row level security;
alter table public.customer_interaction enable row level security;

revoke all on public.customer, public.customer_interaction
  from public, anon, authenticated;

revoke all on sequence
  public.customer_customer_id_seq,
  public.customer_interaction_interaction_id_seq
  from public, anon, authenticated;

insert into public.permission(permission_code, description)
values
  (
    'crm.read',
    'Read business customers and interactions'
  ),
  (
    'crm.manage',
    'Manage customers and record or correct interactions'
  )
on conflict(permission_code) do nothing;

insert into public.role_permission(role_id, permission_id)
select r.role_id, p.permission_id
from public.role r
cross join public.permission p
where r.role_name in ('Business Owner', 'Manager')
  and p.permission_code in ('crm.read', 'crm.manage')
on conflict(role_id, permission_id) do nothing;

create function vision_private.crm_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger crm_customer_revision
before update on public.customer
for each row
execute function vision_private.crm_revision();

create trigger crm_interaction_revision
before update on public.customer_interaction
for each row
execute function vision_private.crm_revision();

create function vision_private.crm_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_actor integer;
  v_action text;
  v_changed text;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_action := 'DELETE';
  else
    v_row := to_jsonb(new);

    v_action := case
      when tg_op = 'INSERT' then 'CREATE'
      else 'UPDATE'
    end;
  end if;

  select su.user_id into v_actor
  from public.system_user su
  where su.auth_user_id = auth.uid()
    and su.business_id = (v_row->>'business_id')::integer;

  if auth.uid() is not null and v_actor is null then
    raise sqlstate 'PT403'
      using message = 'Invalid audit actor.';
  end if;

  if tg_op = 'UPDATE' then
    select string_agg(k, ', ' order by k)
    into v_changed
    from jsonb_object_keys(v_row) as fields(k)
    where k not in ('revision', 'updated_at')
      and (v_row->k) is distinct from (to_jsonb(old)->k);
  end if;

  insert into public.audit_log(
    business_id,
    user_id,
    action,
    entity_name,
    entity_id,
    description,
    ip_address,
    action_date
  )
  values (
    (v_row->>'business_id')::integer,
    v_actor,
    v_action,
    tg_table_name,
    v_row->>tg_argv[0],

    v_action || ' ' || tg_table_name || ' #' ||
      (v_row->>tg_argv[0]) ||
      case
        when v_changed is null then '.'
        else '. Changed fields: ' || v_changed || '.'
      end,

    null,
    clock_timestamp()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger crm_customer_audit
after insert or update or delete on public.customer
for each row
execute function vision_private.crm_audit('customer_id');

create trigger crm_interaction_audit
after insert or update or delete on public.customer_interaction
for each row
execute function vision_private.crm_audit('interaction_id');

create view vision_private.crm_customer_rows as
select
  c.*,
  history.interaction_count,
  history.last_interaction_at,

  (
    c.is_active
    and (
      history.last_interaction_at is null
      or history.last_interaction_at
        < statement_timestamp() - interval '30 days'
    )
  ) as needs_follow_up

from public.customer c

cross join lateral (
  select
    count(*) as interaction_count,
    max(i.interaction_date) as last_interaction_at
  from public.customer_interaction i
  where i.customer_id = c.customer_id
    and i.business_id = c.business_id
    and i.voided_at is null
) history;

create view vision_private.crm_interaction_rows as
select
  i.*,
  c.customer_name,
  c.is_active as customer_active,

  nullif(
    concat_ws(' ', author.first_name, author.last_name),
    ''
  ) as recorded_by_name

from public.customer_interaction i

join public.customer c
  on c.customer_id = i.customer_id
 and c.business_id = i.business_id

join public.system_user author
  on author.user_id = i.user_id
 and author.business_id = i.business_id;

revoke all on
  vision_private.crm_customer_rows,
  vision_private.crm_interaction_rows
  from public, anon, authenticated;

revoke all on function
  vision_private.crm_revision(),
  vision_private.crm_audit()
  from public, anon, authenticated;

commit;