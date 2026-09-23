# VISION-OS Permissions

## Current implemented permission

| Permission | Business Owner | Manager | Operations Staff |
|---|---|---|---|
| users.read | Allowed | Allowed | Denied |
| compliance.frameworks.read | List frameworks and view their details and requirements | Yes | Yes | No |
| compliance.frameworks.manage | Create frameworks and add requirements | Yes | Yes | No |
| compliance.checks.read | Read compliance assessment history | Yes | Yes | No |
| compliance.checks.run | Record manual compliance assessments | Yes | Yes | No |
| corrective_actions.read | Read actions; scope depends on manage permission | Yes | Yes | Yes, assigned only |
| corrective_actions.manage | Create/manage business actions and reopen completed actions | Yes | Yes | No |
| corrective_actions.update_assigned | Update assigned actions without reopening completed actions | No; covered by manage | No; covered by manage | Yes |
| audit.read | Read the business audit trail | Yes | Yes | No |
| compliance.documents.read | Yes | Yes | No |
| compliance.documents.manage | Yes | Yes | No |
| compliance.reminders.manage | Yes | Yes | No |
| notifications.read | Own accessible inbox | Own accessible inbox | Own accessible action notifications |
| `projects.read` | All business projects and tasks | All business projects and tasks | Assigned tasks and their containing projects; budgets hidden |
| `projects.manage` | Yes | Yes | No |
| `tasks.update_assigned` | Yes | Yes | Update assigned unfinished tasks; cannot reopen or cancel |
| `time.read` | All business time entries | All business time entries | Own time entries only |
| `time.write` | Record own time; stop or void business members' entries | Record own time; stop or void business members' entries | Record, stop and void own permitted entries |
| crm.read | Read customer profiles, interaction history and CRM overview | Business Owner, Manager |
| crm.manage | Create/update customers and create/edit/void interactions | Business Owner, Manager |
| finance.read | Read invoices, money records and Finance summaries | Business Owner, Manager |
| finance.manage | Create, edit drafts, issue and void Finance records | Business Owner, Manager |
| reports.read | View business-wide analytics and own accessible saved reports | Business Owner, Manager |
| reports.generate | Generate report snapshots | Business Owner, Manager |
| reports.export | Export own accessible snapshots as CSV or PDF | Business Owner, Manager |
| nerve.read | Yes | Yes | Yes |
| nerve.chat | Yes | Yes | Yes |
| nerve.insights | Yes | Yes | No |
| nerve.manage | Yes | No | No |

### Permission behaviour

- nerve.read permits access to NERVE's business pulse and read operations.
- nerve.chat permits personal conversations and chat generation.
- nerve.insights permits generated business briefings.
- nerve.manage permits enabling or disabling AI processing for the business.

### Source access

NERVE permissions do not replace existing module permissions.

The caller must also have access to the underlying source module.

Task and corrective-action records remain restricted to the caller's
authorised assignment scope unless management permissions allow
broader access.

An unavailable module must not be represented as having zero records.

### Conversation ownership

Conversations belong to their creator within their business.

Business Owner status does not grant access to another user's
private NERVE conversations through the current endpoints.

Another user's or business's conversation returns 404.

### Access changes

The database checks active user and business status.

Conversation access uses a scope fingerprint based on permissions
and relevant assignments.

A changed scope can invalidate access to an existing conversation.
The caller must then start a new conversation.

### Internal server operations

Generation claims and answer completion require the internal server
secret as well as the caller's authenticated context.

The internal secret does not bypass permissions or business isolation.

Direct client access to NERVE tables remains closed.

users.read allows viewing application users within the caller's
own business, including inactive members.

It does not allow inviting users, changing roles, editing profiles
or deactivating accounts.

## Enforcement

Endpoint: GET /api/businesses/members
Database function: public.get_business_members(integer, integer)

The database verifies:

- Authenticated identity.
- Existing application user.
- Active application user.
- Active business.
- users.read through user_role and role_permission.
- Business ownership of returned records.

The caller cannot supply a business ID.

Results are paginated with a default limit of 25 and maximum of 100.

Direct table access remains closed. Calling the database function
directly still requires the same permission.

Permissions are additive across assigned roles.
An account with both Manager and Operations Staff roles retains
users.read through Manager.

Frontend visibility is not an authorisation boundary.

## Verification

- Owner request returned 200: PASS
- Manager request returned 200: PASS
- Operations Staff request returned 403: PASS
- Direct RPC as Operations Staff returned 403: PASS
- Missing token returned 401: PASS
- Invalid pagination returned 400: PASS
- Business selector was rejected: PASS
- Second business saw only its own users: PASS
- Inactive caller returned 403: PASS
- Inactive business returned 403: PASS
- Test roles and active statuses restored: DONE

## Remaining work

Additional permissions will be implemented alongside their operations.
User invitations and role-management endpoints are not implemented yet.