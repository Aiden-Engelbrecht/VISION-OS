# Corrective actions API

## Scope

Implements the current ERD's corrective_action entity.

Supports:
- Create an action linked to a compliance assessment.
- Assign an active same-business application user.
- List accessible actions.
- Update progress, complete and reopen actions.

## Rules

- Source assessment must be partially_compliant or non_compliant.
- An action may reference a historical eligible assessment.
- Creation requires an active framework.
- Assignee must be active and in the same business at creation.
- Owner may assign actions to themselves.
- Title: 1–200 characters after trimming.
- Description: optional, maximum 10000 characters.
- Due date: required YYYY-MM-DD, between 1900-01-01 and 9999-12-31.
- Past due dates are permitted.
- Initial status: open.
- Status values: open, in_progress, completed.
- Open/in-progress actions may move to either of the other statuses.
- Completed actions may only reopen to open, by a manager-authorised caller.
- Backend sets completed_at on completion and clears it on reopening.
- Completing an action never changes its linked assessment or score.

## Permissions

- corrective_actions.read:
  Assigned actions only, unless manage is also granted.
- corrective_actions.manage:
  Create and update actions across the current business.
  Combined with read, permits listing all business actions.
- corrective_actions.update_assigned:
  Update assigned actions; cannot reopen completed actions.

Owner and Manager receive read + manage.
Operations Staff receives read + update_assigned.

## List

GET /api/corrective-actions?limit=25&offset=0

Success: 200

Response:
- actions: accessible action records
- pagination: limit, offset, total

Records include ERD action fields plus:
requirement_id, requirement_title, framework_id,
framework_name, framework_active.

Ordering: due_date ascending, then action_id ascending.
Default limit 25; allowed 1–100.
Offset allowed 0–1000000.
Totals respect the caller's access scope.

## Create

POST /api/corrective-actions

Request:
{
  "check_id": 1,
  "assigned_user_id": 1,
  "action_title": "Collect staff acknowledgements",
  "description": "Collect outstanding acknowledgements.",
  "due_date": "2026-10-01"
}

Success: 201
Response: { "action": { ...saved ERD fields } }

IDs are illustrative.
The client cannot supply business_id, initial status or completed_at.

## Change status

PATCH /api/corrective-actions/:actionId/status

Request:
{
  "status": "in_progress",
  "expected_status": "open"
}

Success: 200
Response: { "action": { ...updated ERD fields } }

expected_status must match the current stored status.
It detects a differing current status, not every possible intervening change.
Sending the existing status as the new status returns 400.

## Error codes

- 400: invalid values, unavailable assignee, unknown fields or invalid transition.
- 401: authentication required/rejected.
- 403: missing permission or inactive account/business.
- 404: assessment/action outside caller access or nonexistent.
- 409: inactive framework, compliant source assessment or stale expected status.
- 500/503: server/database failure.

## Security

RLS enabled; direct client table access closed.
Controlled functions check authenticated user, business, permissions and assignment.
Only public operation functions are executable by authenticated clients.
The internal context helper is not client-callable.

Cross-business assignment is prevented through the controlled write path.
Privileged database edits must preserve those relationships.

## Current limits

- No reassignment or title/description/due-date editing endpoint yet.
- No deletion or cancellation endpoint.
- No separate action detail endpoint; list returns action details.
- No filtering beyond access scope and pagination.
- No notifications or separate audit_log events.
- No automatic reassessment.
- Completion means work was marked done, not independently verified.
- Status changes do not retain a full transition history.
- Creating an action is not idempotent; repeated POSTs create duplicates.
- Check the list after uncertain writes before retrying.
- Offset pagination is not a frozen snapshot.
- Assignee eligibility is checked at creation; later deactivation does not delete actions.

## Verification

Record actual results.

- Typecheck: PASS
- Build: PASS
- Table security and role grants: PASS
- Owner create/list/update: PASS
- Manager access: PASS
- Staff assigned-only list/update: PASS
- Staff creation blocked: PASS
- Staff cannot update others' actions: PASS
- Staff cannot reopen completed actions: PASS
- Direct RPC restrictions: PASS
- No-token access: PASS
- Cross-business assessment: PASS
- Cross-business assignee: PASS
- Cross-business update: PASS
- Inactive assignee: PASS
- Inactive caller/business: PASS
- Inactive framework: PASS
- Compliant assessment rejected: PASS
- Validation: PASS
- Completion and reopening: PASS
- Stale status: PASS
- Pagination: PASS
- Assessment status/score unchanged: PASS

Tested by: Aiden Engelbrecht
Tested at: 16:10