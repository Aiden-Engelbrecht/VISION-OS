# Finance API

Base path: /api/finance

Authentication:
Current Supabase Bearer token.

Business and user identity are derived on the server.

## Permissions

finance.read:
Options, records, invoice lists, detail and overview.

finance.manage:
Create, edit, issue and void.
finance.read is also required.

Finance audit additionally requires audit.read.

Business Owner and Manager receive both Finance permissions.
Operations Staff receives neither by default.

## Endpoints

GET /options
GET /transactions
GET /invoices
GET /transactions/:id

POST /invoices
PATCH /invoices/:id
POST /invoices/:id/issue

POST /payments
POST /cash
POST /transactions/:id/void

GET /overview
GET /audit

## Money and quantity

Currency: ZAR.

Amounts and unit prices are decimal strings with at most 2 decimal places.
Quantities are decimal strings with at most 3 decimal places.

Do not send JavaScript numeric amounts.

Each line total is rounded to 2 places before totals are summed.

Amounts must be positive.
Unit prices may be zero if the overall invoice total remains positive.

Maximum transaction total: 999999999999.99.
Maximum quantity: 1000000.
Maximum invoice lines: 100.

All returned money fields are strings.

## Transaction response fields

transaction_id: number
business_id: number
customer_id: number | null
branch_id: number
transaction_type_id: number
kind: invoice | payment | income | expense
category: receivable | cash_in | cash_out
recorded_by: number
reference_number: string
amount: decimal string
currency: ZAR
status: draft | issued | posted | void
issue_date: YYYY-MM-DD | null
due_date: YYYY-MM-DD | null
transaction_date: ISO timestamp
occurred_on: YYYY-MM-DD
invoice_id: number | null
description: string | null
issued_at: ISO timestamp | null
voided_at: ISO timestamp | null
void_reason: string | null
revision: number
created_at: ISO timestamp
updated_at: ISO timestamp
request_id: UUID string
customer_snapshot: object | null
business_snapshot: object | null
customer_name: string | null
branch_name: string
recorded_by_name: string | null
paid_amount: decimal string
outstanding_amount: decimal string
payment_status: draft | void | unpaid | part_paid | paid | posted
overdue: boolean

Outstanding balances are zero for drafts, void records and cash records.

Invoice payments affect computed balances but do not increment
the invoice's revision. Refresh detail after payment changes.

## Detail and mutation response

{
  transaction: Transaction,
  lines: InvoiceLine[]
}

Mutations additionally return:
replayed: boolean

InvoiceLine:
line_id: number
position: number
description: string
quantity: decimal string
unit_price: decimal string
line_total: decimal string

Cash and payment records return an empty lines array.

## Invoice create

POST /invoices

Required:
request_id
customer_id
branch_id
issue_date
due_date
lines

Optional:
description

Line:
description, quantity, unit_price

Returns 201 for a new draft.
Returns 200 with replayed=true for a repeated identical request.

## Invoice edit

PATCH /invoices/:id

Required:
expected_revision
customer_id
branch_id
issue_date
due_date
lines

Optional:
description

This replaces the complete editable draft.
Omitted description becomes null.
Existing line IDs are replaced.

Only drafts may be edited.
Returns 200.
Stale revision returns 409.

## Issue

POST /invoices/:id/issue

Body:
{ expected_revision: number }

Only drafts may be issued.
The issue date cannot be in the future.
Customer and branch must be active.

Issuing captures customer name/contact and business/branch names.
Issued invoice contents cannot be edited through this API.

Returns 200.

## Payments

POST /payments

Required:
request_id
invoice_id
amount
occurred_on

Optional:
description

Only issued invoices accept payments.
Amount cannot exceed the current outstanding balance.
Payment date cannot precede the invoice issue date.
Payment date cannot be in the future.

Customer and branch are inherited from the invoice.
An archived customer can still settle an existing issued invoice.

Returns 201, or 200 for an identical replay.

## Other income and expenses

POST /cash

Required:
request_id
kind: income | expense
branch_id
amount
occurred_on

Optional:
customer_id
description

Omit customer_id when no customer is linked.
Do not send customer_id:null.

Branch and any selected customer must be active.

Returns 201, or 200 for an identical replay.

Invoice receipts must use /payments.
Do not also record them as income.

## Duplicate protection

Create requests require a UUID request_id.

