# VISION-OS Database Alignment Record

## 1. Design baseline

The current VISION-OS ERD is the baseline for database implementation.
The UML will be updated to reflect the implemented structure and the
documented adjustments below.

The first migration implements the business and access foundation.
Other module tables will be added through subsequent migrations.

## 2. Tables implemented

| ERD entity | PostgreSQL table |
|---|---|
| BUSINESS | public.business |
| SYSTEM_USER | public.system_user |
| BRANCH | public.branch |
| BRANCH_USER | public.branch_user |
| ROLE | public.role |
| USER_ROLE | public.user_role |
| PERMISSION | public.permission |
| ROLE_PERMISSION | public.role_permission |

## 3. Implementation decisions

### Naming

SQL table and column names use lowercase snake_case.
These names represent the corresponding entities in the ERD.

### Primary keys

The eight tables retain integer primary keys.
PostgreSQL identity columns generate their values automatically.

### Supabase authentication

The ERD's SYSTEM_USER.password_hash field is replaced by auth_user_id.

auth_user_id is a required, unique UUID referencing auth.users(id).
The application retains user_id as its integer primary key.

Supabase Auth manages passwords. Application tables do not store
a second password or password hash.

### Business membership

Each application user belongs to one business through
system_user.business_id, matching the current ERD.

A single application user belonging to multiple businesses is not
implemented in this version.

### Branch membership

branch_user includes an additional business_id field.

Composite foreign keys require the selected branch and application
user to belong to the same business. This prevents cross-business
branch assignments.

### Duplicate assignments

Unique constraints prevent duplicate combinations of:

- user_id and role_id in user_role;
- role_id and permission_id in role_permission;
- branch_id and user_id in branch_user.

### Timestamps

Recorded timestamps use timestamptz for time-zone-aware storage.

created_at and assigned_at default to the current timestamp where
defined in this migration.

### Required and optional fields

The ERD does not explicitly specify all nullability rules or varchar
lengths. This migration makes the following implementation choices:

- Primary keys and relationship keys are required.
- Business, branch and role names are required and cannot be blank.
- Permission codes are required and cannot be blank.
- Application user first name, last name and email are required.
- Application user email must be lowercase, trimmed and unique.
- Descriptive and contact fields are optional unless explicitly required.
- Varchar fields have no explicit maximum length in this migration.

registration_number remains unique but is optional to accommodate
businesses such as unregistered sole proprietors.

An absent registration number must be stored as NULL, not an empty
string.

### Active status

is_active defaults to true for business, system_user and branch.

Application access rules must check active status when those rules
are implemented.

### Deletion behaviour

Foreign keys use ON DELETE RESTRICT.

Deleting a referenced record is blocked while dependent records exist.
Deactivation is available for entities with an is_active field.

### Role definitions

The migration creates these shared application role definitions:

- Business Owner
- Manager
- Operations Staff

These are application roles, not PostgreSQL database roles.

Creating these definitions does not assign any role to a user.
Permission records and role-permission assignments are not seeded
in this migration.

### Security baseline

Row Level Security is enabled on all eight foundation tables.

Table privileges are revoked from PUBLIC, anon and authenticated.
No client-facing access policies are created in this migration.

Business onboarding and permitted application access will be added
in subsequent migrations. Authentication alone does not grant
business access.

## 4. Migration application record

- Migration: 20260909000100_business_access.sql
- Repository path: supabase/migrations/20260909000100_business_access.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/09, 15:34, Port Elizabeth UCT +2

This migration was applied manually through SQL Editor.
It is not automatically registered in Supabase CLI migration history.

Before adopting CLI migration deployment, reconcile migration history
with the existing database so this migration is not applied twice.

## 5. Verification results

After successful execution:

- Eight foundation tables were confirmed in the public schema.
- All eight tables showed RLS enabled.
- The three expected application role definitions were confirmed.

These checks verify table creation, RLS flags and initial role data.
They do not yet verify business onboarding or role-based access.

## 6. Current status

Completed:

- Business and access foundation tables.
- Primary keys, foreign keys and assignment uniqueness constraints.
- Supabase Auth identity link.
- Database constraint preventing cross-business branch assignments.
- RLS enabled with client table access closed.
- Three initial role definitions.

Pending:

