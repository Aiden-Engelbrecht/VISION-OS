begin;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'vision-client-documents',
  'vision-client-documents',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.client_document (
  client_document_id integer generated always as identity primary key,
  business_id integer not null
    references public.business(business_id) on delete cascade,
  customer_id integer not null
    references public.customer(customer_id) on delete cascade,
  file_name text not null
    check (
      char_length(file_name) between 1 and 255
      and file_name !~ '[\\/\x00-\x1f]'
    ),
  file_type text not null
    check (
      file_type in (
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    ),
  byte_size integer not null
    check (byte_size between 1 and 10485760),
  storage_path text not null unique,
  upload_state text not null default 'reserved'
    check (upload_state in ('reserved', 'complete', 'cancelled')),
  uploaded_by integer not null
    references public.system_user(user_id),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz null
);

create index if not exists client_document_customer_created_idx
  on public.client_document (
    business_id,
    customer_id,
    created_at desc
  );

alter table public.client_document enable row level security;

revoke all on table public.client_document from public, anon, authenticated;

drop policy if exists client_document_storage_read
  on storage.objects;

create policy client_document_storage_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'vision-client-documents'
  and exists (
    select 1
    from public.client_document d
    join public.system_user su
      on su.user_id = d.uploaded_by
     and su.business_id = d.business_id
    where d.storage_path = name
      and d.upload_state = 'complete'
      and su.auth_user_id = auth.uid()
      and su.is_active
      and vision_private.has_permission(su.user_id, 'crm.read')
  )
);

drop policy if exists client_document_storage_upload
  on storage.objects;

create policy client_document_storage_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vision-client-documents'
  and exists (
    select 1
    from public.client_document d
    join public.system_user su
      on su.user_id = d.uploaded_by
     and su.business_id = d.business_id
    where d.storage_path = name
      and d.upload_state = 'reserved'
      and su.auth_user_id = auth.uid()
      and su.is_active
      and vision_private.has_permission(su.user_id, 'crm.manage')
  )
);

drop policy if exists client_document_storage_delete
  on storage.objects;

create policy client_document_storage_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'vision-client-documents'
  and exists (
    select 1
    from public.client_document d
    join public.system_user su
      on su.user_id = d.uploaded_by
     and su.business_id = d.business_id
    where d.storage_path = name
      and su.auth_user_id = auth.uid()
      and su.is_active
      and vision_private.has_permission(su.user_id, 'crm.manage')
  )
);