Generate one ID for an intended creation.
Preserve both that ID and the exact submitted body for retries.

Same business + same request ID + same body:
returns the existing record with replayed=true.

Same business + same request ID + different body:
409.

A replay returns the record's current state, which may have changed
since creation.

Do not generate a new ID merely because a request timed out.
Do not automatically retry issue/edit/void after uncertain failures;
read the current record first.

## Voiding

POST /transactions/:id/void

Body:
{
  expected_revision: number,
  reason: string
}

Reason required, maximum 500 characters.

An invoice with valid recorded payments cannot be voided.
Incorrect payments must be voided first.

Voiding a payment restores the invoice's unpaid balance.
Voiding income/expenses removes them from corrected cash summaries.

Voiding is a record correction, not an actual bank refund.
Voided records remain readable.
There is no physical-delete or unvoid endpoint.

Returns 200.

## Lists

GET /transactions
GET /invoices

Filters:
q
status: draft | issued | posted | void
payment_status: unpaid | part_paid | paid
overdue: true | false | all
customer_id
branch_id
invoice_id
from_date
to_date
limit: 1..100, default 25
offset: 0..1000000, default 0

GET /transactions additionally accepts:
kind: invoice | payment | income | expense

Omit unused filters.
Do not pass kind to /invoices.

Dates filter occurred_on using South African calendar dates.
For issued invoices, occurred_on is the invoice issue date.
For drafts, it is the creation date.
Due-date status is filtered with overdue.

Results sort transaction_date descending, then transaction_id descending.

Response:
{
  transactions: Transaction[],
  pagination: { limit, offset, total }
}

Voided records are included unless status is filtered.

## Options

GET /options?q=...&limit=25&offset=0

Returns:
currency
today
customers: active customer IDs, names and emails
pagination: customer pagination
branches: active branch IDs and names

Use the options endpoint for customer selection.
Do not assume the first page contains every customer.

## Overview

GET /overview?from_date=YYYY-MM-DD&to_date=YYYY-MM-DD

Defaults to the current month through today.
Maximum range: 367 inclusive days.
Dates cannot extend beyond today.

Response:
business_id
currency
from_date
to_date
cash.cash_in
cash.cash_out
cash.net_cash_movement
receivables_now.outstanding
receivables_now.overdue
receivables_now.open_invoice_count
as_of

Cash totals cover the chosen period.
Receivables are current balances across all issued invoices,
independent of the selected cash period.

Invoice issuance does not count as cash received.
Valid invoice payments and other income count as cash in.
Valid expenses count as cash out.
Voided entries do not count.

Net movement is not a bank balance or a forecast.

## Audit

GET /audit?id=TRANSACTION_ID&limit=25&offset=0

id is optional.

Returns:
{
  events: AuditEvent[],
  pagination: { limit, offset, total }
}

Only this business's financial_transaction events are returned.
audit_log_id is a string.

## Errors

{ error: string }

400: invalid input
401: authentication required/rejected
403: inactive account/business or missing permission
404: missing or foreign-business record
409: stale revision, invalid transition, overpayment or request-ID conflict
502: unexpected database/upstream failure

## Frontend requirements

Use finance.read for navigation.
Use finance.manage for mutation controls.
Use audit.read as well for Finance audit.

Use strings for money inputs and validated money responses.
Use returned database totals as authoritative.

Keep request IDs stable for creation retries.
Use latest revisions for edit/issue/void.

Reload invoice balances and overview after payment/void operations.
Hide draft editing after issuing.
Retain access to voided history.

Handle empty, loading, validation, access, conflict and outage states.
Reset pagination after filters change.

## Verification

Record actual outcomes:

- Backend build: PASS
- Security grants/RLS: PASS
- Owner flow: PASS
- Manager flow: PASS
- Staff denial: PASS
- Draft creation/edit: PASS
- Invoice issuing: PASS
- Decimal rounding: PASS
- Duplicate create protection: PASS
- Partial/full payment: PASS
- Overpayment rejection: PASS
- Simultaneous payments: PASS
- Voiding: PASS
- Overdue: PASS
- Archived customer settlement: PASS
- Search/pagination: PASS
- Overview calculations: PASS
- Audit: PASS
- Business isolation: PASS
- Inactive user/business: PASS
- Unauthenticated request: PASS
- Outage/recovery: PASS
- Existing module regression: PASS