- Atomic business onboarding.
- Application user creation linked to the authenticated identity.
- Controlled Business Owner assignment.
- Permission definitions and role-permission mappings.
- Business-scoped access policies and grants.
- Express business-access endpoints.
- Active-user and active-business checks.
- Cross-business access and role-permission tests.
- UML and ERD updates reflecting these implementation decisions.

## Business onboarding migration

- Migration: 20260909000200_business_onboarding.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/09, 16:10, Port Elizabeth UCT +2

Implementation:

- Added the onboard_business database function.
- Added POST /api/businesses/onboard in Express.
- Caller identity is derived from the authenticated token.
- A confirmed email account is required.
- Business, application user, Owner assignment, Main Branch and branch
  membership are created in one transaction.
- Main Branch is an implementation default, not a new ERD entity.
- Existing application users cannot create another business.
- Clients cannot supply a role, user ID or existing business ID.
- Direct table access remains closed.
- Authenticated callers can execute the onboarding function.
- SQL validation also applies when calling the function directly.
- General business access policies and module permissions remain pending.

Verification:

- Valid onboarding returned HTTP 201: PASS
- Duplicate onboarding returned HTTP 409: PASS
- Request without authentication returned HTTP 401: PASS
- Related database records were verified: PASS

## Business context migration

- Migration: 20260909000300_business_context.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/09, 21:58, Port Elizabeth UCT +2

Implementation:

- Added get_business_context().
- Added GET /api/businesses/context.
- Identity is derived from the authenticated token.
- The function accepts no business ID or user ID.
- Accounts without an application user receive onboarding_required: true.
- Existing active users receive their own business, profile, roles
  and configured permissions.
- Inactive users or businesses receive an access-denied response.
- Direct table access remains closed.
- Permission mappings and module authorisation remain pending.

Verification:

- Onboarded account returned its own context: PASS
- Request without a token returned 401: PASS
- Account without onboarding returned onboarding_required: true: PASS
- Inactive user returned 403: PASS
- Inactive business returned 403: PASS
- Test user and business active status restored: DONE

This migration was applied manually and must be included when
reconciling Supabase CLI migration history.

## User directory permission migration

- Migration: 20260910000100_user_read_permission.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/10, 01:24am, Port Elizabeth UCT +2


Added users.read for Business Owner and Manager.
Added a permission-controlled, business-scoped user directory function.
Added GET /api/businesses/members.

No ERD tables or fields were changed.
Verification is recorded in docs/permissions.md.

This migration was applied manually and must be included when
reconciling Supabase CLI migration history.

## Compliance foundation

- Migration: 20260911000100_compliance_foundation.sql
- Migration: 20260911000200_compliance_functions.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/11, 18:30, Port Elizabeth UCT +2

Implemented the compliance_framework and compliance_requirement
entities from the ERD.

Added read/manage permissions and controlled database functions.

Field rules, API contracts and verification are documented in
docs/compliance-frameworks-api.md.

These migrations were applied manually and must be included when
reconciling Supabase CLI migration history.

## Manual compliance assessments

- Migration: 20260913000100_compliance_checks.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/13, 19:58, Port Elizabeth UCT +2

Implemented compliance_check using the current ERD field names.

performed_by references the application system_user.user_id.
performed_at uses a server-generated timestamp with time zone.

The backend derives the score from the assessor-selected status:
compliant = 100, partially_compliant = 50, non_compliant = 0.

This mapping is an internal VISION-OS implementation decision,
not an external certification scoring method.

History reads and assessment creation use permission-checked
database functions. Direct client table access remains closed.

The API contract and verification results are documented in
docs/compliance-checks-api.md.

This migration was applied manually and must be included when
reconciling Supabase CLI migration history.

## Corrective actions

- Migration: 20260913000200_corrective_actions.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/16, 16:21, Port Elizabeth UCT +2

Implemented corrective_action using the current ERD field names.

check_id references compliance_check.
assigned_user_id references system_user.

Business ownership is resolved through:
corrective_action -> compliance_check -> compliance_requirement
-> compliance_framework -> business.

Same-business assignment is enforced by the controlled creation function.

Statuses, transition rules, required due date and access scopes are
implementation decisions documented in docs/corrective-actions-api.md.

Completing an action does not change the linked assessment.

