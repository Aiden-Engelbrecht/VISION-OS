# Compliance audit trail frontend

## Implemented

- Audit Trail workspace navigation.
- Read-only audit events table.
- Record-type filter.
- Record-ID filter requiring a record type.
- Operation filter: CREATE, UPDATE, DELETE.
- Pagination: ten events per page.
- Loading, empty and error states.
- Manual refresh and retry.

## API

GET /api/audit

Requests carry the signed-in user's Supabase access token.

Query parameters:
- limit
- offset
- entity_name
- entity_id
- action

No business ID is supplied in the query.
The backend resolves business ownership from the authenticated account.

## Permissions

audit.read is required for navigation and page access.

Owner and Manager have the permission by default.
Staff cannot read the audit trail.

Frontend visibility is not an access-control boundary.
Express and the database function enforce access.

## Display

- Events appear newest first.
- audit_log_id remains a string to preserve bigint precision.
- Record ID means the affected entity's ID, not the audit event ID.
- Times use the browser's local time zone.
- Actor names reflect current profiles.
- Null user_id displays No application identity.
- No specific person is inferred for database-console activity.
- Event descriptions are rendered as text.
- IP address is not displayed because collection is not implemented.

## Filter behaviour

- Form changes are applied using Apply filters.
- Applying or clearing filters resets pagination.
- Changing record type clears the draft record ID.
- Refresh retains applied filters and returns to page one.
- Valid filters without matching events show an empty state.
- Obsolete read requests are cancelled when the results component unmounts.

## Limits

- No editing, deletion or manual creation of audit events.
- No CSV/PDF export.
- No automatic polling or realtime subscription.
- No historical reconstruction before audit logging began.
- Coverage is limited to the four supported compliance entities.
- Offset pagination can shift while new events are written.
- Audit event IDs and records are not navigation links in this milestone.

## Verification

Record actual results.

- Production build: Passed
- Lint: Passed
- Owner access: Passed
- Manager access: Passed
- Staff navigation: Passed
- Permission removed while open: Passed
- Business isolation: Passed
- Inactive caller/business: Passed
- Record-type filter: Passed
- Record-ID filter: Passed
- Operation filter: Passed
- Invalid record-ID validation: Passed
- Clear filters: Passed
- Empty results: Passed
- Pagination: Not Tested
- New event appears after refresh: Passed
- Null actor display: Passed
- Backend outage and recovery: Passed
- Narrow-screen layout: Passed
- Existing navigation remains functional: Passed

Tested by: Taytum Von Buchenroder
Tested at: 17:55