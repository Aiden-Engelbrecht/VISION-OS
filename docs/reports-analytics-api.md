# Reports and Analytics API

All endpoints require the current user's Supabase bearer token.
Business and user identity are derived in PostgreSQL.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | /catalog | Available report templates |
| GET | /dashboard | Permitted module summaries and monthly data |
| GET | /preview | Filtered live report with pagination |
| POST | / | Generate an immutable snapshot |
| GET | /history | Current user's accessible saved reports |
| GET | /:id | Read an accessible saved report |
| GET | /:id/export?format=csv | Download saved rows as CSV |
| GET | /:id/export?format=pdf | Download saved report as PDF |

## Report types

- invoices
- cash
- projects
- tasks
- compliance
- actions
- customers
- interactions

## Permissions

All operations require reports.read and active user/business records.

Generation additionally requires reports.generate.

Exports additionally require reports.export.

Source module permissions are checked for previews, dashboard data,
generation, saved report reads and exports.

Tasks additionally require projects.manage.

Corrective-action reports additionally require corrective_actions.manage.

The extra management checks prevent business-wide reports from
bypassing assigned-record restrictions.

Business Owner and Manager receive all three new report permissions.
Operations Staff receive none.

Saved reports are private to their creator.

## Preview query

Required:

- report_type

Optional:

- from_date
- to_date
- q
- status
- limit
- offset

Date filters require both dates.
Maximum inclusive span: 367 days.
Undated records are excluded when a date range is used.

Search is a case-insensitive literal substring of the selected
report-row JSON, including field labels and values.

Status compares against:

- invoices: draft / issued / void
- cash: payment / income / expense
- projects: recorded project status
- tasks: recorded task status
- compliance: latest assessment status or not_assessed
- actions: recorded corrective-action status
- customers: active / inactive
- interactions: recorded interaction type

Unknown status values return an empty result.

Rows are ordered by report date descending, then record ID descending.
Undated records appear last.

## Preview response

- report_type
- filters
- as_of
- date_basis
- columns
- summary
- monthly
- rows
- pagination

Summary totals cover the entire filtered result, not only the page.

Monthly data uses YYYY-MM buckets and includes only months with data.
Money is returned as decimal strings.

## Generation body

Required:

- report_type
- title
- request_id

Optional:

- from_date
- to_date
- q
- status

A new generation returns 201.

Replaying the exact input with the same request_id returns 200,
replayed: true and the original report.

Reusing a request_id with different input returns 409.

## Snapshot behaviour

Saved report data is immutable through this API.

Preview data remains live.

The stored snapshot includes the business name, columns, rows,
summary, filters, monthly series and generation-time metadata.

output_format is json because the canonical snapshot is JSON.

CSV and PDF are rendered on demand from that snapshot.
storage_path and scheduled_at remain null in this milestone.

Changing source data does not change an existing saved report.

Current permissions are checked again before saved data is returned.

## Metric definitions

Cash includes only posted payments, income and expenses.
Issued invoices are not counted as cash received.
Voided cash records are excluded.

Invoice balances are the values at snapshot generation time.
Filtering invoice dates does not reconstruct past balances.

Project reports include stored projects.
Task reports exclude archived tasks.
Completed and cancelled tasks are not overdue.

Compliance reports use the latest assessment by performed_at,
then check_id.
Unassessed requirements remain unassessed.
Inactive frameworks do not contribute overdue requirements.

Interaction reports exclude voided interactions.

## Limits

- Preview limit: 1 to 100.
- Preview/history offset: 0 to 1,000,000.
- Snapshot: at most 1,000 matching rows.
- Snapshot JSON: at most 2 MiB.
- Generation: 50 new snapshots per user/business per UTC day.
- PDF output: at most 16 MiB.
- HTTP rate limits also apply.

Oversized snapshots are rejected rather than truncated.

## Exports

CSV uses UTF-8, quoted fields and CRLF rows.
Formula-like cell values are prefixed for spreadsheet safety.

PDF uses REPORT_FONT_PATH configured on the API server.

Content-Disposition uses a server-generated filename.

Responses use Cache-Control: no-store.

## Errors

- 400: invalid input.
- 401: missing/invalid session.
- 403: inactive access or insufficient permissions.
- 404: report unavailable to the caller.
- 409: request conflict or snapshot size/row limit.
- 429: rate or daily generation limit.
- 502: service/database/rendering failure.
- 503: PDF font is not configured.

## Scope limits

This milestone uses fixed report templates.
It does not execute arbitrary user-supplied SQL.

It does not implement scheduled delivery, shared report publishing,
email delivery, financial forecasting or inventory reporting.

The report table preserves fields for future delivery integration.

## Verification

Record actual results.

- API build: PASS
- Database security: PASS
- Owner access: PASS
- Manager access: PASS
- Staff denial: PASS
- All eight previews: PASS
- Dashboard: PASS
- Date filters: PASS
- Search and status filters: PASS
- Pagination: PASS
- Full-result summaries: PASS
- Saved snapshot: PASS
- Idempotent generation: PASS
- Snapshot immutability: PASS
- CSV: PASS
- PDF: PASS
- Business isolation: PASS
- Report-owner isolation: PASS
- Revoked permissions: PASS
- Inactive caller: PASS
- Inactive business: Not Tested
- Generation audit: PASS
- Error recovery: PASS
- Existing module regression: Not Tested