# Compliance assessments frontend

## Implemented

- View assessments action on each requirement.
- Requirement assessment history panel.
- Manual assessment form.
- Latest recorded assessment summary on the first history page.
- Assessment history pagination: ten records per page.
- Loading, empty, success and error states.

## API integration

GET /api/compliance/requirements/:requirementId/checks
POST /api/compliance/requirements/:requirementId/checks

Requests include the signed-in user's Supabase access token.

The frontend submits only compliance_status and findings.
The backend determines business ownership, assessor, time and score.

## Permissions

- compliance.checks.read: view assessment history.
- compliance.checks.run: record assessments.

Users also need access to the framework screens to reach these controls.

Permissions are enforced by Express and database functions.
Frontend visibility is not an access-control boundary.

## Assessment rules

- Compliant: 100.
- Partially compliant: 50.
- Non-compliant: 0.
- No assessment history: Not assessed, not an automatic zero.
- Scores are internal indicators, not certification scores.
- Every submission creates a new historical record.
- Existing assessments cannot be edited or deleted through this UI.
- Inactive frameworks permit history reads but block new assessments.

## Behaviour and limitations

- Assessor is displayed using the application user ID returned by the API.
- Assessment times are displayed in the browser's local time zone.
- Latest assessment summary appears only on the first history page.
- History refresh returns to the first page.
- Offset pagination can shift if other users add assessments between requests.
- An uncertain write response blocks resubmission in the open form.
- Users must check refreshed history before repeating an uncertain submission.
- There is no automatic retry of assessment creation.
- No automatic evidence assessment or AI scoring.
- No framework-wide aggregate score.
- No corrective-action screen in this milestone.

## Verification

Record actual results.

- Production build: Passed
- Lint: Passed
- Owner read and create: Passed
- Manager read and create: Passed
- Staff visibility and access: Passed
- Empty history: Passed
- All three status and score outcomes: Passed
- History persistence and ordering: Passed
- Validation: Passed
- Cancel: Passed
- Inactive framework: Passed
- Framework deactivated while form is open: Passed
- Backend outage and recovery: Passed
- Business isolation: Passed
- Pagination: Not tested

Tested by: Taytum Von Buchenroder
Tested at: 22:32