# Compliance audit trail API

## Scope

Automatically captures committed INSERT, UPDATE and DELETE changes to:

- compliance_framework
- compliance_requirement
- compliance_check
- corrective_action

The current application does not expose deletion endpoints.
Delete triggers cover permitted privileged row deletions.

Logging begins when the migration is applied.
No historical events are reconstructed or backfilled.

## Database design

Uses the current ERD's audit_log fields:

- audit_log_id
- business_id
- user_id
- action
- entity_name
- entity_id
- description
- ip_address
- action_date

user_id is nullable when no application identity exists.
ip_address remains null until trusted client-IP collection is implemented.

audit_log_id is returned by the API as a string to preserve bigint precision.

## Capture behaviour

- Events are written by database triggers.
- The event and business change participate in the same transaction.
- A rollback removes both the business change and its audit event.
- Audit insertion errors fail the underlying write.
- No-op updates do not generate events.
- Primary identifiers and parent links cannot be changed after creation.
- Application actor identity comes from the request's Supabase identity.
- Operations without application identity are not attributed to a person.

Descriptions include operation, entity and ID.
Updates include changed field names.
Corrective-action updates include old and new status.
New assessments include the assessment status.

Full user-supplied findings/descriptions are not copied into the audit trail.

## Read endpoint

GET /api/audit

Bearer authentication required.

Optional query parameters:
- limit: default 25, allowed 1–100.
- offset: default 0, allowed 0–1000000.
- entity_name: one of the four supported table names.
- entity_id: positive integer record ID; requires entity_name.
- action: CREATE, UPDATE or DELETE.

Unknown query parameters are rejected.

Success: 200

Response:
{
  "events": [],
  "pagination": {
    "limit": 25,
    "offset": 0,
    "total": 0
  }
}

Each event includes the audit fields and actor_name.

actor_name is the user's current name, not a historical name snapshot.
Null actor_name/user_id means no application actor is available.

Ordering:
action_date descending, then audit_log_id descending.

Valid filters with no accessible events return 200 with an empty array.

## Permissions

audit.read is assigned to Business Owner and Manager.
Operations Staff cannot read the audit trail.

Staff changes through authorised corrective-action operations
are still recorded.

Business ownership and active-user/business checks are enforced
inside the database read function.

## Security

RLS enabled.
Direct client SELECT, INSERT, UPDATE and DELETE privileges are closed.
The trigger function is not callable by application clients.
Only the read function is granted to authenticated clients,
and it checks application permissions.

There are no application endpoints to create, edit or delete audit events.

## Error codes

- 400: invalid filters or pagination.
- 401: missing or rejected authentication.
- 403: missing permission or inactive access.
- 500/503: backend/database failure.

## Limitations

- Covers four compliance-related entities only.
- Does not log authentication, role changes, reads or failed requests.
- Does not identify the human behind a privileged SQL Editor operation.
- Does not capture client IP addresses.
- Is not a tamper-proof external audit system.
- Privileged administrators can alter database objects or data.
- TRUNCATE and schema changes are not captured by these row triggers.
- No full before/after snapshots or record restoration.
- No CSV/PDF export or retention job yet.
- Offset pagination can shift while new events are written.
- Future modules must explicitly add audit coverage.

## Verification

Record actual results.

- Backend typecheck: PASS
- Backend build: PASS
- RLS and grants: PASS
- Four triggers installed: PASS
- Framework creation event: PASS
- Requirement creation event: PASS
- Assessment creation event: PASS
- Corrective-action creation event: PASS
- Progress/completion/reopening events: PASS
- Correct actor identity: PASS
- Staff action logged: PASS
- Staff read blocked: PASS
- Direct RPC read restrictions: PASS
- No-token request: PASS
- Business isolation: PASS
- Inactive user/business: PASS
- Filters: PASS
- Pagination: PASS
- Invalid queries: PASS
- Failed write creates no event: PASS
- Transaction rollback: PASS
- Database operation without application identity: Tested
- Existing feature regression checks: Not Tested

Tested by: Aiden Engelbrecht
Tested at: 16:34