# Projects and Tasks API

Base URL: /api/project-workspace

Authentication:
Supabase access token in Authorization: Bearer <token>.

Business and application user IDs are resolved server-side.
The client cannot choose business_id or time-entry user_id.

## Entities

- project
- task
- task_dependency
- time_entry

ERD extensions:
- Tenant-aware business_id fields on child tables.
- project_id on task_dependency for same-project constraints.
- revision and timestamps for editable records.
- Task start_date, sort_order and estimated_minutes.
- Time-entry voided_at for retained corrections.

## Permissions

- projects.read
- projects.manage
- tasks.update_assigned
- time.read
- time.write

Owners and Managers have all five permissions.
Operations Staff have all except projects.manage.

Staff see assigned tasks and their containing projects.
Project budgets are omitted for Staff.
Staff time history contains their own entries only.

## Routes

GET    /projects
POST   /projects
GET    /projects/:id
PATCH  /projects/:id

GET    /tasks
POST   /tasks
GET    /tasks/:id
PATCH  /tasks/:id
PATCH  /tasks/:id/status

GET    /dependencies
POST   /dependencies
POST   /dependencies/remove

GET    /time-entries
POST   /time-entries
POST   /timers/start
POST   /time-entries/:id/stop
POST   /time-entries/:id/void

GET    /overview
GET    /audit

## Response envelopes

Project list: { projects, pagination }
Project detail: { project, summary, summary_scope }
Project write: { project }

Task list: { tasks, pagination }
Task detail/write: { task }

Dependency list: { dependencies, pagination }
Dependency add: { dependency, task }
Dependency remove: { removed, task }

Time list: { entries, pagination }
Time write: { entry }
Repeated timer start can also return already_running: true.

Audit: { events, pagination }

pagination: { limit, offset, total }

## Filters

Projects:
q, status, limit, offset

Tasks:
project_id, assigned_user_id, q, status, priority,
due, sort, include_archived, limit, offset

due:
overdue, today, upcoming, undated

sort:
board, due, newest

include_archived:
"true" or "false"

Dependencies:
task_id, limit, offset

Time entries:
task_id, user_id, state, limit, offset

state:
valid, running, finished, voided

Audit:
entity_name, entity_id, action, limit, offset

## Write rules

PATCH requests require expected_revision.
Dependency changes require the dependent task's expected_revision.
Stopping/voiding time requires the time entry's expected_revision.

Task project_id cannot change after creation.
Time entries are recorded for the authenticated application user.
Manual entry corrections use void and replacement.

Start/stop timestamps use timestamptz.
Manual timestamps must include a timezone.
Deadline filters use Africa/Johannesburg dates.

Dates are planning fields; task dates are not forced inside the
project's date range.

Budgets use the business's agreed display currency.
Multi-currency conversion is not implemented.

## Workflow

Projects:
planned, active, on_hold, completed, archived

Tasks:
todo, in_progress, in_review, done, cancelled

Priorities:
low, medium, high, urgent

Dependencies:
finish_to_start, same project only, no cycles.

Task progression is blocked until prerequisites are done.

Archived/completed projects are read-only until reopened.
Projects cannot be completed with unfinished tasks.
Running timers must be stopped before closing tasks or projects.

## Views

List, board and calendar views use the same tasks endpoint.

Board ordering:
sort_order ascending, task_id as stable tie-breaker.
A board move uses PATCH /tasks/:id/status with status,
sort_order and expected_revision.

The frontend must paginate; one page is not the entire project.

Project summary excludes no tasks except those hidden by permissions.
Overview task counts exclude archived projects.
Overview finished time is historical and includes archived projects.

## Audit compatibility

Project events are stored in public.audit_log.
Project audit endpoint returns the four project module entity types.
Compliance audit remains scoped to its six compliance entity types.

## Not implemented in this module

Custom status configuration, subtasks, comments, task attachments,
recurrence, offline synchronization and automatic task notifications.

## Verification

- API production build: PASS
- Owner workflow: PASS
- Manager workflow: PASS
- Staff visibility: PASS
- Staff writes: PASS
- Business isolation: PASS
- Inactive account/business: PASS
- Direct table access blocked: PASS
- Direct RPC authorization: PASS
- Revision conflict: PASS
- Dependency cycle: PASS
- Concurrent timer starts: Tested
- Time overlap: Tested
- Archive/completion rules: Tested
- Pagination: Tested
- Audit: Tested
- Existing compliance regression checks: ISSUE
- Outage and recovery: Not Tested