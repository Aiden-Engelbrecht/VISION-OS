begin;

create or replace view vision_private.pm_task_rows as
select
  t.*,
  p.project_name,
  p.status as project_status,

  nullif(
    concat_ws(' ', u.first_name, u.last_name),
    ''
  ) as assignee_name,

  exists (
    select 1
    from public.task_dependency d
    join public.task prerequisite
      on prerequisite.task_id = d.prerequisite_task_id
    where d.dependent_task_id = t.task_id
      and prerequisite.status <> 'done'
  ) as blocked,

  coalesce(
    t.due_date <
      (current_timestamp at time zone 'Africa/Johannesburg')::date
    and t.status not in ('done', 'cancelled'),
    false
  ) as overdue

from public.task t
join public.project p
  on p.project_id = t.project_id
 and p.business_id = t.business_id
left join public.system_user u
  on u.user_id = t.assigned_user_id
 and u.business_id = t.business_id;

revoke all on vision_private.pm_task_rows
from public, anon, authenticated;

commit;