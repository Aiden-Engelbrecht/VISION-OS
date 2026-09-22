begin;

create unique index if not exists finance_branch_business_key
  on public.branch(branch_id, business_id);

create unique index if not exists finance_customer_business_key
  on public.customer(customer_id, business_id);

create unique index if not exists finance_user_business_key
  on public.system_user(user_id, business_id);

create table public.transaction_type (
  transaction_type_id integer generated always as identity primary key,
  type_name varchar(30) not null unique,
  category varchar(20) not null
    check (category in ('receivable','cash_in','cash_out'))
);

insert into public.transaction_type(type_name,category) values
  ('invoice','receivable'),
  ('payment','cash_in'),
  ('income','cash_in'),
  ('expense','cash_out');

create table public.financial_transaction (
  transaction_id integer generated always as identity primary key,

  business_id integer not null
    references public.business(business_id),

  customer_id integer,
  branch_id integer not null,

  transaction_type_id integer not null
    references public.transaction_type,

  recorded_by integer not null,

  reference_number text generated always as
    ('FIN-' || lpad(transaction_id::text,10,'0')) stored unique,

  amount numeric(18,2) not null
    check (amount > 0 and amount <= 999999999999.99),

  currency varchar(3) not null default 'ZAR'
    check (currency = 'ZAR'),

  status varchar(10) not null
    check (status in ('draft','issued','posted','void')),

  issue_date date,
  due_date date,

  transaction_date timestamptz not null default clock_timestamp(),

  invoice_id integer,
  description varchar(2000),

  customer_snapshot jsonb,
  business_snapshot jsonb,

  issued_at timestamptz,
  voided_at timestamptz,
  void_reason varchar(500),

  revision integer not null default 1
    check (revision > 0),

  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),

  request_id uuid not null,
  request_payload jsonb not null,

  unique(transaction_id,business_id),
  unique(business_id,request_id),

  foreign key(customer_id,business_id)
    references public.customer(customer_id,business_id),

  foreign key(branch_id,business_id)
    references public.branch(branch_id,business_id),

  foreign key(recorded_by,business_id)
    references public.system_user(user_id,business_id),

  foreign key(invoice_id,business_id)
    references public.financial_transaction(transaction_id,business_id),

  check (
    invoice_id is null
    or invoice_id <> transaction_id
  ),

  check (
    due_date is null
    or issue_date is not null and due_date >= issue_date
  ),

  check (
    (
      status = 'void'
      and voided_at is not null
      and void_reason is not null
      and length(btrim(void_reason)) > 0
    )
    or
    (
      status <> 'void'
      and voided_at is null
      and void_reason is null
    )
  )
);

create table public.invoice_line (
  line_id integer generated always as identity primary key,

  business_id integer not null,
  transaction_id integer not null,

  position integer not null
    check (position between 1 and 100),

  description varchar(300) not null
    check (length(btrim(description)) > 0),

  quantity numeric(12,3) not null
    check (quantity > 0 and quantity <= 1000000),

  unit_price numeric(14,2) not null
    check (
      unit_price >= 0
      and unit_price <= 999999999999.99
    ),

  line_total numeric(18,2) generated always as
    (round(quantity * unit_price,2)) stored,

  unique(transaction_id,position),

  foreign key(transaction_id,business_id)
    references public.financial_transaction(transaction_id,business_id)
);

create index finance_business_date
  on public.financial_transaction(
    business_id,
    transaction_date desc,
    transaction_id desc
  );

create index finance_customer
  on public.financial_transaction(business_id,customer_id);

create index finance_invoice_payments
  on public.financial_transaction(business_id,invoice_id,status);

create index finance_due
  on public.financial_transaction(business_id,status,due_date);

alter table public.transaction_type enable row level security;
alter table public.financial_transaction enable row level security;
alter table public.invoice_line enable row level security;

revoke all on
  public.transaction_type,
  public.financial_transaction,
  public.invoice_line
from public,anon,authenticated;

revoke all on sequence
  public.transaction_type_transaction_type_id_seq,
  public.financial_transaction_transaction_id_seq,
  public.invoice_line_line_id_seq
from public,anon,authenticated;

insert into public.permission(permission_code,description) values
  (
    'finance.read',
    'Read invoices, money records and cash summaries'
  ),
  (
    'finance.manage',
    'Create, issue and void finance records'
  )
on conflict(permission_code) do nothing;

insert into public.role_permission(role_id,permission_id)
select r.role_id,p.permission_id
from public.role r
cross join public.permission p
where r.role_name in ('Business Owner','Manager')
  and p.permission_code in ('finance.read','finance.manage')
on conflict(role_id,permission_id) do nothing;

create function vision_private.fin_int(
  j jsonb,
  k text,
  fallback integer default null
)
returns integer
language plpgsql
set search_path=''
as $$
declare
  n numeric;
begin
  if not(j?k) then
    return fallback;
  end if;

  if j->k = 'null'::jsonb
    or jsonb_typeof(j->k) not in ('string','number')
    or j->>k !~ '^[0-9]{1,10}$' then
    raise sqlstate 'PT400'
      using message='Invalid integer: '||k;
  end if;

  n := (j->>k)::numeric;

  if n > 2147483647 then
    raise sqlstate 'PT400'
      using message='Integer is too large: '||k;
  end if;

  return n::integer;
end
$$;

create function vision_private.fin_decimal(
  j jsonb,
  k text,
  places integer,
  maximum numeric
)
returns numeric
language plpgsql
set search_path=''
as $$
declare
  s text;
  n numeric;
