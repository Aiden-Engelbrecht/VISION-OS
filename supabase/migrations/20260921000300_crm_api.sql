begin;

create function public.crm_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business integer;
  v_user integer;
  v_write boolean;

  v_id integer;
  v_customer_id integer;
  v_revision integer;

  v_limit integer;
  v_offset integer;
  v_total bigint;

  v_rows jsonb;
  v_result jsonb;
  v_merged jsonb;

  v_customer public.customer%rowtype;
  v_interaction public.customer_interaction%rowtype;

  v_q text;
  v_active text;
  v_follow_up text;
  v_contract text;
  v_type text;
  v_state text;
  v_sort text;
  v_entity text;
  v_action text;

  v_name text;
  v_contact text;
  v_email text;
  v_phone text;
  v_notes text;
  v_reason text;

  v_enabled boolean;
  v_date timestamptz;
  v_from date;
  v_to date;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  if p_operation is null or p_operation not in (
    'customer.list',
    'customer.get',
    'customer.create',
    'customer.update',
    'interaction.list',
    'interaction.get',
    'interaction.create',
    'interaction.update',
    'interaction.void',
    'overview',
    'audit.list'
  ) then
    raise sqlstate 'PT400'
      using message = 'Unknown operation.';
  end if;

  select su.business_id, su.user_id
  into v_business, v_user
  from public.system_user su
  join public.business b
    on b.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and b.is_active
  for share of su, b;

  if v_user is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  if not vision_private.has_permission(v_user, 'crm.read') then
    raise sqlstate 'PT403'
      using message = 'CRM read permission required.';
  end if;

  v_write := p_operation in (
    'customer.create',
    'customer.update',
    'interaction.create',
    'interaction.update',
    'interaction.void'
  );

  if v_write then
    if not vision_private.has_permission(v_user, 'crm.manage') then
      raise sqlstate 'PT403'
        using message = 'CRM management permission required.';
    end if;

    perform pg_advisory_xact_lock(21092026, v_business);
  end if;

  if p_operation = 'audit.list'
     and not vision_private.has_permission(v_user, 'audit.read') then
    raise sqlstate 'PT403'
      using message = 'Audit read permission required.';
  end if;

  v_limit := vision_private.pm_int(
    p_input, 'limit', 1, 100, 25
  );

  v_offset := vision_private.pm_int(
    p_input, 'offset', 0, 1000000, 0
  );

  -- CUSTOMER LIST

  if p_operation = 'customer.list' then
    perform vision_private.fields(
      p_input,
      array[
        'limit',
        'offset',
        'q',
        'active',
        'contract_status',
        'follow_up',
        'sort'
      ]
    );

    v_q := vision_private.txt(p_input, 'q', 200);

    v_active := vision_private.pm_choice(
      p_input, 'active', array['true','false','all'], 'true'
    );

    v_follow_up := vision_private.pm_choice(
      p_input, 'follow_up', array['true','false','all'], 'all'
    );

    v_contract := vision_private.pm_choice(
      p_input,
      'contract_status',
      array['none','pending','active','expired','terminated']
    );

    v_sort := vision_private.pm_choice(
      p_input,
      'sort',
      array['name','newest','last_contact'],
      'name'
    );

    with matching as (
      select x.*
      from vision_private.crm_customer_rows x
      where x.business_id = v_business

        and (
          v_active = 'all'
          or x.is_active = (v_active = 'true')
        )

        and (
          v_contract is null
          or x.contract_status = v_contract
        )

        and (
          v_follow_up = 'all'
          or x.needs_follow_up = (v_follow_up = 'true')
        )

        and (
          v_q is null
          or strpos(
            lower(
              concat_ws(
                ' ',
                x.customer_name,
                x.contact_person,
                x.email,
                x.phone
              )
            ),
            lower(v_q)
          ) > 0
        )
    ),
    page as (
      select *
      from matching
      order by
        case
          when v_sort = 'name' then lower(customer_name)
        end,

        case
          when v_sort = 'last_contact' then last_interaction_at
        end desc nulls last,

        customer_id desc

      limit v_limit
      offset v_offset
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by
              case
                when v_sort = 'name' then lower(customer_name)
              end,

              case
                when v_sort = 'last_contact'
                  then last_interaction_at
              end desc nulls last,

              customer_id desc
          )
          from page
        ),
        '[]'::jsonb
      )

    into v_total, v_rows;

    return jsonb_build_object(
      'customers', v_rows,
      'pagination', jsonb_build_object(
        'limit', v_limit,
        'offset', v_offset,
        'total', v_total
      )
    );
  end if;

  -- CUSTOMER DETAIL

  if p_operation = 'customer.get' then
    perform vision_private.fields(p_input, array['id']);

    v_id := vision_private.pm_int(
      p_input, 'id', 1, 2147483647
    );

    select to_jsonb(x)
    into v_result
    from vision_private.crm_customer_rows x
    where x.customer_id = v_id
      and x.business_id = v_business;

    if v_result is null then
      raise sqlstate 'PT404'
        using message = 'Customer not found.';
    end if;

    return jsonb_build_object('customer', v_result);
  end if;

  -- CUSTOMER CREATE / UPDATE / ARCHIVE

  if p_operation in ('customer.create','customer.update') then
    if p_operation = 'customer.create' then
      perform vision_private.fields(
        p_input,
        array[
          'customer_name',
          'contact_person',
          'email',
          'phone',
          'contract_status'
        ]
      );

      v_merged := jsonb_build_object(
        'contract_status', 'none',
        'is_active', true
      ) || p_input;
    else
      perform vision_private.fields(
        p_input,
        array[
          'id',
          'expected_revision',
          'customer_name',
          'contact_person',
          'email',
          'phone',
          'contract_status',
          'is_active'
        ]
      );

      v_id := vision_private.pm_int(
        p_input, 'id', 1, 2147483647
      );

      v_revision := vision_private.pm_int(
        p_input, 'expected_revision', 1, 2147483647
      );

      select *
      into v_customer
      from public.customer
      where customer_id = v_id
        and business_id = v_business
      for update;

      if not found then
        raise sqlstate 'PT404'
          using message = 'Customer not found.';
      end if;

      if v_customer.revision <> v_revision then
        raise sqlstate 'PT409'
          using message = 'Customer changed. Refresh before saving.';
      end if;

      v_merged := to_jsonb(v_customer) || p_input;
    end if;

    v_name := vision_private.txt(
      v_merged, 'customer_name', 200, true
    );

    v_contact := vision_private.txt(
      v_merged, 'contact_person', 200
    );

    v_email := lower(
      vision_private.txt(v_merged, 'email', 254)
    );

    v_phone := vision_private.txt(
      v_merged, 'phone', 40
    );

    v_contract := vision_private.pm_choice(
      v_merged,
      'contract_status',
      array['none','pending','active','expired','terminated']
    );

    v_enabled := vision_private.bool(
      v_merged, 'is_active', true
    );

    if v_email is not null
       and v_email !~
         '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      raise sqlstate 'PT400'
        using message = 'Enter a valid email address.';
    end if;

    if v_phone is not null
       and (
         v_phone !~ '^[0-9+(). /#-]+$'
         or v_phone !~ '[0-9]'
       ) then
      raise sqlstate 'PT400'
        using message =
          'Phone must contain digits and ordinary phone punctuation.';
    end if;

    if p_operation = 'customer.create' then
      insert into public.customer(
        business_id,
        customer_name,
        contact_person,
        email,
        phone,
        contract_status,
        is_active,
        created_by
      )
      values (
        v_business,
        v_name,
        v_contact,
        v_email,
        v_phone,
        v_contract,
        true,
        v_user
      )
      returning customer_id into v_id;
    else
      update public.customer
      set
        customer_name = v_name,
        contact_person = v_contact,
        email = v_email,
        phone = v_phone,
        contract_status = v_contract,
        is_active = v_enabled
      where customer_id = v_id;
    end if;

    select to_jsonb(x)
    into v_result
    from vision_private.crm_customer_rows x
    where x.customer_id = v_id
      and x.business_id = v_business;

    return jsonb_build_object('customer', v_result);
  end if;

  -- INTERACTION LIST

  if p_operation = 'interaction.list' then
    perform vision_private.fields(
      p_input,
      array[
        'customer_id',
        'limit',
        'offset',
        'q',
        'interaction_type',
        'state',
        'from_date',
        'to_date'
      ]
    );

    v_customer_id := vision_private.pm_int(
      p_input, 'customer_id', 1, 2147483647
    );

    if not exists(
      select 1
      from public.customer
      where customer_id = v_customer_id
        and business_id = v_business
    ) then
      raise sqlstate 'PT404'
        using message = 'Customer not found.';
    end if;

    v_q := vision_private.txt(p_input, 'q', 200);

    v_type := vision_private.pm_choice(
      p_input,
      'interaction_type',
      array['call','email','meeting','note','other']
    );

    v_state := vision_private.pm_choice(
      p_input,
      'state',
      array['valid','voided','all'],
      'valid'
    );

    v_from := vision_private.day(p_input, 'from_date');
    v_to := vision_private.day(p_input, 'to_date');

    if v_from is not null
       and v_to is not null
       and v_from > v_to then
      raise sqlstate 'PT400'
        using message = 'From date must not be after to date.';
    end if;

    with matching as (
      select x.*
      from vision_private.crm_interaction_rows x
      where x.business_id = v_business
        and x.customer_id = v_customer_id

        and (
          v_q is null
          or strpos(lower(x.notes), lower(v_q)) > 0
        )

        and (
          v_type is null
          or x.interaction_type = v_type
        )

        and (
          v_state = 'all'
          or (
            v_state = 'valid'
            and x.voided_at is null
          )
          or (
            v_state = 'voided'
            and x.voided_at is not null
          )
        )

        and (
          v_from is null
          or (
            x.interaction_date
              at time zone 'Africa/Johannesburg'
          )::date >= v_from
        )

        and (
          v_to is null
          or (
            x.interaction_date
              at time zone 'Africa/Johannesburg'
          )::date <= v_to
        )
    ),
    page as (
      select *
      from matching
      order by interaction_date desc, interaction_id desc
      limit v_limit
      offset v_offset
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page)
            order by interaction_date desc, interaction_id desc
          )
          from page
        ),
        '[]'::jsonb
      )

    into v_total, v_rows;

    return jsonb_build_object(
      'customer_id', v_customer_id,
      'interactions', v_rows,
      'pagination', jsonb_build_object(
        'limit', v_limit,
        'offset', v_offset,
        'total', v_total
      )
    );
  end if;

  -- INTERACTION DETAIL

  if p_operation = 'interaction.get' then
    perform vision_private.fields(p_input, array['id']);

    v_id := vision_private.pm_int(
      p_input, 'id', 1, 2147483647
    );

    select to_jsonb(x)
    into v_result
    from vision_private.crm_interaction_rows x
    where x.interaction_id = v_id
      and x.business_id = v_business;

    if v_result is null then
      raise sqlstate 'PT404'
        using message = 'Interaction not found.';
    end if;

    return jsonb_build_object('interaction', v_result);
  end if;

  -- INTERACTION CREATE / UPDATE / VOID

  if p_operation in (
    'interaction.create',
    'interaction.update',
    'interaction.void'
  ) then
    if p_operation = 'interaction.create' then
      perform vision_private.fields(
        p_input,
        array[
          'customer_id',
          'interaction_type',
          'notes',
          'interaction_date'
        ]
      );

      v_customer_id := vision_private.pm_int(
        p_input, 'customer_id', 1, 2147483647
      );
    else
      if p_operation = 'interaction.update' then
        perform vision_private.fields(
          p_input,
          array[
            'id',
            'expected_revision',
            'interaction_type',
            'notes',
            'interaction_date'
          ]
        );
      else
        perform vision_private.fields(
          p_input,
          array[
            'id',
            'expected_revision',
            'void_reason'
          ]
        );
      end if;

      v_id := vision_private.pm_int(
        p_input, 'id', 1, 2147483647
      );

      v_revision := vision_private.pm_int(
        p_input, 'expected_revision', 1, 2147483647
      );

      select *
      into v_interaction
      from public.customer_interaction
      where interaction_id = v_id
        and business_id = v_business
      for update;

      if not found then
        raise sqlstate 'PT404'
          using message = 'Interaction not found.';
      end if;

      if v_interaction.revision <> v_revision then
        raise sqlstate 'PT409'
          using message = 'Interaction changed. Refresh before saving.';
      end if;

      if v_interaction.voided_at is not null then
        raise sqlstate 'PT409'
          using message = 'A voided interaction cannot be changed.';
      end if;

      v_customer_id := v_interaction.customer_id;
    end if;

    select *
    into v_customer
    from public.customer
    where customer_id = v_customer_id
      and business_id = v_business
    for update;

    if not found then
      raise sqlstate 'PT404'
        using message = 'Customer not found.';
    end if;

    if p_operation = 'interaction.void' then
      v_reason := vision_private.txt(
        p_input, 'void_reason', 500, true
      );

      update public.customer_interaction
      set
        voided_at = clock_timestamp(),
        voided_by = v_user,
        void_reason = v_reason
      where interaction_id = v_id;
    else
      if not v_customer.is_active then
        raise sqlstate 'PT409'
          using message =
            'Reactivate the customer before recording or editing interactions.';
      end if;

      v_merged := case
        when p_operation = 'interaction.create' then p_input
        else to_jsonb(v_interaction) || p_input
      end;

      v_type := vision_private.pm_choice(
        v_merged,
        'interaction_type',
        array['call','email','meeting','note','other']
      );

      if v_type is null then
        raise sqlstate 'PT400'
          using message = 'interaction_type is required.';
      end if;

      v_notes := vision_private.txt(
        v_merged, 'notes', 10000, true
      );

      v_date := case
        when p_input ? 'interaction_date'
          then vision_private.pm_stamp(
            p_input, 'interaction_date'
          )
        when p_operation = 'interaction.create'
          then clock_timestamp()
        else v_interaction.interaction_date
      end;

      if p_operation = 'interaction.create' then
        insert into public.customer_interaction(
          business_id,
          customer_id,
          user_id,
          interaction_type,
          notes,
          interaction_date
        )
        values (
          v_business,
          v_customer_id,
          v_user,
          v_type,
          v_notes,
          v_date
        )
        returning interaction_id into v_id;
      else
        update public.customer_interaction
        set
          interaction_type = v_type,
          notes = v_notes,
          interaction_date = v_date
        where interaction_id = v_id;
      end if;
    end if;

    select to_jsonb(x)
    into v_result
    from vision_private.crm_interaction_rows x
    where x.interaction_id = v_id
      and x.business_id = v_business;

    return jsonb_build_object('interaction', v_result);
  end if;

  -- CRM OVERVIEW

  if p_operation = 'overview' then
    perform vision_private.fields(
      p_input, array[]::text[]
    );

    select jsonb_build_object(
      'total_customers',
        count(*),

      'active_customers',
        count(*) filter(where is_active),

      'inactive_customers',
        count(*) filter(where not is_active),

      'active_contracts',
        count(*) filter(
          where is_active and contract_status = 'active'
        ),

      'pending_contracts',
        count(*) filter(
          where is_active and contract_status = 'pending'
        ),

      'needs_follow_up',
        count(*) filter(where needs_follow_up)
    )
    into v_result
    from vision_private.crm_customer_rows
    where business_id = v_business;

    select count(*)
    into v_total
    from public.customer_interaction
    where business_id = v_business
      and voided_at is null
      and interaction_date >=
        statement_timestamp() - interval '30 days';

    return jsonb_build_object(
      'business_id', v_business,
      'as_of', statement_timestamp(),
      'customers', v_result,
      'valid_interactions_last_30_days', v_total,
      'follow_up_rule',
        'Active customer with no valid interaction, or last valid interaction more than 30 days ago.'
    );
  end if;

  -- CRM AUDIT

  if p_operation = 'audit.list' then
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

    v_entity := vision_private.pm_choice(
      p_input,
      'entity_name',
      array['customer','customer_interaction']
    );

    v_action := vision_private.pm_choice(
      p_input,
      'action',
      array['CREATE','UPDATE','DELETE']
    );

    v_id := case
      when p_input ? 'entity_id'
        then vision_private.pm_int(
          p_input, 'entity_id', 1, 2147483647
        )
      else null
    end;

    if v_id is not null and v_entity is null then
      raise sqlstate 'PT400'
        using message = 'entity_id requires entity_name.';
    end if;

    with matching as (
      select
        a.*,
        nullif(
          concat_ws(' ', su.first_name, su.last_name),
          ''
        ) as actor_name

      from public.audit_log a

      left join public.system_user su
        on su.user_id = a.user_id
       and su.business_id = a.business_id

      where a.business_id = v_business

        and a.entity_name in (
          'customer',
          'customer_interaction'
        )

        and (
          v_entity is null
          or a.entity_name = v_entity
        )

        and (
          v_id is null
          or a.entity_id = v_id::text
        )

        and (
          v_action is null
          or a.action = v_action
        )
    ),
    page as (
      select *
      from matching
      order by action_date desc, audit_log_id desc
      limit v_limit
      offset v_offset
    )
    select
      (select count(*) from matching),

      coalesce(
        (
          select jsonb_agg(
            to_jsonb(page) ||
              jsonb_build_object(
                'audit_log_id', audit_log_id::text
              )
            order by action_date desc, audit_log_id desc
          )
          from page
        ),
        '[]'::jsonb
      )

    into v_total, v_rows;

    return jsonb_build_object(
      'events', v_rows,
      'pagination', jsonb_build_object(
        'limit', v_limit,
        'offset', v_offset,
        'total', v_total
      )
    );
  end if;

  raise sqlstate 'PT400'
    using message = 'Unsupported operation.';
end;
$$;

revoke all on function public.crm_workspace(text,jsonb)
  from public, anon;

grant execute on function public.crm_workspace(text,jsonb)
  to authenticated;

notify pgrst, 'reload schema';

commit;