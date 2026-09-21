# CRM API

Base path: /api/crm

Authentication:
Bearer token from the current Supabase session.

The API uses the authenticated user's active business.
Clients cannot supply business_id, created_by or user_id.

## Permissions

crm.read:
Read customer profiles, interaction history and overview.

crm.manage:
Create and update customers; create, update and void interactions.
crm.read is also required.

CRM audit additionally requires audit.read.

Default grants:
- Business Owner: crm.read and crm.manage
- Manager: crm.read and crm.manage
- Operations Staff: neither

## Endpoints

GET /customers
GET /customers/:id
POST /customers
PATCH /customers/:id

GET /customers/:id/interactions
POST /customers/:id/interactions

GET /interactions/:id
PATCH /interactions/:id
POST /interactions/:id/void

GET /overview
GET /audit

## Customer fields

customer_id: number
business_id: number
customer_name: string, required, maximum 200
contact_person: string | null, maximum 200
email: string | null, maximum 254
phone: string | null, maximum 40
contract_status: none | pending | active | expired | terminated
is_active: boolean
created_by: number
revision: number
created_at: ISO timestamp
updated_at: ISO timestamp

Computed fields returned by list/detail/create/update:
interaction_count: number
last_interaction_at: ISO timestamp | null
needs_follow_up: boolean

interaction_count and last_interaction_at exclude voided interactions.

needs_follow_up is true for an active customer with no valid
interaction or whose last valid interaction is older than 30 days.

Emails are lowercased and are not unique.
Customer names are not unique.

## Customer create

Allowed fields:
customer_name, contact_person, email, phone, contract_status.

customer_name is required.
contract_status defaults to none.
New customers are active.

Returns 201:
{ customer: Customer }

## Customer update

expected_revision is required.

Mutable fields:
customer_name, contact_person, email, phone,
contract_status, is_active.

Omitted fields are unchanged.
Explicit null clears contact_person, email or phone.
Required fields cannot be null.

Returns 200:
{ customer: Customer }

Stale revisions return 409.

Archive with is_active=false.
Reactivate with is_active=true.

Archived customers remain readable and their profiles can be edited.
New interactions and interaction edits are blocked while archived.
Voiding incorrect interactions remains allowed.

## Customer list

Query parameters:

q: optional literal case-insensitive contact search
active: true | false | all; default true
contract_status: optional contract status
follow_up: true | false | all; default all
sort: name | newest | last_contact; default name
limit: 1..100; default 25
offset: 0..1000000; default 0

last_contact sorts latest first, with never-contacted customers last.
newest sorts newest customer ID first.

Returns:
{
  customers: Customer[],
  pagination: { limit: number, offset: number, total: number }
}

## Interaction fields

interaction_id: number
business_id: number
customer_id: number
user_id: number
interaction_type: call | email | meeting | note | other
notes: string
interaction_date: ISO timestamp
voided_at: ISO timestamp | null
voided_by: number | null
void_reason: string | null
revision: number
created_at: ISO timestamp
updated_at: ISO timestamp

Additional returned fields:
customer_name: string
customer_active: boolean
recorded_by_name: string | null

user_id is the original recording user and is retained after edits.
The editing user is recorded in audit_log.

## Interaction create

POST /customers/:id/interactions

Allowed fields:
interaction_type, notes, interaction_date.

interaction_type and notes are required.
notes: 1..10000 characters after trimming.

interaction_date:
Optional ISO timestamp with explicit timezone.
Defaults to now.
Must not be in the future and must be on or after 2000-01-01 UTC.

Returns 201:
{ interaction: Interaction }

## Interaction update

PATCH /interactions/:id

expected_revision is required.

Mutable fields:
interaction_type, notes, interaction_date.

Omitted fields are retained.
Voided interactions cannot be edited.

Returns 200:
{ interaction: Interaction }

## Interaction void

POST /interactions/:id/void

Required:
expected_revision
void_reason: 1..500 characters after trimming

Voiding retains the interaction and marks it invalid.
Voided interactions cannot be edited or restored through this API.
There is no physical-delete endpoint.

Returns 200:
{ interaction: Interaction }

## Interaction list

GET /customers/:id/interactions

Query parameters:

q: optional notes search
interaction_type: optional interaction type
state: valid | voided | all; default valid
from_date: optional YYYY-MM-DD
to_date: optional YYYY-MM-DD
limit: 1..100; default 25
offset: 0..1000000; default 0

Date filters use inclusive Africa/Johannesburg calendar dates.
Results sort by interaction_date descending, then interaction_id descending.

Returns:
{
  customer_id: number,
  interactions: Interaction[],
  pagination: { limit: number, offset: number, total: number }
}

## Overview

GET /overview

Returns:
business_id
as_of
customers.total_customers
customers.active_customers
customers.inactive_customers
customers.active_contracts
customers.pending_contracts
customers.needs_follow_up
valid_interactions_last_30_days
follow_up_rule

Contract counts include active customers only.

The recent interaction count excludes voided interactions,
but includes history belonging to archived customers.

## CRM audit

GET /audit

Query parameters:
entity_name: customer | customer_interaction
entity_id: optional positive integer; requires entity_name
action: CREATE | UPDATE | DELETE
limit: 1..100
offset: 0..1000000

Returns:
{
  events: AuditEvent[],
  pagination: { limit: number, offset: number, total: number }
}

audit_log_id is returned as a string.
Only this business's CRM entities are returned.

Audits record actor, operation and changed field names.
They do not preserve full previous versions of interaction notes.
ip_address is currently null.

## Error contract

Express errors:
{ error: string }

400: invalid input or unknown fields
401: missing/rejected authentication
403: inactive account/business or insufficient permission
404: missing record or record belonging to another business
409: stale revision, archived customer restriction or voided record
502: unexpected database/upstream failure

Do not automatically retry writes after network or upstream failures.
Read/search saved records before repeating a create.

## Frontend requirements

Show CRM navigation only with crm.read.
Show mutation controls only with crm.manage.
Show CRM audit only with crm.read and audit.read.

Always use the latest returned revision for updates and voids.
On 409, reload the record and let the user review changes.

Use the same customer schema for list, detail and write responses.
Use the same interaction schema for list, detail and write responses.

Refresh customer detail/overview after interaction changes.
An interaction change does not increment the customer's revision.

Handle null contact fields and timestamps explicitly.
Treat needs_follow_up and customer_active as booleans.

Reset pagination after changing filters.
Use pagination.total, including when a requested page is empty.

Prevent double submission.
Handle loading, empty, validation, access, conflict and outage states.

Render customer names and notes as plain text.

## Verification

Record actual outcomes before merging:

- Backend build: PASS
- Database access restrictions: PASS
- Owner customer flow: PASS
- Manager customer flow: PASS
- Staff denial: PASS
- Interaction creation and editing: PASS
- Interaction voiding: PASS
- Customer archiving and reactivation: PASS
- Stale revision protection: PASS
- Validation: PASS
- Search and pagination: PASS
- Follow-up calculations: PASS
- Overview: PASS
- CRM audit: PASS
- Cross-business isolation: PASS
- Inactive user: Tested
- Inactive business: Tested
- Unauthenticated request: PASS
- Backend outage and recovery: PASS
- Existing compliance/projects regression: PASS