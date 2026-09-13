# Manual compliance assessments API

## Purpose

Record manual assessments against compliance requirements and retain
assessment history.

This implements the compliance_check entity from the current ERD.

## Assessment rules

- compliant: score 100.
- partially_compliant: score 50.
- non_compliant: score 0.
- Scores are VISION-OS internal progress indicators.
- Scores are not an external framework's official scoring methodology.
- No history means Not assessed; it does not imply a zero score.
- Findings are required and must contain 1–10000 characters after trimming.
- The server determines performed_by and performed_at.
- A new submission creates a new history record.
- The application provides no assessment update or delete endpoint.
- Inactive frameworks permit history reads but block new assessments.

## Permissions

- compliance.checks.read: read assessment history.
- compliance.checks.run: record manual assessments.

Business Owner and Manager receive both permissions.
Operations Staff receives neither in this milestone.

## Record an assessment

POST /api/compliance/requirements/:requirementId/checks

Bearer authentication required.

Request:

{
  "compliance_status": "partially_compliant",
  "findings": "Procedure exists, but acknowledgement is incomplete."
}

Success: 201

Response:

{
  "check": {
    "check_id": 1,
    "requirement_id": 1,
    "performed_by": 1,
    "performed_at": "server-generated timestamp",
    "compliance_status": "partially_compliant",
    "compliance_score": 50,
    "findings": "Procedure exists, but acknowledgement is incomplete."
  }
}

Example IDs are illustrative.

The API rejects unknown fields, including business_id, performed_by,
performed_at and compliance_score.

## Read history

GET /api/compliance/requirements/:requirementId/checks?limit=25&offset=0

Success: 200

Response contains:
- requirement_id
- checks: assessment records, newest first
- pagination: limit, offset, total

Default limit: 25.
Allowed limit: 1–100.
Allowed offset: 0–1000000.

Ordering:
performed_at descending, then check_id descending.

The first record at offset 0 is the newest assessment.
An empty checks array with total 0 means no assessment has been recorded.

Offset pagination is not a frozen snapshot; new assessments added
between page requests can shift page boundaries.

## Errors

- 400: invalid input or unexpected fields.
- 401: missing or rejected authentication.
- 403: missing permission, incomplete onboarding or inactive access.
- 404: requirement does not exist in the caller's business.
- 409: framework is inactive.
- 500/503: backend or database service error.

## Security

RLS is enabled on compliance_check.
Direct application table access remains closed.

Controlled database functions enforce application permissions and
business ownership using the caller's Supabase identity.

The functions derive the assessor and business from the authenticated
account. They do not accept client-selected identities.

Cross-business links are prevented through the controlled write path.
Privileged database administrators remain responsible for manual edits.

## Current limitations

- Manual assessments only.
- No AI or automatic evidence assessment.
- No framework-wide aggregate score.
- No not-applicable assessment state.
- No evidence attachment workflow in this milestone.
- No corrective actions or notifications yet.
- No separate audit_log events implemented here.
- POST is not idempotent; repeated submissions create repeated records.
- After an uncertain write response, inspect history before retrying.
- Existing history is preserved, but this is not a tamper-proof audit log.

## Verification

Record actual results.

- Backend typecheck: PASS
- Backend build: PASS
- Empty history: PASS
- All three status/score mappings: PASS
- Automatic assessor and time: PASS
- History ordering: PASS
- Pagination: PASS
- Invalid input and identity/score overrides: PASS
- Unauthenticated access: PASS
- Manager access: PASS
- Staff API access: PASS
- Staff direct RPC access: PASS
- Cross-business GET and POST: PASS
- Inactive user: PASS
- Inactive business: PASS
- Inactive framework: PASS
- Database record verification: PASS

Tested by: Aiden Engelbrecht
Tested at: 19:58pm