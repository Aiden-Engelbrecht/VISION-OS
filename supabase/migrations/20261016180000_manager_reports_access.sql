begin;

insert into public.role_permission (
  role_id,
  permission_id
)
select
  r.role_id,
  p.permission_id
from public.role r
cross join public.permission p
where r.role_name = 'Manager'
  and p.permission_code in (
    'reports.read',
    'reports.generate',
    'reports.export'
  )
on conflict (role_id, permission_id) do nothing;

commit;