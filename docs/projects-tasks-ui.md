# Projects and Tasks frontend

## Implemented

- Permission-aware Projects & Tasks navigation.
- Project directory with search, filtering and pagination.
- Project creation, editing, completion, archiving and reopening.
- Project task-progress summary.
- Task creation, editing and assignment.
- Task list, board and due-date calendar.
- Board column dragging and keyboard/touch status controls.
- Persistent board order through sort_order.
- Task details, deadlines, estimates and completion timestamps.
- Dependency listing, addition and removal for managers.
- Blocked and overdue task indicators.
- Start/stop timers and manual time entries.
- Retained voided-entry history.
- Project audit search and pagination.
- Revision-conflict and uncertain-write handling.
- Runtime API response validation.

## Backend

Base URL: /api/project-workspace

Uses existing Supabase authentication and Express authorization.
Business and user scope are determined by the backend.

No database migrations are applied by this frontend branch.

## UI rules

Staff see assigned tasks and containing projects.
Project budgets are omitted for Staff.
Manager controls require projects.manage.
Time history follows backend ownership rules.

Board dragging changes status and preserves sort_order.
Task details allow explicit board-order edits.
Each board column is independently paginated.

The calendar shows due dates.
All matching pages load before the calendar is displayed.
Calendar reads are cancelled when filters or navigation change.

Project completion percentage:
done tasks / (total tasks - cancelled tasks).
Staff summaries contain only assigned tasks.

Timer display is a browser estimate.
Finished duration comes from server-recorded timestamps.

Writes are not automatically retried.
Revision conflicts and uncertain responses require reloading saved data.

## Verification

- Frontend lint: Passed
- Frontend production build: Passed
- Owner flow: Passed
- Manager flow: Passed
- Staff visibility and actions: Passed
- Business isolation: Passed
- Inactive user/business: Passed
- Project lifecycle: Passed
- Task assignments: Passed
- Board moves: Passed
- Board order persistence: Passed
- Calendar across multiple API pages: Passed
- Dependencies and blocked tasks: Passed
- Timer start/stop: Passed
- Manual time validation: Passed
- Time entry voiding: Passed
- Revision conflict: Not Tested
- Audit: Passed
- Pagination: Not Tested
- Backend outage/recovery: Passed
- Compliance regression: Passed