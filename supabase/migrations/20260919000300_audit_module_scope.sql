begin;

-- Preserve the existing implementation privately.
-- This migration is applied once.
alter function public.compliance_workspace(text,jsonb)
  set schema vision_private;

revoke all on function vision_private.compliance_workspace(text,jsonb)
from public, anon, authenticated;

create function public.compliance_workspace(
  p_operation text,
  p_input jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  context_value jsonb;
  business_value integer;
  limit_value integer;
  offset_value integer;
  entity_value text;
  action_value text;
  id_value integer;
  total_value bigint;
  rows_value jsonb;
begin
  if p_operation is distinct from 'audit.search' then
    return vision_private.compliance_workspace(p_operation, p_input);
  end if;

  context_value := vision_private.context('audit.read');
  business_value := (context_value->>'business_id')::integer;

  perform vision_private.fields(p_input, array[
    'limit', 'offset', 'entity_name', 'entity_id', 'action'
  ]);

  limit_value := vision_private.pm_int(p_input, 'limit', 1, 100, 25);
  offset_value := vision_private.pm_int(p_input, 'offset', 0, 1000000, 0);

  entity_value := vision_private.pm_choice(
    p_input,
    'entity_name',
    array[
      'compliance_framework',
      'compliance_requirement',
      'compliance_check',
      'corrective_action',
      'document',
      'automation_rule'
    ]
  );

  action_value := vision_private.pm_choice(
    p_input, 'action', array['CREATE', 'UPDATE', 'DELETE']
  );

  id_value := case when p_input ? 'entity_id'
    then vision_private.pm_int(p_input, 'entity_id', 1, 2147483647)
    else null end;

  if id_value is not null and entity_value is null then
    raise sqlstate 'PT400'
      using message = 'entity_id requires entity_name.';
  end if;

  with matching as (
    select
      a.*,
      nullif(concat_ws(' ', actor.first_name, actor.last_name), '') as actor_name
    from public.audit_log a
    left join public.system_user actor
      on actor.user_id = a.user_id
     and actor.business_id = a.business_id
    where a.business_id = business_value
      and a.entity_name in (
        'compliance_framework',
        'compliance_requirement',
        'compliance_check',
        'corrective_action',
        'document',
        'automation_rule'
      )
      and (entity_value is null or a.entity_name = entity_value)
      and (id_value is null or a.entity_id = id_value::text)
      and (action_value is null or a.action = action_value)
  ),
  page as (
    select * from matching
    order by action_date desc, audit_log_id desc
    limit limit_value offset offset_value
  )
  select
    (select count(*) from matching),
    coalesce(
      (
        select jsonb_agg(
          to_jsonb(page) ||
            jsonb_build_object('audit_log_id', audit_log_id::text)
          order by action_date desc, audit_log_id desc
        )
        from page
      ),
      '[]'::jsonb
    )
  into total_value, rows_value;

  return jsonb_build_object(
    'events', rows_value,
    'pagination', jsonb_build_object(
      'limit', limit_value,
      'offset', offset_value,
      'total', total_value
    )
  );
end;
$$;

revoke all on function public.compliance_workspace(text,jsonb)
from public, anon;

grant execute on function public.compliance_workspace(text,jsonb)
to authenticated;

notify pgrst, 'reload schema';

commit;