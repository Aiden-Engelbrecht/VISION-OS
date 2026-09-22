begin;

create function public.finance_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  b integer;
  u integer;
  i integer;
  cid integer;
  bid integer;
  iid integer;
  rev integer;
  lim integer;
  off integer;
  total bigint;
  typ integer;

  row0 public.financial_transaction%rowtype;
  prior public.financial_transaction%rowtype;

  v_kind text;
  q text;
  state text;
  ps text;
  ov text;
  reason text;
  descr text;

  req uuid;
  payload jsonb;
  item jsonb;
  pos integer;
  result jsonb;
  rows0 jsonb;

  amt numeric;
  paid numeric;

  issued date;
  due date;
  occurred date;
  d1 date;
  d2 date;

  today date := (
    statement_timestamp()
      at time zone 'Africa/Johannesburg'
  )::date;

  writing boolean;
  creating boolean;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message='Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input)<>'object' then
    raise sqlstate 'PT400'
      using message='Send a JSON object.';
  end if;

  if p_operation is null or p_operation not in (
    'options',
    'list',
    'detail',
    'invoice.create',
    'invoice.update',
    'invoice.issue',
    'payment.create',
    'cash.create',
    'void',
    'overview',
    'audit'
  ) then
    raise sqlstate 'PT400'
      using message='Unknown finance operation.';
  end if;

  select su.business_id,su.user_id
  into b,u
  from public.system_user su
  join public.business biz
    on biz.business_id=su.business_id
  where su.auth_user_id=auth.uid()
    and su.is_active
    and biz.is_active
  for share of su,biz;

  if u is null then
    raise sqlstate 'PT403'
      using message='An active business account is required.';
  end if;

  if not vision_private.has_permission(u,'finance.read') then
    raise sqlstate 'PT403'
      using message='Finance read permission required.';
  end if;

  writing := p_operation in (
    'invoice.create',
    'invoice.update',
    'invoice.issue',
    'payment.create',
    'cash.create',
    'void'
  );

  creating := p_operation in (
    'invoice.create',
    'payment.create',
    'cash.create'
  );

  if writing then
    if not vision_private.has_permission(u,'finance.manage') then
      raise sqlstate 'PT403'
        using message='Finance management permission required.';
    end if;

    perform pg_advisory_xact_lock(21092027,b);
  end if;

  lim := vision_private.fin_int(p_input,'limit',25);
  off := vision_private.fin_int(p_input,'offset',0);

  if lim not between 1 and 100
    or off not between 0 and 1000000 then
    raise sqlstate 'PT400'
      using message='Invalid pagination.';
  end if;

  -- CUSTOMER / BRANCH OPTIONS

  if p_operation='options' then
    perform vision_private.fields(
      p_input,
      array['q','limit','offset']
    );

    q := vision_private.txt(p_input,'q',200);

    with matching as (
      select c.customer_id,c.customer_name,c.email
      from public.customer c
      where c.business_id=b
        and c.is_active
        and (
          q is null
          or strpos(
            lower(concat_ws(' ',c.customer_name,c.email)),
            lower(q)
          )>0
        )
    ),
    page as (
      select *
      from matching
      order by lower(customer_name),customer_id
      limit lim
      offset off
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by lower(customer_name),customer_id
          )
          from page
        ),
        '[]'::jsonb
      )
    into total,rows0;

    return jsonb_build_object(
      'currency','ZAR',
      'today',today,
      'customers',rows0,

      'pagination',jsonb_build_object(
        'limit',lim,
        'offset',off,
        'total',total
      ),

      'branches',coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'branch_id',x.branch_id,
              'branch_name',x.branch_name
            )
            order by x.branch_name,x.branch_id
          )
          from public.branch x
          where x.business_id=b
            and x.is_active
        ),
        '[]'::jsonb
      )
    );
  end if;

  -- TRANSACTION / INVOICE LIST

  if p_operation='list' then
    perform vision_private.fields(
      p_input,
      array[
        'q',
        'kind',
        'status',
        'payment_status',
        'overdue',
        'customer_id',
        'branch_id',
        'invoice_id',
        'from_date',
        'to_date',
        'limit',
        'offset'
      ]
    );

    q := vision_private.txt(p_input,'q',200);
    v_kind := vision_private.txt(p_input,'kind',20);
    state := vision_private.txt(p_input,'status',20);
    ps := vision_private.txt(p_input,'payment_status',20);

    ov := coalesce(
      vision_private.txt(p_input,'overdue',5),
      'all'
    );

    if v_kind is not null
         and v_kind not in ('invoice','payment','income','expense')
      or state is not null
         and state not in ('draft','issued','posted','void')
      or ps is not null
         and ps not in ('unpaid','part_paid','paid')
      or ov not in ('true','false','all') then
      raise sqlstate 'PT400'
        using message='Invalid finance filter.';
    end if;

    cid := vision_private.fin_int(p_input,'customer_id');
    bid := vision_private.fin_int(p_input,'branch_id');
    iid := vision_private.fin_int(p_input,'invoice_id');

    if cid=0 or bid=0 or iid=0 then
      raise sqlstate 'PT400'
        using message='IDs must be positive.';
    end if;

    if iid is not null and not exists(
      select 1
      from vision_private.fin_rows x
      where x.transaction_id=iid
        and x.business_id=b
        and x.kind='invoice'
    ) then
      raise sqlstate 'PT404'
        using message='Invoice not found.';
    end if;

    d1 := vision_private.day(p_input,'from_date');
    d2 := vision_private.day(p_input,'to_date');

    if d1>d2 then
      raise sqlstate 'PT400'
        using message='Invalid date range.';
    end if;

    with matching as (
      select x.*
      from vision_private.fin_rows x
      where x.business_id=b
        and (v_kind is null or x.kind=v_kind)
        and (state is null or x.status=state)
        and (ps is null or x.payment_status=ps)
        and (ov='all' or x.overdue=(ov='true'))
        and (cid is null or x.customer_id=cid)
        and (bid is null or x.branch_id=bid)
        and (iid is null or x.invoice_id=iid)
        and (d1 is null or x.occurred_on>=d1)
        and (d2 is null or x.occurred_on<=d2)
        and (
          q is null
          or strpos(
            lower(
              concat_ws(
                ' ',
                x.reference_number,
                x.customer_name,
                x.description
              )
            ),
            lower(q)
          )>0
        )
    ),
    page as (
      select *
      from matching
      order by transaction_date desc,transaction_id desc
      limit lim
      offset off
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by transaction_date desc,transaction_id desc
          )
          from page
        ),
        '[]'::jsonb
      )
    into total,rows0;

    return jsonb_build_object(
      'transactions',rows0,
      'pagination',jsonb_build_object(
        'limit',lim,
        'offset',off,
        'total',total
      )
    );
  end if;

  -- DETAIL

  if p_operation='detail' then
    perform vision_private.fields(p_input,array['id']);

    i := vision_private.fin_int(p_input,'id');

    if coalesce(i,0)<1 then
      raise sqlstate 'PT400'
        using message='id is required.';
    end if;

    result := vision_private.fin_detail(b,i);

    if result is null then
      raise sqlstate 'PT404'
        using message='Finance record not found.';
    end if;

    return result;
  end if;

  -- DUPLICATE CREATE PROTECTION

  if creating then
    begin
      req := vision_private.txt(
        p_input,'request_id',36,true
      )::uuid;
    exception
      when invalid_text_representation then
        raise sqlstate 'PT400'
          using message='request_id must be a UUID.';
    end;

    payload := jsonb_build_object(
      'operation',p_operation,
      'input',p_input
    );

    select *
    into prior
    from public.financial_transaction t
    where t.business_id=b
      and t.request_id=req;

    if found then
      if prior.request_payload is distinct from payload then
        raise sqlstate 'PT409'
          using message=
            'This request_id was already used with different data.';
      end if;

      return
        vision_private.fin_detail(b,prior.transaction_id)
        || jsonb_build_object('replayed',true);
    end if;
  end if;

  -- LOCK EXISTING RECORD FOR MUTATION

  if p_operation in (
    'invoice.update',
    'invoice.issue',
    'void'
  ) then
    i := vision_private.fin_int(p_input,'id');

    rev := vision_private.fin_int(
      p_input,'expected_revision'
    );

    if coalesce(i,0)<1 or coalesce(rev,0)<1 then
      raise sqlstate 'PT400'
        using message='id and expected_revision are required.';
    end if;

    select *
    into row0
    from public.financial_transaction t
    where t.transaction_id=i
      and t.business_id=b
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message='Finance record not found.';
    end if;

    if row0.revision<>rev then
      raise sqlstate 'PT409'
        using message='Record changed. Refresh before saving.';
    end if;

    select t.type_name
    into v_kind
    from public.transaction_type t
    where t.transaction_type_id=row0.transaction_type_id;

    if row0.status='void' then
      raise sqlstate 'PT409'
        using message='This record is already void.';
    end if;

    if p_operation<>'void' and v_kind<>'invoice' then
      raise sqlstate 'PT404'
        using message='Invoice not found.';
    end if;
  end if;

  -- CREATE OR REPLACE A DRAFT INVOICE

  if p_operation in ('invoice.create','invoice.update') then
    perform vision_private.fields(
      p_input,
      case
        when creating then array[
          'request_id',
          'customer_id',
          'branch_id',
          'issue_date',
          'due_date',
          'description',
          'lines'
        ]
        else array[
          'id',
          'expected_revision',
          'customer_id',
          'branch_id',
          'issue_date',
          'due_date',
          'description',
          'lines'
        ]
      end
    );

    if not creating and row0.status<>'draft' then
      raise sqlstate 'PT409'
        using message='Only draft invoices can be edited.';
    end if;

    cid := vision_private.fin_int(p_input,'customer_id');
    bid := vision_private.fin_int(p_input,'branch_id');

    if coalesce(cid,0)<1 or coalesce(bid,0)<1 then
      raise sqlstate 'PT400'
        using message='customer_id and branch_id are required.';
    end if;

    if not exists(
      select 1 from public.customer c
      where c.customer_id=cid and c.business_id=b
    ) then
      raise sqlstate 'PT404'
        using message='Customer not found.';
    end if;

    if not exists(
      select 1 from public.branch x
      where x.branch_id=bid and x.business_id=b
    ) then
      raise sqlstate 'PT404'
        using message='Branch not found.';
    end if;

    if not exists(
      select 1 from public.customer c
      where c.customer_id=cid
        and c.business_id=b
        and c.is_active
    )
    or not exists(
      select 1 from public.branch x
      where x.branch_id=bid
        and x.business_id=b
        and x.is_active
    ) then
      raise sqlstate 'PT409'
        using message='Choose an active customer and branch.';
    end if;

    issued := vision_private.day(
      p_input,'issue_date',true
    );

    due := vision_private.day(
      p_input,'due_date',true
    );

    if issued<date '2000-01-01' or due<issued then
      raise sqlstate 'PT400'
        using message='Invalid invoice dates.';
    end if;

    descr := vision_private.txt(
      p_input,'description',2000
    );

    amt := vision_private.fin_lines_total(
      p_input->'lines'
    );

    if creating then
      select t.transaction_type_id
      into typ
      from public.transaction_type t
      where t.type_name='invoice';

      insert into public.financial_transaction(
        business_id,
        customer_id,
        branch_id,
        transaction_type_id,
        recorded_by,
        amount,
        status,
        issue_date,
        due_date,
        description,
        request_id,
        request_payload
      )
      values(
        b,cid,bid,typ,u,amt,
        'draft',issued,due,descr,req,payload
      )
      returning transaction_id into i;
    else
      update public.financial_transaction t
      set
        customer_id=cid,
        branch_id=bid,
        amount=amt,
        issue_date=issued,
        due_date=due,
        description=descr
      where t.transaction_id=i;

      delete from public.invoice_line l
      where l.transaction_id=i
        and l.business_id=b;
    end if;

    pos := 0;

    for item in
      select value from jsonb_array_elements(p_input->'lines')
    loop
      pos := pos+1;

      insert into public.invoice_line(
        business_id,
        transaction_id,
        position,
        description,
        quantity,
        unit_price
      )
      values(
        b,
        i,
        pos,

        vision_private.txt(
          item,'description',300,true
        ),

        vision_private.fin_decimal(
          item,'quantity',3,1000000
        ),

        vision_private.fin_decimal(
          item,'unit_price',2,999999999999.99
        )
      );
    end loop;

    reason := case
      when creating then 'Created draft invoice.'
      else 'Replaced draft invoice details and lines.'
    end;

  -- ISSUE INVOICE

  elsif p_operation='invoice.issue' then
    perform vision_private.fields(
      p_input,
      array['id','expected_revision']
    );

    if row0.status<>'draft' then
      raise sqlstate 'PT409'
        using message='Only a draft can be issued.';
    end if;

    if row0.issue_date>today then
      raise sqlstate 'PT400'
        using message='The issue date cannot be in the future.';
    end if;

    if not exists(
      select 1 from public.customer c
      where c.customer_id=row0.customer_id
        and c.business_id=b
        and c.is_active
    )
    or not exists(
      select 1 from public.branch x
      where x.branch_id=row0.branch_id
        and x.business_id=b
        and x.is_active
    ) then
      raise sqlstate 'PT409'
        using message=
          'The customer and branch must be active to issue an invoice.';
    end if;

    update public.financial_transaction t
    set
      status='issued',
      issued_at=clock_timestamp(),

      transaction_date=(
        row0.issue_date::timestamp
          at time zone 'Africa/Johannesburg'
      ),

      customer_snapshot=(
        select jsonb_build_object(
          'customer_name',c.customer_name,
          'contact_person',c.contact_person,
          'email',c.email,
          'phone',c.phone
        )
        from public.customer c
        where c.customer_id=row0.customer_id
          and c.business_id=b
      ),

      business_snapshot=(
        select jsonb_build_object(
          'business_name',z.business_name,
          'branch_name',x.branch_name
        )
        from public.business z
        join public.branch x
          on x.business_id=z.business_id
        where z.business_id=b
          and x.branch_id=row0.branch_id
      )

    where t.transaction_id=i;

    reason :=
      'Issued invoice and captured customer/business display details.';

  -- PAYMENT / OTHER INCOME / EXPENSE

  elsif p_operation in ('payment.create','cash.create') then
    perform vision_private.fields(
      p_input,
      case
        when p_operation='payment.create' then array[
          'request_id',
          'invoice_id',
          'amount',
          'occurred_on',
          'description'
        ]
        else array[
          'request_id',
          'kind',
          'branch_id',
          'customer_id',
          'amount',
          'occurred_on',
          'description'
        ]
      end
    );

    amt := vision_private.fin_decimal(
      p_input,'amount',2,999999999999.99
    );

    if amt<=0 then
      raise sqlstate 'PT400'
        using message='Amount must be greater than zero.';
    end if;

    occurred := vision_private.day(
      p_input,'occurred_on',true
    );

    if occurred<date '2000-01-01' or occurred>today then
      raise sqlstate 'PT400'
        using message=
          'Payment/cash dates must be between 2000-01-01 and today.';
    end if;

    descr := vision_private.txt(
      p_input,'description',2000
    );

    if p_operation='payment.create' then
      iid := vision_private.fin_int(
        p_input,'invoice_id'
      );

      if coalesce(iid,0)<1 then
        raise sqlstate 'PT400'
          using message='invoice_id is required.';
      end if;

      select t.*
      into row0
      from public.financial_transaction t
      join public.transaction_type k
        using(transaction_type_id)
      where t.transaction_id=iid
        and t.business_id=b
        and k.type_name='invoice'
      for update of t;

      if not found then
        raise sqlstate 'PT404'
          using message='Invoice not found.';
      end if;

      if row0.status<>'issued' then
        raise sqlstate 'PT409'
          using message='Only issued invoices accept payments.';
      end if;

      if occurred<row0.issue_date then
        raise sqlstate 'PT400'
          using message='Payment date cannot precede the invoice date.';
      end if;

      select coalesce(sum(t.amount),0)
      into paid
      from public.financial_transaction t
      where t.business_id=b
        and t.invoice_id=iid
        and t.status='posted';

      if amt>row0.amount-paid then
        raise sqlstate 'PT409'
          using message=
            'Payment exceeds the remaining invoice balance.';
      end if;

      cid := row0.customer_id;
      bid := row0.branch_id;
      v_kind := 'payment';
    else
      v_kind := vision_private.txt(
        p_input,'kind',20,true
      );

      if v_kind not in ('income','expense') then
        raise sqlstate 'PT400'
          using message='Cash kind must be income or expense.';
      end if;

      bid := vision_private.fin_int(p_input,'branch_id');
      cid := vision_private.fin_int(p_input,'customer_id');

      if coalesce(bid,0)<1 or cid=0 then
        raise sqlstate 'PT400'
          using message='Invalid branch/customer ID.';
      end if;

      if not exists(
        select 1 from public.branch x
        where x.branch_id=bid and x.business_id=b
      ) then
        raise sqlstate 'PT404'
          using message='Branch not found.';
      end if;

      if not exists(
        select 1 from public.branch x
        where x.branch_id=bid
          and x.business_id=b
          and x.is_active
      ) then
        raise sqlstate 'PT409'
          using message='Choose an active branch.';
      end if;

      if cid is not null then
        if not exists(
          select 1 from public.customer c
          where c.customer_id=cid and c.business_id=b
        ) then
          raise sqlstate 'PT404'
            using message='Customer not found.';
        end if;

        if not exists(
          select 1 from public.customer c
          where c.customer_id=cid
            and c.business_id=b
            and c.is_active
        ) then
          raise sqlstate 'PT409'
            using message='Choose an active customer.';
        end if;
      end if;
    end if;

    select t.transaction_type_id
    into typ
    from public.transaction_type t
    where t.type_name=v_kind;

    insert into public.financial_transaction(
      business_id,
      customer_id,
      branch_id,
      transaction_type_id,
      recorded_by,
      amount,
      status,
      transaction_date,
      invoice_id,
      description,
      request_id,
      request_payload
    )
    values(
      b,
      cid,
      bid,
      typ,
      u,
      amt,
      'posted',
      occurred::timestamp at time zone 'Africa/Johannesburg',
      iid,
      descr,
      req,
      payload
    )
    returning transaction_id into i;

    reason := 'Recorded '||v_kind||'.';

  -- VOID A RECORD

  elsif p_operation='void' then
    perform vision_private.fields(
      p_input,
      array['id','expected_revision','reason']
    );

    descr := vision_private.txt(
      p_input,'reason',500,true
    );

    if v_kind='invoice' and exists(
      select 1
      from public.financial_transaction t
      where t.invoice_id=i
        and t.business_id=b
        and t.status='posted'
    ) then
      raise sqlstate 'PT409'
        using message=
          'Void recorded payments before voiding this invoice.';
    end if;

    update public.financial_transaction t
    set
      status='void',
      voided_at=clock_timestamp(),
      void_reason=descr
    where t.transaction_id=i;

    reason := 'Voided '||v_kind||'. Reason: '||descr;
  end if;

  -- AUDIT AND RETURN SUCCESSFUL WRITES

  if writing then
    insert into public.audit_log(
      business_id,
      user_id,
      action,
      entity_name,
      entity_id,
      description,
      action_date
    )
    values(
      b,
      u,
      case when creating then 'CREATE' else 'UPDATE' end,
      'financial_transaction',
      i::text,
      reason,
      clock_timestamp()
    );

    return
      vision_private.fin_detail(b,i)
      || jsonb_build_object('replayed',false);
  end if;

  -- CASH SUMMARY + CURRENT RECEIVABLES

  if p_operation='overview' then
    perform vision_private.fields(
      p_input,
      array['from_date','to_date']
    );

    d1 := coalesce(
      vision_private.day(p_input,'from_date'),
      date_trunc('month',today)::date
    );

    d2 := coalesce(
      vision_private.day(p_input,'to_date'),
      today
    );

    if d1>d2
      or d2>today
      or d2-d1>366
      or d1<date '2000-01-01' then
      raise sqlstate 'PT400'
        using message=
          'Choose a historical date range of at most 367 days.';
    end if;

    select jsonb_build_object(
      'cash_in',
        coalesce(
          sum(t.amount) filter(where k.category='cash_in'),
          0
        )::numeric(18,2)::text,

      'cash_out',
        coalesce(
          sum(t.amount) filter(where k.category='cash_out'),
          0
        )::numeric(18,2)::text,

      'net_cash_movement',
        coalesce(
          sum(
            case
              when k.category='cash_in' then t.amount
              else -t.amount
            end
          ),
          0
        )::numeric(18,2)::text
    )
    into result
    from public.financial_transaction t
    join public.transaction_type k
      using(transaction_type_id)
    where t.business_id=b
      and t.status='posted'
      and k.category in ('cash_in','cash_out')
      and (
        t.transaction_date at time zone 'Africa/Johannesburg'
      )::date between d1 and d2;

    select jsonb_build_object(
      'outstanding',
        coalesce(
          sum(x.outstanding_amount::numeric),
          0
        )::numeric(18,2)::text,

      'overdue',
        coalesce(
          sum(x.outstanding_amount::numeric)
            filter(where x.overdue),
          0
        )::numeric(18,2)::text,

      'open_invoice_count',
        count(*) filter(
          where x.outstanding_amount::numeric>0
        )
    )
    into rows0
    from vision_private.fin_rows x
    where x.business_id=b
      and x.kind='invoice'
      and x.status='issued';

    return jsonb_build_object(
      'business_id',b,
      'currency','ZAR',
      'from_date',d1,
      'to_date',d2,
      'cash',result,
      'receivables_now',rows0,
      'as_of',statement_timestamp()
    );
  end if;

  -- FINANCE AUDIT

  if p_operation='audit' then
    if not vision_private.has_permission(u,'audit.read') then
      raise sqlstate 'PT403'
        using message='Audit permission required.';
    end if;

    perform vision_private.fields(
      p_input,
      array['id','limit','offset']
    );

    i := vision_private.fin_int(p_input,'id');

    if i=0 then
      raise sqlstate 'PT400'
        using message='id must be positive.';
    end if;

    with matching as (
      select
        a.*,
        nullif(
          concat_ws(' ',su.first_name,su.last_name),
          ''
        ) as actor_name

      from public.audit_log a

      left join public.system_user su
        on su.user_id=a.user_id
       and su.business_id=a.business_id

      where a.business_id=b
        and a.entity_name='financial_transaction'
        and (i is null or a.entity_id=i::text)
    ),
    page as (
      select *
      from matching
      order by action_date desc,audit_log_id desc
      limit lim
      offset off
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
              || jsonb_build_object(
                'audit_log_id',audit_log_id::text
              )
            order by action_date desc,audit_log_id desc
          )
          from page
        ),
        '[]'::jsonb
      )
    into total,rows0;

    return jsonb_build_object(
      'events',rows0,
      'pagination',jsonb_build_object(
        'limit',lim,
        'offset',off,
        'total',total
      )
    );
  end if;

  raise sqlstate 'PT400'
    using message='Unsupported operation.';
end
$$;

revoke all on function public.finance_workspace(text,jsonb)
from public,anon;

grant execute on function public.finance_workspace(text,jsonb)
to authenticated;

notify pgrst,'reload schema';

commit;