begin
  s := j->>k;

  if s is null
    or jsonb_typeof(j->k) <> 'string'
    or length(s)>30
    or s !~ (
      '^(0|[1-9][0-9]*)([.][0-9]{1,'||places||'})?$'
    ) then
    raise sqlstate 'PT400'
      using message=
        k||' must be a decimal string with at most '||
        places||' decimal places.';
  end if;

  n := s::numeric;

  if n > maximum then
    raise sqlstate 'PT400'
      using message=k||' is too large.';
  end if;

  return n;
end
$$;

create function vision_private.fin_lines_total(lines jsonb)
returns numeric
language plpgsql
set search_path=''
as $$
declare
  item jsonb;
  q numeric;
  p numeric;
  total numeric:=0;
begin
  if lines is null or jsonb_typeof(lines)<>'array' then
    raise sqlstate 'PT400'
      using message='lines must be an array.';
  end if;

  if jsonb_array_length(lines) not between 1 and 100 then
    raise sqlstate 'PT400'
      using message='Provide between 1 and 100 invoice lines.';
  end if;

  for item in
    select value from jsonb_array_elements(lines)
  loop
    perform vision_private.fields(
      item,
      array['description','quantity','unit_price']
    );

    perform vision_private.txt(
      item,'description',300,true
    );

    q := vision_private.fin_decimal(
      item,'quantity',3,1000000
    );

    p := vision_private.fin_decimal(
      item,'unit_price',2,999999999999.99
    );

    if q <= 0 then
      raise sqlstate 'PT400'
        using message='Quantity must be greater than zero.';
    end if;

    total := total + round(q*p,2);
  end loop;

  if total <= 0 or total > 999999999999.99 then
    raise sqlstate 'PT400'
      using message=
        'Invoice total must be positive and within the supported amount.';
  end if;

  return total;
end
$$;

create function vision_private.fin_revision()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  new.revision:=old.revision+1;
  new.updated_at:=clock_timestamp();

  return new;
end
$$;

create trigger finance_revision
before update on public.financial_transaction
for each row
execute function vision_private.fin_revision();

create view vision_private.fin_rows as
select
  t.transaction_id,
  t.business_id,
  t.customer_id,
  t.branch_id,
  t.transaction_type_id,
  k.type_name as kind,
  k.category,
  t.recorded_by,
  t.reference_number,
  t.amount::text as amount,
  t.currency,
  t.status,
  t.issue_date,
  t.due_date,
  t.transaction_date,

  (
    t.transaction_date at time zone 'Africa/Johannesburg'
  )::date as occurred_on,

  t.invoice_id,
  t.description,
  t.issued_at,
  t.voided_at,
  t.void_reason,
  t.revision,
  t.created_at,
  t.updated_at,
  t.request_id,
  t.customer_snapshot,
  t.business_snapshot,

  coalesce(
    t.customer_snapshot->>'customer_name',
    c.customer_name
  ) as customer_name,

  coalesce(
    t.business_snapshot->>'branch_name',
    b.branch_name
  ) as branch_name,

  nullif(
    concat_ws(' ',u.first_name,u.last_name),
    ''
  ) as recorded_by_name,

  (
    case
      when k.type_name='invoice' then pay.total
      else 0
    end
  )::numeric(18,2)::text as paid_amount,

  (
    case
      when k.type_name='invoice' and t.status='issued'
        then greatest(t.amount-pay.total,0)
      else 0
    end
  )::numeric(18,2)::text as outstanding_amount,

  case
    when k.type_name<>'invoice' then t.status
    when t.status in ('draft','void') then t.status
    when pay.total >= t.amount then 'paid'
    when pay.total > 0 then 'part_paid'
    else 'unpaid'
  end as payment_status,

  coalesce(
    k.type_name='invoice'
    and t.status='issued'
    and pay.total<t.amount
    and t.due_date < (
      statement_timestamp()
        at time zone 'Africa/Johannesburg'
    )::date,
    false
  ) as overdue

from public.financial_transaction t

join public.transaction_type k
  using(transaction_type_id)

join public.branch b
  on b.branch_id=t.branch_id
 and b.business_id=t.business_id

join public.system_user u
  on u.user_id=t.recorded_by
 and u.business_id=t.business_id

left join public.customer c
  on c.customer_id=t.customer_id
 and c.business_id=t.business_id

cross join lateral (
  select coalesce(sum(p.amount),0) as total
  from public.financial_transaction p
  where p.invoice_id=t.transaction_id
    and p.business_id=t.business_id
    and p.status='posted'
) pay;

create function vision_private.fin_detail(
  b integer,
  i integer
)
returns jsonb
language sql
stable
set search_path=''
as $$
select jsonb_build_object(
  'transaction',to_jsonb(t),

  'lines',coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'line_id',l.line_id,
          'position',l.position,
          'description',l.description,
          'quantity',l.quantity::text,
          'unit_price',l.unit_price::text,
          'line_total',l.line_total::text
        )
        order by l.position
      )
      from public.invoice_line l
      where l.business_id=b
        and l.transaction_id=i
    ),
    '[]'::jsonb
  )
)
from vision_private.fin_rows t
where t.business_id=b
  and t.transaction_id=i;
$$;

revoke all on vision_private.fin_rows
from public,anon,authenticated;

revoke all on function
  vision_private.fin_int(jsonb,text,integer),
  vision_private.fin_decimal(jsonb,text,integer,numeric),
  vision_private.fin_lines_total(jsonb),
  vision_private.fin_revision(),
  vision_private.fin_detail(integer,integer)
from public,anon,authenticated;

commit;