RLS is enabled and direct client access remains closed.
This migration was applied manually and must be reconciled before
adopting Supabase CLI migration-history management.

## Compliance audit trail

- Migration: 20260916000100_compliance_audit.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/17, 16:42, Port Elizabeth UCT +2

Implemented audit_log using the current ERD field names.

user_id is nullable for database operations without an application identity.
ip_address is nullable and remains unset in this milestone.

Triggers capture changes to compliance_framework,
compliance_requirement, compliance_check and corrective_action.

Existing primary IDs and parent links are immutable after creation.
Current application endpoints do not move records between parents.

The API returns bigint audit_log_id values as strings.
Event descriptions avoid full copies of user-supplied content.

RLS is enabled and direct client table access remains closed.
Read access is provided through a permission-checked database function.

This migration was applied manually and must be reconciled before
adopting Supabase CLI migration-history management.

## Compliance completion

- Migration: 20260917000100_compliance_completion.sql
- Migration: 20260917000200_compliance_workspace_api.sql
- Migration: 20260917000300_compliance_reminders.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- First migration applied at: 2026/09/18, 15:36, Port Elizabeth UCT +2
- Second migration applied at: 2026/09/18, 15:38, Port Elizabeth UCT +2
- Third migration applied at: 2026/09/18, 15:42, Port Elizabeth UCT +2
- First successful scheduled run: 2026-09-18 14:47:10.810272+00

Implemented document, automation_rule and notification
for compliance evidence and in-app deadline reminders.

Added revision to framework, requirement and corrective_action
for optimistic concurrency.

Document additions:
root_document_id, request_id, expected_bytes, upload_state,
created_at and expires_at.
uploaded_at is null until completion.
Each document row represents one immutable version.
requirement_id is mandatory for this compliance evidence flow.

Automation rule additions:
reminder_days and revision.
This implementation supports compliance deadline reminders
with an in-app notification action.

Notification additions:
entity_name, entity_id, due_date and reminder_stage.
These support record navigation and notification deduplication.
Current record permissions are checked when reading notifications.

Private Storage bucket: vision-compliance-evidence.
Files are stored in Storage; metadata remains in document.
Public table CRUD remains closed to client roles.

Existing assessments, corrective-action status functions and
audit history were preserved.

These manually applied migrations must be reconciled with
Supabase CLI migration history before future CLI migration use.

## Projects and Tasks

- Migration: 20260919000100_projects_tasks.sql
- Migration: 20260919000200_projects_tasks_api.sql
- Migration: 20260919000300_audit_module_scope.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/20, 22:09, Port Elizabeth UCT +2

Implemented project, task, task_dependency and time_entry.

Preserved the ERD entities and added operational fields for
tenant-aware foreign keys, revisions, board ordering, estimates,
timestamps and retained time-entry corrections.

RLS is enabled. Direct client table access is revoked.
Authenticated access uses controlled database functions.

Project writes are serialized per business for dependency and
time-entry consistency.

The public compliance_workspace function now delegates non-audit
operations to its preserved implementation in vision_private.
Compliance audit responses are restricted to compliance entities;
project audit responses use the new project endpoint.

Contracts and verification are recorded in docs/projects-tasks-api.md.

These migrations were applied manually and must be included when
reconciling Supabase CLI migration history.

## CRM

- Migration: 20260921000200_crm_foundation.sql
- Migration: 20260921000300_crm_api.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/21, 20:10, Port Elizabeth UCT +2

Implemented the customer and customer_interaction entities from the ERD.

CRM audit requires both crm.read and audit.read.
Operations Staff receives no CRM permission by default.

Customer retains business ownership, customer_name, contact_person,
email, phone, contract_status and is_active.

Customer implementation additions:
created_by, revision, created_at and updated_at.

Customer interaction retains customer_id, user_id, interaction_type,
notes and interaction_date.

Interaction implementation additions:
business_id for tenant constraints;
revision, created_at and updated_at;
voided_at, voided_by and void_reason for retained corrections.

Composite foreign keys prevent cross-business customer/author links.

Customer follow-up status and last interaction are computed.
They are not additional stored ERD fields.

Direct client table access is closed.
Authenticated access uses public.crm_workspace with permission,
active-status and business-isolation checks.

