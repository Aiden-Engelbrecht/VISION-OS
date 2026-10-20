begin;

-- These functions are internal trigger handlers.
-- Application roles must not invoke them directly.
revoke execute
on function vision_private.apply_project_client_link()
from public, anon, authenticated, service_role;

revoke execute
on function vision_private.require_task_completion_evidence()
from public, anon, authenticated, service_role;

comment on function vision_private.apply_project_client_link()
is
  'Internal project trigger handler. Direct execution by application roles is prohibited.';

comment on function vision_private.require_task_completion_evidence()
is
  'Internal Team Work trigger handler. Direct execution by application roles is prohibited.';

commit;