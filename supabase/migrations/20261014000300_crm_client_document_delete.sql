begin;

create or replace function public.crm_client_document_delete(
  p_operation text,
  p_customer_id integer,
  p_document_id integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id integer;
  v_user_id integer;
  v_document public.client_document%rowtype;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_operation not in ('info', 'delete') then
    raise sqlstate 'PT400'
      using message = 'Unknown document deletion operation.';
  end if;

  if p_customer_id is null
    or p_customer_id < 1
    or p_document_id is null
    or p_document_id < 1 then
    raise sqlstate 'PT400'
      using message = 'Invalid document details.';
  end if;

  select
    su.business_id,
    su.user_id
  into
    v_business_id,
    v_user_id
  from public.system_user su
  join public.business b
    on b.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and b.is_active;

  if v_user_id is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  if not vision_private.has_permission(
    v_user_id,
    'crm.manage'
  ) then
    raise sqlstate 'PT403'
      using message = 'CRM management permission required.';
  end if;

  select *
  into v_document
  from public.client_document d
  where d.client_document_id = p_document_id
    and d.customer_id = p_customer_id
    and d.business_id = v_business_id
    and d.upload_state = 'complete'
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Document not found.';
  end if;

  if p_operation = 'delete' then
    delete from public.client_document
    where client_document_id = v_document.client_document_id;
  end if;

  return jsonb_build_object(
    'document',
    jsonb_build_object(
      'client_document_id',
        v_document.client_document_id,
      'business_id',
        v_document.business_id,
      'customer_id',
        v_document.customer_id,
      'file_name',
        v_document.file_name,
      'file_type',
        v_document.file_type,
      'byte_size',
        v_document.byte_size,
      'storage_path',
        v_document.storage_path
    )
  );
end;
$$;

revoke all on function public.crm_client_document_delete(
  text,
  integer,
  integer
) from public, anon;

grant execute on function public.crm_client_document_delete(
  text,
  integer,
  integer
) to authenticated;

notify pgrst, 'reload schema';

commit;