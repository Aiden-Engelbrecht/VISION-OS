# Compliance frameworks frontend

## Implemented screens

- Business framework list with pagination.
- Create framework form.
- Framework detail with paginated requirements.
- Add requirement form.

## Backend integration

- GET /api/compliance/frameworks
- POST /api/compliance/frameworks
- GET /api/compliance/frameworks/:frameworkId
- POST /api/compliance/frameworks/:frameworkId/requirements

Requests use the signed-in user's Supabase access token.
The frontend does not supply a business ID when creating records.

## Permissions

- compliance.frameworks.read:
  Shows the compliance navigation and permits reading screens.

- compliance.frameworks.manage:
  Shows framework and requirement creation controls.

Express and database functions enforce permissions and business isolation.
Frontend visibility is not an access-control boundary.

## Behaviour

- Loading, empty and error states.
- Framework and requirement pagination: ten records per page.
- Submission controls disabled while saving.
- No automatic retry of creation requests.
- Inactive frameworks remain readable.
- Adding requirements to inactive frameworks is unavailable.
- Obsolete read requests are cancelled when screens change.

## Current limits

- No framework catalogue or template adoption yet.
- No framework or requirement editing or deletion.
- No compliance checks, scores, evidence uploads or corrective actions.
- Review frequency is descriptive; reminders are not scheduled.
- Navigation uses the existing workspace state.
- Reloading the browser returns to the workspace's default view.

## Verification

Record actual results before merging.

- Production build: Passed
- Lint: Passed
- Owner creation and read flow: Passed
- Manager creation and read flow: Passed
- Staff navigation and access: Passed
- Business isolation: Passed
- Inactive framework: Passed
- Validation: Passed
- Backend outage and recovery: Passed
- Framework pagination: Not tested - More than ten frameworks are needed to test Next and Previous.
- Requirement pagination: Not tested - More than ten requirements in one framework are needed to test Next and Previous.

Tested by: Taytum Von Buchenroder
Tested at: 23:48