CRM changes write to the existing audit_log.
Existing compliance and projects APIs are retained.

Full contracts and verification are in docs/crm-api.md.

These migrations were applied manually and must be included when
reconciling Supabase CLI migration history.

## Finance

- Migration: 20260921000400_finance_foundation.sql
- Migration: 20260921000500_finance_api.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/22, 18:40, Port Elizabeth UCT +2

Implemented transaction_type and financial_transaction from the ERD.

Added invoice_line for invoice descriptions, quantities, unit prices
and database-calculated line totals.

Invoices, payments, other income and expenses are represented by
financial_transaction records and transaction_type classifications.

Added business_id and composite foreign keys for business isolation.

Added invoice_id to link payment records to invoices.

Added currency, issue_date, description, issue/void timestamps,
void_reason, revisions and creation/update timestamps.

Added request_id and retained request payloads for duplicate
creation protection. Request payloads are excluded from API responses.

Added customer/business display snapshots captured on invoice issue.

Invoice balances, payment status and overdue state are computed.

Finance writes append to the existing audit_log through the
controlled database API.

Currency is ZAR. VAT computation, refunds, credit notes and
bank/payment-provider integration are outside this implementation.

API contracts and verification:
docs/finance-api.md

These migrations were applied manually and must be included when
reconciling Supabase CLI migration history.

Finance audit requires both finance.read and audit.read.
Operations Staff receives no Finance permissions by default.

## Reports and Analytics

- Migration: 20260922000100_reports_analytics.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/22, 22:02, Port Elizabeth UCT +2

Implemented the report entity from the ERD.

The report table stores immutable JSON snapshots, filters, title,
creator, generation timestamp and idempotency information.

CSV and PDF are rendered from saved snapshots on demand.
The storage_path and scheduled_at fields remain unused/null in
this milestone.

Added controlled functions for report previews, dashboard summaries,
snapshot generation, history and export authorization.

Added reports.read, reports.generate and reports.export.

Report generation writes a CREATE audit event in the same transaction.

Direct client table access is revoked and RLS is enabled.

API contracts and verification are recorded in
docs/reports-analytics-api.md.

This migration was applied manually and must be included when
reconciling Supabase CLI migration history.

Reports also require the relevant source-module permissions.
Business-wide task reports require projects.manage.
Business-wide corrective-action reports require corrective_actions.manage.

## THE NERVE

- Migration: 20260923000100_nerve.sql
- Environment: vision-os-dev
- Applied through: Supabase SQL Editor
- Applied by: Aiden Engelbrecht
- Applied at: 2026/09/23, 20:02, Port Elizabeth UCT +2

### Implemented entities

Implemented public.ai_interaction for stored AI exchanges.

Added supporting tables:

- public.nerve_settings
- public.nerve_conversation
- vision_private.nerve_secret
- vision_private.nerve_usage

### Entity behaviour

ai_interaction records chat and briefing requests, their processing
state, saved answers and related metadata.

It supports request IDs, generation claims and completion timestamps.

The document_id and check_id associations are currently optional.
Their presence does not mean document-content analysis is implemented.

nerve_conversation groups exchanges by their owning business and user.

nerve_settings stores the business-level AI enablement setting.

nerve_secret stores the hash of the internal server secret.

nerve_usage tracks accepted daily generation attempts independently
of conversation deletion.

### Controlled access

Added public.nerve_workspace and supporting private functions.

The database derives the caller's business and user from authentication.

NERVE tables use row-level security with direct client access closed.

Controlled functions enforce:

- Active user and business checks.
- NERVE and source-module permissions.
- Conversation ownership.
- Business isolation.
- Permission and assignment scope checks.
- Duplicate request protection.
- Generation claims and leases.
- Application usage limits.

### AI provider

The current Express implementation uses Groq with:

openai/gpt-oss-120b

The provider was changed from Gemini during integration testing.

This provider change did not require a database migration.

Business facts remain in the existing source-module tables.
NERVE reads authorised summaries and records to produce explanations.

### Documentation

API contracts, token controls, limitations and verification are
documented in docs/nerve-api.md.

Role mappings are documented in docs/permissions.md.

### Migration history

This migration was applied manually and must be included when
reconciling Supabase CLI migration history.

Do not rerun it against the shared database merely because another
developer pulls the branch.