# Compliance Frameworks API

## Scope

Supports manually entered, business-specific frameworks and requirements.

No official framework catalogue, compliance scoring, evidence uploads,
editing, deletion or reminder scheduling is implemented in this milestone.

## ERD entities

- compliance_framework
- compliance_requirement

Table and field names follow the current ERD.

## Field rules

Framework:
- framework_name: required, maximum 200 characters.
- authority: optional, maximum 200 characters.
- description: optional, maximum 10000 characters.
- is_active: defaults to true.
- business_id: derived from the authenticated application user.

Requirement:
- requirement_title: required, maximum 200 characters.
- description: optional, maximum 10000 characters.
- frequency: optional text, maximum 50 characters.
- next_due_date: optional calendar date from 1900-01-01 to 9999-12-31.
- priority: low, medium, high or critical; API default medium.
- framework_id: supplied in the endpoint path and checked for business ownership.

Frequency is descriptive in this version. It does not create schedules.
Duplicate framework names and requirement titles are permitted.
Foreign keys restrict deletion.

## Permissions

| Permission | Business Owner | Manager | Operations Staff |
|---|---|---|---|
| compliance.frameworks.read | Yes | Yes | No |
| compliance.frameworks.manage | Yes | Yes | No |

Permissions are evaluated from current database assignments.
Users and businesses must be active.

## Endpoints

GET /api/compliance/frameworks
- Query: limit (default 25, maximum 100), offset (default 0).
- Response: frameworks, pagination.

POST /api/compliance/frameworks
- Body: framework_name, authority?, description?.
- Response: framework.
- Success: 201.

GET /api/compliance/frameworks/:id
- Query: limit, offset for requirements.
- Response: framework, requirements, pagination.

POST /api/compliance/frameworks/:id/requirements
- Body: requirement_title, description?, frequency?,
  next_due_date?, priority?.
- Response: requirement.
- Success: 201.

GET success responses use HTTP 200.
The maximum offset is 1000000.
Unknown query and body fields are rejected.

## Security

- Express validates the login token.
- Database functions independently enforce permissions and business scope.
- Callers cannot choose business_id.
- Requirements inherit business ownership through their framework.
- Other businesses' framework IDs return 404.
- Direct client table access remains closed.
- The internal permission helper is not executable by client roles.
- Public RPCs require authenticated execution.
- Inactive frameworks can be read but cannot receive new requirements.
- Frontend visibility does not replace backend authorisation.

## Limitations

- POST requests are not idempotent; repeating a successful request may
  create another record.
- Audit logging for compliance mutations remains to be implemented.
- Permission and active-status changes affect subsequent requests.
- Frontend implementation follows backend verification.

## Verification

- Backend typecheck and build: PASS
- Owner list/create/detail/add requirement: PASS
- Manager list/create/detail/add requirement: PASS
- Staff denied on all four operations: PASS
- Direct RPC as Staff denied: PASS
- Missing token rejected: PASS
- Invalid fields/date/priority rejected: PASS
- Pagination validated: PASS
- Cross-business list isolation verified: PASS
- Cross-business detail and requirement creation rejected: PASS
- Inactive caller/business denied: PASS
- Inactive framework requirement creation rejected: PASS
- Failed requests created no records: PASS
- Test roles and active statuses restored: DONE