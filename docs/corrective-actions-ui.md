# Corrective actions frontend

## Implemented

- Corrective Actions workspace navigation.
- Business-wide action list for managers and owners.
- Assigned-action list for Operations Staff.
- Creation form launched from eligible assessment history entries.
- Paginated active-assignee picker.
- Status changes, completion and manager reopening.
- Action pagination: ten records per page.
- Loading, empty, success and error states.

## API integration

GET /api/corrective-actions?limit=10&offset=0
POST /api/corrective-actions
PATCH /api/corrective-actions/:actionId/status

Assignee selection uses:
GET /api/businesses/members?limit=25&offset=0

All requests carry the signed-in user's access token.

## Permissions

corrective_actions.read:
Displays the action page.

corrective_actions.manage:
Allows business-wide management and reopening completed actions.

corrective_actions.update_assigned:
Allows eligible changes to the caller's assigned actions.

Creating through the assessment screen also requires:
- Existing access to framework and assessment history screens.
- users.read, to load the assignee picker.

Default Owner and Manager roles have these permissions.
Staff does not need framework-reading permission to open assigned actions.

The backend enforces all access rules.
Frontend visibility is not an access-control boundary.

## Behaviour

- Actions are created against the selected assessment ID.
- Only partial and non-compliant assessments expose creation.
- Eligible historical assessments may have actions.
- Only active members appear as selectable assignees.
- Assignee selection is preserved when browsing member pages.
- Backend rechecks assignee eligibility at save time.
- Each status update sends expected_status from the displayed record.
- Failed status updates require a list refresh.
- Uncertain creation responses block resubmission in the open form.
- Check the action list before retrying an uncertain creation.
- Completion does not change the linked assessment or its score.
- Inactive frameworks remain readable but cannot be changed.

## Display conventions

- Assignee picker shows names and email addresses.
- Action cards show You or the application user ID.
- Completion times use the browser's local time zone.
- Overdue means due date is before today's local calendar date
  and action status is not completed.
- Overdue labels update when the page renders or is refreshed.
- Actions are ordered by due date, then action ID.
- Refresh actions returns to the first page.

## Current limits

- No reassignment or action content editing.
- No deletion or cancellation.
- No notifications or full status-change history.
- No search or server-side filtering.
- No automatic reassessment.
- Offset pagination can shift when data changes.
- Member paging can reach an empty page beyond the last page;
  Previous returns to earlier members.

## Verification

Record actual results.

- Production build: Passed
- Lint: Passed
- Owner create/read/update: Passed
- Manager access: Passed
- Sole-proprietor assignment: Passed
- Staff assigned-only list: Passed
- Staff status controls: Passed
- Staff cannot reopen completed actions: Passed
- Business isolation: Passed
- Compliant assessment: Passed
- Inactive framework: Passed
- Assignee deactivated after selection: Passed
- Validation and cancellation: Passed
- Completion and reopening: Passed
- Stale status conflict: Passed
- Assessment score unchanged: Passed
- Backend outage and recovery: Passed
- Action pagination: Not tested
- Member pagination: Not tested

Tested by: Taytum Von Buchenroder
Tested at: 21:56