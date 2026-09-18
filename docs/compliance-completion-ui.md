# Compliance completion frontend

## Implemented

- Compliance overview using latest-assessment summaries.
- Framework creation, editing, active-state management and filters.
- Requirement creation, editing and filters.
- Existing assessment and corrective-action creation integration.
- Private evidence upload, versions, recovery and download.
- Corrective-action filtering, editing and reassignment.
- Existing corrective-action status transitions.
- In-app reminder settings.
- Personal notifications with read/unread controls.
- Audit support for document and automation_rule.
- Permission-aware navigation.
- Loading, empty, error, conflict and retry states.

## Backend contract

New base path: /api/compliance-workspace.

Existing endpoints retained for:
- Framework creation.
- Requirement creation.
- Assessment history/recording.
- Corrective-action creation.
- Corrective-action status changes.

The browser uses the current Supabase session token.
No service role key is used.
No database migrations were reapplied for frontend setup.

## Behaviour

Record edits use expected_revision.
Status changes use the existing expected_status contract.

Evidence uses:
prepare -> upload bytes -> complete.

Retries reuse the upload request UUID.
Ready evidence remains immutable.
Pending reservations can be inspected and cancelled.
Downloads use authenticated fetch and temporary object URLs.

Notification links open the relevant module.
The record ID is displayed.
Requirement notifications do not contain a framework ID,
so they do not directly open a framework detail screen.

Reminder delivery is in-app and scheduled by the backend.

## Verification

Record actual results.

- Lint: Passed
- Production build: Passed
- Owner flow: Passed
- Manager flow: Passed
- Staff navigation and access: Passed
- Business isolation: Passed
- Framework/requirement filters: Passed
- Corrective-action editing/reassignment: Passed
- Status changes/completion time: Passed
- Revision conflicts: Passed
- Evidence upload/download: Passed
- Evidence versions: Passed
- Upload recovery/cancellation: Not Tested
- Reminder settings: Passed
- Notifications/read states: Passed
- Extended audit: Passed
- Inactive framework: Passed
- Pagination: Not Tested
- Backend outage and recovery: Passed
- Existing Users/authentication regression: Passed
