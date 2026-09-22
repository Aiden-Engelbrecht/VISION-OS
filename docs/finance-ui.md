# Finance frontend

## Scope

Implemented:

- Finance navigation controlled by finance.read.
- Invoice draft creation with customer and branch selection.
- Invoice line items.
- Full draft editing with expected_revision.
- Invoice issuing with confirmation.
- Partial and full invoice payment recording.
- Other income and expense recording.
- Voiding with a required reason.
- Transaction detail and payment history.
- Search, filters and pagination.
- Cash movement summaries.
- Current outstanding and overdue receivables.
- Finance audit history.
- Loading, empty, validation, permission and network error states.

## Permissions

- finance.read: Finance navigation and reads.
- finance.manage: creation, editing, issuing, payments and voiding.
- audit.read: Finance audit history, alongside finance.read.

The database and Express API enforce authorization and business
isolation. Frontend permission checks control presentation only.

## Money and dates

- Currency is ZAR.
- Money is sent and received as decimal strings.
- PostgreSQL calculates invoice totals and payment balances.
- Browser numeric conversion is used only for display and
  presentation decisions.
- Business dates use Africa/Johannesburg.
- Invoice drafts do not count as receivables.
- Issued invoices do not count as cash received.
- Posted payments, income and expenses determine cash movement.
- Receivables are current snapshots, independent of the cash
  period filter.

## Write handling

- Creation forms retain one request_id while mounted.
- Draft updates, issue and void actions send expected_revision.
- Duplicate submission is blocked while a request is pending.
- Validation errors can be corrected in the same form.
- Other write failures require closing and reloading records
  before another attempt.
- Users must check saved records after an uncertain write result.

## Limits

- No bank or card payment processing.
- No VAT calculation engine.
- No credit notes or refund processing.
- Voiding corrects erroneous records and preserves their history.
- Cash movement is not a bank balance or forecast.
- PDF invoice generation and email delivery are not included.

## Verification

Record actual results before merging.

- Production build: Passed
- Lint: Passed
- Owner flow: Passed
- Manager flow: Passed
- Staff access: Passed
- Business isolation: Passed
- Draft create and edit: Passed
- Revision conflict: Passed
- Issue invoice: Passed
- Partial payment: Passed
- Full payment: Passed
- Overpayment rejection: Passed
- Income and expense: Passed
- Cash summary: Passed
- Voiding and retained history: Passed
- Validation: Passed
- Inactive records: Not Tested
- Transaction search and filters: Passed
- Transaction pagination: Not Tested
- Customer pagination: Not Tested
- Payment history pagination: Not Tested
- Audit pagination: Not Tested
- API outage and recovery: Passed
