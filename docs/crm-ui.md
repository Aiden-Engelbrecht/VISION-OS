# CRM frontend

## Scope

Customer list, search, filters and pagination.
Customer creation and profile editing.
Customer archiving and reactivation.
Interaction history, recording, editing and voiding.
Follow-up indicators and CRM overview.
CRM audit history and filters.

## Backend contract

Uses /api/crm through the existing Vite proxy.

Authenticated requests use the current Supabase session token.

Response contracts are validated in web/src/lib/crmApi.ts.

The frontend does not access customer tables directly.

## Permissions

CRM navigation and reads require crm.read.
Mutation controls require crm.manage.
CRM audit additionally requires audit.read.

Backend authorization remains authoritative.

## Behaviour

Updates include the loaded expected_revision.

Stale edits require reloading before another submission.
Uncertain write failures require checking saved records before retrying.
No automatic write retries are performed.

Customer and interaction data are rendered as text.

Archived customers remain readable.
Recording and editing interactions are disabled while archived.
Voiding remains available for valid records.

Voided interactions remain available in history.

Interaction entry uses the browser's local time.
Displayed timestamps and date filters use Africa/Johannesburg.

Customer detail and overview reload after mutations.

## Verification

Record actual outcomes before merging.

- Lint: Passed
- Production build: Passed
- Owner customer flow: Passed
- Manager customer flow: Passed
- Staff navigation and backend denial: Passed
- Customer search and filters: Passed
- Customer pagination: Not Tested
- Interaction creation and editing: Passed
- Interaction voiding: Passed
- Interaction filters and pagination: Passed
- Archive and reactivate: Passed
- Follow-up indicators: Passed
- Overview refresh: Passed
- Audit filters and pagination: Passed
- Stale edit handling: Passed
- Validation: Passed
- Business isolation: Passed
- Backend outage and recovery: Passed
- Mobile layout: Not Tested
- Existing compliance and projects regression: Passed