create or replace function public.crm_document_workspace(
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
  v_customer_id integer;
  v_document_id integer;
  v_name text;
  v_type text;
  v_bytes integer;
  v_document public.client_document%rowtype;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise sqlstate 'PT401'
      using message = 'Please sign in.';
  end if;

  if p_input is null or jsonb_typeof(p_input) <> 'object' then
    raise sqlstate 'PT400'
      using message = 'Send a JSON object.';
  end if;

  if p_operation not in (
    'document.list',
    'document.prepare',
    'document.upload_info',
    'document.complete',
    'document.cancel',
    'document.download_info'
  ) then
    raise sqlstate 'PT400'
      using message = 'Unknown document operation.';
  end if;

  select su.business_id, su.user_id
  into v_business, v_user
  from public.system_user su
  join public.business b
    on b.business_id = su.business_id
  where su.auth_user_id = auth.uid()
    and su.is_active
    and b.is_active;

  if v_user is null then
    raise sqlstate 'PT403'
      using message = 'An active business account is required.';
  end if;

  if not vision_private.has_permission(v_user, 'crm.read') then
    raise sqlstate 'PT403'
      using message = 'CRM read permission required.';
  end if;

  if p_operation in (
    'document.prepare',
    'document.complete',
    'document.cancel'
  ) and not vision_private.has_permission(v_user, 'crm.manage') then
    raise sqlstate 'PT403'
      using message = 'CRM management permission required.';
  end if;

  if p_operation = 'document.list' then
    perform vision_private.fields(
      p_input,
      array['customer_id']
    );

    v_customer_id := vision_private.pm_int(
      p_input,
      'customer_id',
      1,
      2147483647
    );

    if not exists (
      select 1
      from public.customer c
      where c.customer_id = v_customer_id
        and c.business_id = v_business
    ) then
      raise sqlstate 'PT404'
        using message = 'Client not found.';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'client_document_id', d.client_document_id,
          'business_id', d.business_id,
          'customer_id', d.customer_id,
          'file_name', d.file_name,
          'file_type', d.file_type,
          'byte_size', d.byte_size,
          'uploaded_by', d.uploaded_by,
          'created_at', d.created_at,
          'completed_at', d.completed_at,
          'uploaded_by_name',
            nullif(
              concat_ws(' ', su.first_name, su.last_name),
              ''
            )
        )
        order by d.completed_at desc, d.client_document_id desc
      ),
      '[]'::jsonb
    )
    into v_rows
    from public.client_document d
    left join public.system_user su
      on su.user_id = d.uploaded_by
     and su.business_id = d.business_id
    where d.business_id = v_business
      and d.customer_id = v_customer_id
      and d.upload_state = 'complete';

    return jsonb_build_object(
      'customer_id', v_customer_id,
      'documents', v_rows
    );
  end if;

  if p_operation = 'document.prepare' then
    perform vision_private.fields(
      p_input,
      array[
        'customer_id',
        'file_name',
        'file_type',
        'byte_size'
      ]
    );

    v_customer_id := vision_private.pm_int(
      p_input,
      'customer_id',
      1,
      2147483647
    );

    v_name := vision_private.txt(
      p_input,
      'file_name',
      255,
      true
    );

    v_type := vision_private.pm_choice(
      p_input,
      'file_type',
      array[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ]
    );

    v_bytes := vision_private.pm_int(
      p_input,
      'byte_size',
      1,
      10485760
    );

    if v_name ~ '[\\/\x00-\x1f]' then
      raise sqlstate 'PT400'
        using message = 'File name contains invalid characters.';
    end if;

    if not exists (
      select 1
      from public.customer c
      where c.customer_id = v_customer_id
        and c.business_id = v_business
    ) then
      raise sqlstate 'PT404'
        using message = 'Client not found.';
    end if;

    insert into public.client_document (
      business_id,
      customer_id,
      file_name,
      file_type,
      byte_size,
      storage_path,
      uploaded_by
    )
    values (
      v_business,
      v_customer_id,
      v_name,
      v_type,
      v_bytes,
      v_business::text || '/' ||
v_customer_id::text || '/' ||
gen_random_uuid()::text ||
case v_type
  when 'application/pdf' then '.pdf'
  when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    then '.docx'
end,
      v_user
    )
    returning * into v_document;

    return jsonb_build_object(
      'document',
      jsonb_build_object(
        'client_document_id', v_document.client_document_id,
        'business_id', v_document.business_id,
        'customer_id', v_document.customer_id,
        'file_name', v_document.file_name,
        'file_type', v_document.file_type,
        'byte_size', v_document.byte_size,
        'storage_path', v_document.storage_path,
        'upload_state', v_document.upload_state
      )
    );
  end if;

  perform vision_private.fields(
    p_input,
    array['id']
  );

  v_document_id := vision_private.pm_int(
    p_input,
    'id',
    1,
    2147483647
  );

  select *
  into v_document
  from public.client_document d
  where d.client_document_id = v_document_id
    and d.business_id = v_business
  for update;

  if not found then
    raise sqlstate 'PT404'
      using message = 'Document not found.';
  end if;

  if p_operation = 'document.upload_info' then
    if v_document.upload_state <> 'reserved' then
      raise sqlstate 'PT409'
        using message = 'This document is not ready for upload.';
    end if;
  elsif p_operation = 'document.complete' then
    if v_document.upload_state <> 'reserved' then
      raise sqlstate 'PT409'
        using message = 'This document cannot be completed.';
    end if;

    update public.client_document
    set
      upload_state = 'complete',
      completed_at = clock_timestamp()
    where client_document_id = v_document_id
    returning * into v_document;
  elsif p_operation = 'document.cancel' then
    if v_document.upload_state = 'complete' then
      raise sqlstate 'PT409'
        using message = 'A completed document cannot be cancelled.';
    end if;

    update public.client_document
    set upload_state = 'cancelled'
    where client_document_id = v_document_id
    returning * into v_document;
  elsif p_operation = 'document.download_info' then
    if v_document.upload_state <> 'complete' then
      raise sqlstate 'PT404'
        using message = 'Document is not available.';
    end if;
  end if;

  return jsonb_build_object(
    'document',
    jsonb_build_object(
      'client_document_id', v_document.client_document_id,
      'business_id', v_document.business_id,
      'customer_id', v_document.customer_id,
      'file_name', v_document.file_name,
      'file_type', v_document.file_type,
      'byte_size', v_document.byte_size,
      'storage_path', v_document.storage_path,
      'upload_state', v_document.upload_state,
      'created_at', v_document.created_at,
      'completed_at', v_document.completed_at
    )
  );
end;
$$;

revoke all on function public.crm_document_workspace(text, jsonb)
  from public, anon;

grant execute on function public.crm_document_workspace(text, jsonb)
  to authenticated;

notify pgrst, 'reload schema';

commit;