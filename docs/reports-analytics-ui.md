# Reports and Analytics frontend

## Implemented

- Reports navigation controlled by reports.read.
- Business analytics summaries.
- State/type distribution charts.
- Monthly record charts.
- Cash-in and cash-out chart selection.
- Report template selection.
- Search, exact status/type filters and date filters.
- Live report previews.
- Preview pagination.
- Saved snapshot generation.
- Pending generation recovery.
- Private report history.
- Saved snapshot viewing and pagination.
- CSV and PDF downloads.
- Loading, empty, validation and error states.
- Responsive layouts.

## API

Uses /api/reports:

- GET /catalog
- GET /dashboard
- GET /preview
- POST /
- GET /history
- GET /:id
- GET /:id/export?format=csv
- GET /:id/export?format=pdf

The frontend validates JSON responses with Zod.

## Permissions

- reports.read controls Reports access.
- reports.generate controls generation.
- reports.export controls download buttons.

The server additionally checks source-module permissions,
business membership and active account/business state.

Saved report history is private to the report creator.

## Data interpretation

Summaries cover all matching records, not just the current page.

Each report uses the date field returned by the backend.

Date filters do not reconstruct historical invoice balances.

Cash movement is not a bank balance or forecast.

Compliance assessments are internal recorded assessments,
not certification.

Monthly charts display months containing records.

Money remains a decimal string in API data.
Numeric conversion is used for display and chart widths only.

## Snapshots and downloads

Saved reports are immutable snapshots.

Changes to source records appear in new previews but do not
modify existing saved reports.

CSV and PDF downloads contain the entire saved snapshot.

The API checks current authorization when exporting.

## Generation recovery

The pending generation body and request ID are stored in
sessionStorage, scoped by business ID and current user ID.

The pending request survives refresh within the browser tab.

No access tokens or report snapshots are stored by this feature.

A retry uses the same request ID.

Users are instructed to check saved history before discarding
a pending request and starting another generation.

Pending request recovery is not offline data synchronization.

## Verification

Record actual results before merging.

- Lint: Passed
- Production build: Passed
- Owner flow: Passed
- Manager flow: Passed
- Staff navigation: Passed
- Source-module permissions: Passed
- Generation permission: Passed
- Export permission: Passed
- Analytics summaries: Passed
- State/type charts: Passed
- Monthly charts: Passed
- Cash chart selection: Passed
- All eight previews: Passed
- Search: Passed
- Status/type filters: Passed
- Date filters: Passed
- Empty states: Passed
- Preview pagination: Not Tested
- Saved report generation: Passed
- Generation retry: Passed
- Refresh with pending request: Passed
- Snapshot immutability: Passed
- Saved snapshot pagination: Not Tested
- Private report history: Passed
- History pagination: Not Tested
- CSV: Passed
- PDF: Passed
- Business isolation: Passed
- Report-owner isolation: Passed
- Inactive access: Passed
- Backend outage and recovery: Passed