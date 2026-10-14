begin;

create or replace function vision_private.crm_document_can_read(
  p_storage_path text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_document d
    join public.system_user viewer
      on viewer.business_id = d.business_id
    where d.storage_path = p_storage_path
      and d.upload_state = 'complete'
      and viewer.auth_user_id = auth.uid()
      and viewer.is_active
      and vision_private.has_permission(
        viewer.user_id,
        'crm.read'
      )
  );
$$;

create or replace function vision_private.crm_document_can_upload(
  p_storage_path text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_document d
    join public.system_user viewer
      on viewer.business_id = d.business_id
    where d.storage_path = p_storage_path
      and d.upload_state = 'reserved'
      and viewer.auth_user_id = auth.uid()
      and viewer.is_active
      and vision_private.has_permission(
        viewer.user_id,
        'crm.manage'
      )
  );
$$;

create or replace function vision_private.crm_document_can_delete(
  p_storage_path text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_document d
    join public.system_user viewer
      on viewer.business_id = d.business_id
    where d.storage_path = p_storage_path
      and viewer.auth_user_id = auth.uid()
      and viewer.is_active
      and vision_private.has_permission(
        viewer.user_id,
        'crm.manage'
      )
  );
$$;

revoke all on function vision_private.crm_document_can_read(text)
  from public, anon;

revoke all on function vision_private.crm_document_can_upload(text)
  from public, anon;

revoke all on function vision_private.crm_document_can_delete(text)
  from public, anon;

grant execute on function vision_private.crm_document_can_read(text)
  to authenticated;

grant execute on function vision_private.crm_document_can_upload(text)
  to authenticated;

grant execute on function vision_private.crm_document_can_delete(text)
  to authenticated;

drop policy if exists client_document_storage_read
  on storage.objects;

create policy client_document_storage_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'vision-client-documents'
  and vision_private.crm_document_can_read(name)
);

drop policy if exists client_document_storage_upload
  on storage.objects;

create policy client_document_storage_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'vision-client-documents'
  and vision_private.crm_document_can_upload(name)
);

drop policy if exists client_document_storage_delete
  on storage.objects;

create policy client_document_storage_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'vision-client-documents'
  and vision_private.crm_document_can_delete(name)
);

notify pgrst, 'reload schema';

commit;