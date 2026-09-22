import {
  useEffect,
  useRef,
  useState,
} from 'react';

import type { z } from 'zod';

import {
  FinanceError,
  auditSchema,
  detailSchema,
  financeDate,
  financeMoney,
  financePath,
  financeRequest,
  financeText,
  financeToday,
  optionsSchema,
  overviewSchema,
  transactionsSchema,
} from '../../lib/financeApi';

import type {
  FinanceDetail,
  FinancePagination,
  FinanceTransaction,
} from '../../lib/financeApi';

import './finance.css';

type Props = {
  businessId: number;
  permissions: string[];
};

type QueryState<T> =
  | { kind: 'loading'; key: string }
  | { kind: 'error'; key: string; message: string }
  | { kind: 'ready'; key: string; data: T };

function useFinanceQuery<T>(
  path: string,
  schema: z.ZodType<T>,
  version = 0,
) {
  const [attempt, setAttempt] = useState(0);
  const key = `${path}:${version}:${attempt}`;

  const [state, setState] = useState<QueryState<T>>({
    kind: 'loading',
    key,
  });

  useEffect(() => {
    const controller = new AbortController();

    financeRequest(path, schema, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', key, data });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          key,
          message:
            error instanceof Error
              ? error.message
              : 'Could not load Finance.',
        });
      });

    return () => controller.abort();
  }, [path, schema, key]);

  const current: QueryState<T> =
    state.key === key
      ? state
      : { kind: 'loading', key };

  return {
    state: current,
    reload: () => setAttempt((value) => value + 1),
  };
}

function useFinanceMutation() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [blocked, setBlocked] = useState(false);

  async function run(
    operation: () => Promise<unknown>,
    onSuccess: () => void,
  ) {
    if (lock.current || blocked) return;

    lock.current = true;
    setBusy(true);
    setMessage('');

    try {
      await operation();
    } catch (error: unknown) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'The operation failed.',
      );

      // Validation errors may be corrected in the same form.
      // Other failures require reloading current records first.
      setBlocked(
        !(error instanceof FinanceError && error.status === 400),
      );

      return;
    } finally {
      lock.current = false;
      setBusy(false);
    }

    onSuccess();
  }

  return { busy, message, blocked, run };
}

function QueryNotice({
  state,
  retry,
}: {
  state: { kind: string; message?: string };
  retry: () => void;
}) {
  if (state.kind === 'loading') {
    return <p role="status">Loading Finance…</p>;
  }

  if (state.kind === 'error') {
    return (
      <div>
        <p className="error" role="alert">
          {state.message}
        </p>
        <button
          type="button"
          className="secondary"
          onClick={retry}
        >
          Try again
        </button>
      </div>
    );
  }

  return null;
}

function MutationNotice({
  message,
  blocked,
}: {
  message: string;
  blocked: boolean;
}) {
  if (!message) return null;

  return (
    <div className="error" role="alert">
      <p>{message}</p>

      {blocked && (
        <p>
          Close this form and refresh the records before trying
          again. The previous request might have been saved.
          Check the invoice, payment history or transaction list
          first.
        </p>
      )}
    </div>
  );
}

function Pagination({
  pagination,
  onChange,
}: {
  pagination: FinancePagination;
  onChange: (offset: number) => void;
}) {
  const { total, offset, limit } = pagination;

  return (
    <div className="fin-pagination">
      <p className="muted">
        {total === 0
          ? 'No records'
          : `${offset + 1}–${Math.min(
              offset + limit,
              total,
            )} of ${total}`}
      </p>

      <div className="fin-actions">
        <button
          type="button"
          className="secondary"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          Previous
        </button>

        <button
          type="button"
          className="secondary"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function CustomerPicker({
  value,
  onChange,
}: {
  value: { id: number; name: string } | null;
  onChange: (
    value: { id: number; name: string } | null,
  ) => void;
}) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);

  const result = useFinanceQuery(
    financePath('/options', {
      q: query,
      limit: 10,
      offset,
    }),
    optionsSchema,
  );

  return (
    <fieldset className="fin-customer-picker">
      <legend>Customer</legend>

      {value && (
        <p>
          Selected: <strong>{value.name}</strong>{' '}
          <button
            type="button"
            className="secondary"
            onClick={() => onChange(null)}
          >
            Clear selection
          </button>
        </p>
      )}

      <label>
        Search active customers
        <input
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      <button
        type="button"
        className="secondary"
        onClick={() => {
          setQuery(search.trim());
          setOffset(0);
        }}
      >
        Search customers
      </button>

      <QueryNotice
        state={result.state}
        retry={result.reload}
      />

      {result.state.kind === 'ready' && (
        <>
          {result.state.data.customers.length === 0 ? (
            <p className="muted">No active customers found.</p>
          ) : (
            <ul className="fin-customer-list">
              {result.state.data.customers.map((customer) => (
                <li key={customer.customer_id}>
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={
                      value?.id === customer.customer_id
                    }
                    onClick={() =>
                      onChange({
                        id: customer.customer_id,
                        name: customer.customer_name,
                      })
                    }
                  >
                    {customer.customer_name}
                    {customer.email
                      ? ` — ${customer.email}`
                      : ''}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Pagination
            pagination={result.state.data.pagination}
            onChange={setOffset}
          />
        </>
      )}
    </fieldset>
  );
}

type DraftLine = {
  key: string;
  description: string;
  quantity: string;
  unit_price: string;
};

function newLine(): DraftLine {
  return {
    key: crypto.randomUUID(),
    description: '',
    quantity: '1',
    unit_price: '',
  };
}

function InvoiceForm({
  initial,
  onClose,
  onSaved,
}: {
  initial?: FinanceDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const invoice = initial?.transaction;
  const options = useFinanceQuery('/options', optionsSchema);
  const mutation = useFinanceMutation();

  const [requestId] = useState(() => crypto.randomUUID());

  const [customer, setCustomer] = useState<{
    id: number;
    name: string;
  } | null>(() =>
    invoice?.customer_id
      ? {
          id: invoice.customer_id,
          name: invoice.customer_name ?? 'Selected customer',
        }
      : null,
  );

  const [lines, setLines] = useState<DraftLine[]>(() =>
    initial
      ? initial.lines.map((line) => ({
          key: crypto.randomUUID(),
          description: line.description,
          quantity: line.quantity,
          unit_price: line.unit_price,
        }))
      : [newLine()],
  );

  const [localError, setLocalError] = useState('');

  function updateLine(
    index: number,
    field: 'description' | 'quantity' | 'unit_price',
    value: string,
  ) {
    setLines((previous) =>
      previous.map((line, position) =>
        position === index
          ? { ...line, [field]: value }
          : line,
      ),
    );
  }

  return (
    <section className="fin-card">
      <h2>{invoice ? 'Edit invoice draft' : 'Create invoice draft'}</h2>

      <QueryNotice
        state={options.state}
        retry={options.reload}
      />

      {options.state.kind === 'ready' && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setLocalError('');

            if (!customer) {
              setLocalError('Select a customer.');
              return;
            }

            const data = new FormData(event.currentTarget);

            const body = {
              customer_id: customer.id,
              branch_id: Number(financeText(data, 'branch_id')),
              issue_date: financeText(data, 'issue_date'),
              due_date: financeText(data, 'due_date'),
              description:
                financeText(data, 'description') || null,
              lines: lines.map((line) => ({
                description: line.description.trim(),
                quantity: line.quantity.trim(),
                unit_price: line.unit_price.trim(),
              })),
              ...(invoice
                ? { expected_revision: invoice.revision }
                : { request_id: requestId }),
            };

            void mutation.run(
              () =>
                financeRequest(
                  invoice
                    ? `/invoices/${invoice.transaction_id}`
                    : '/invoices',
                  detailSchema,
                  {
                    method: invoice ? 'PATCH' : 'POST',
                    body,
                  },
                ),
              onSaved,
            );
          }}
        >
          <fieldset disabled={mutation.busy || mutation.blocked}>
            <CustomerPicker
              value={customer}
              onChange={setCustomer}
            />

            <label>
              Branch
              <select
                name="branch_id"
                required
                defaultValue={invoice?.branch_id ?? ''}
              >
                <option value="">Select a branch</option>

                {invoice &&
                  !options.state.data.branches.some(
                    (branch) =>
                      branch.branch_id === invoice.branch_id,
                  ) && (
                    <option value={invoice.branch_id}>
                      {invoice.branch_name} — inactive
                    </option>
                  )}

                {options.state.data.branches.map((branch) => (
                  <option
                    key={branch.branch_id}
                    value={branch.branch_id}
                  >
                    {branch.branch_name}
                  </option>
                ))}
              </select>
            </label>

            <div className="fin-grid">
              <label>
                Invoice date
                <input
                  type="date"
                  name="issue_date"
                  required
                  min="2000-01-01"
                  defaultValue={
                    invoice?.issue_date ??
                    options.state.data.today
                  }
                />
              </label>

              <label>
                Due date
                <input
                  type="date"
                  name="due_date"
                  required
                  min="2000-01-01"
                  defaultValue={
                    invoice?.due_date ??
                    options.state.data.today
                  }
                />
              </label>
            </div>

            <label>
              Description
              <textarea
                name="description"
                maxLength={2000}
                defaultValue={invoice?.description ?? ''}
              />
            </label>

            <h3>Invoice lines</h3>

            {lines.map((line, index) => (
              <div className="fin-line" key={line.key}>
                <label>
                  Description
                  <input
                    required
                    maxLength={300}
                    value={line.description}
                    onChange={(event) =>
                      updateLine(
                        index,
                        'description',
                        event.target.value,
                      )
                    }
                  />
                </label>

                <label>
                  Quantity
                  <input
                    required
                    inputMode="decimal"
                    pattern="[0-9]+([.][0-9]{1,3})?"
                    title="Positive quantity, up to three decimal places."
                    value={line.quantity}
                    onChange={(event) =>
                      updateLine(
                        index,
                        'quantity',
                        event.target.value,
                      )
                    }
                  />
                </label>

                <label>
                  Unit price (ZAR)
                  <input
                    required
                    inputMode="decimal"
                    pattern="[0-9]+([.][0-9]{1,2})?"
                    title="Amount with up to two decimal places."
                    value={line.unit_price}
                    onChange={(event) =>
                      updateLine(
                        index,
                        'unit_price',
                        event.target.value,
                      )
                    }
                  />
                </label>

                <button
                  type="button"
                  className="secondary"
                  disabled={lines.length === 1}
                  onClick={() =>
                    setLines((previous) =>
                      previous.filter(
                        (_, position) => position !== index,
                      ),
                    )
                  }
                >
                  Remove line {index + 1}
                </button>
              </div>
            ))}

            <button
              type="button"
              className="secondary"
              disabled={lines.length >= 100}
              onClick={() =>
                setLines((previous) => [...previous, newLine()])
              }
            >
              Add line
            </button>

            <p className="muted">
              All prices are final ZAR amounts. The server
              calculates and rounds each line total. Saving
              creates a draft; issuing is a separate action.
            </p>

            {localError && (
              <p className="error" role="alert">
                {localError}
              </p>
            )}

            <button className="primary" type="submit">
              {mutation.busy ? 'Saving…' : 'Save draft'}
            </button>
          </fieldset>

          <MutationNotice
            message={mutation.message}
            blocked={mutation.blocked}
          />

          <button
            type="button"
            className="secondary fin-cancel"
            disabled={mutation.busy}
            onClick={onClose}
          >
            Close form
          </button>
        </form>
      )}

      {options.state.kind !== 'ready' && (
        <button
          type="button"
          className="secondary"
          onClick={onClose}
        >
          Close form
        </button>
      )}
    </section>
  );
}

function CashForm({
  invoice,
  onClose,
  onSaved,
}: {
  invoice?: FinanceTransaction;
  onClose: () => void;
  onSaved: () => void;
}) {
  const options = useFinanceQuery('/options', optionsSchema);
  const mutation = useFinanceMutation();
  const [requestId] = useState(() => crypto.randomUUID());

  const [customer, setCustomer] = useState<{
    id: number;
    name: string;
  } | null>(null);

  return (
    <section className="fin-card">
      <h2>
        {invoice ? 'Record invoice payment' : 'Record income or expense'}
      </h2>

      {invoice && (
        <p>
          {invoice.reference_number} · Outstanding:{' '}
          <strong>
            {financeMoney(invoice.outstanding_amount)}
          </strong>
        </p>
      )}

      <QueryNotice state={options.state} retry={options.reload} />

      {options.state.kind === 'ready' && (
        <form
          onSubmit={(event) => {
            event.preventDefault();

            const data = new FormData(event.currentTarget);

            const common = {
              request_id: requestId,
              amount: financeText(data, 'amount'),
              occurred_on: financeText(data, 'occurred_on'),
              description:
                financeText(data, 'description') || null,
            };

            const body = invoice
              ? {
                  ...common,
                  invoice_id: invoice.transaction_id,
                }
              : {
                  ...common,
                  kind: financeText(data, 'kind'),
                  branch_id: Number(
                    financeText(data, 'branch_id'),
                  ),
                  ...(customer
                    ? { customer_id: customer.id }
                    : {}),
                };

            void mutation.run(
              () =>
                financeRequest(
                  invoice ? '/payments' : '/cash',
                  detailSchema,
                  { method: 'POST', body },
                ),
              onSaved,
            );
          }}
        >
          <fieldset disabled={mutation.busy || mutation.blocked}>
            {!invoice && (
              <>
                <label>
                  Type
                  <select name="kind" defaultValue="income">
                    <option value="income">Other income</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>

                <label>
                  Branch
                  <select name="branch_id" required defaultValue="">
                    <option value="">Select a branch</option>
                    {options.state.data.branches.map((branch) => (
                      <option
                        key={branch.branch_id}
                        value={branch.branch_id}
                      >
                        {branch.branch_name}
                      </option>
                    ))}
                  </select>
                </label>

                <p className="muted">
                  Customer selection is optional for other income
                  and expenses.
                </p>

                <CustomerPicker
                  value={customer}
                  onChange={setCustomer}
                />
              </>
            )}

            <label>
              Amount (ZAR)
              <input
                name="amount"
                required
                inputMode="decimal"
                pattern="[0-9]+([.][0-9]{1,2})?"
                title="Positive amount with up to two decimal places."
                defaultValue={invoice?.outstanding_amount ?? ''}
              />
            </label>

            <label>
              Transaction date
              <input
                type="date"
                name="occurred_on"
                required
                min={invoice?.issue_date ?? '2000-01-01'}
                max={options.state.data.today}
                defaultValue={options.state.data.today}
              />
            </label>

            <label>
              Description
              <textarea name="description" maxLength={2000} />
            </label>

            <p className="muted">
              This records money already received or paid. It does
              not process a bank or card transaction.
            </p>

            <button type="submit" className="primary">
              {mutation.busy ? 'Saving…' : 'Save record'}
            </button>
          </fieldset>

          <MutationNotice
            message={mutation.message}
            blocked={mutation.blocked}
          />

          <button
            type="button"
            className="secondary fin-cancel"
            disabled={mutation.busy}
            onClick={onClose}
          >
            Close form
          </button>
        </form>
      )}

      {options.state.kind !== 'ready' && (
        <button
          type="button"
          className="secondary"
          onClick={onClose}
        >
          Close form
        </button>
      )}
    </section>
  );
}

function TransactionAction({
  transaction,
  action,
  onClose,
  onSaved,
}: {
  transaction: FinanceTransaction;
  action: 'issue' | 'void';
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useFinanceMutation();

  return (
    <section className="fin-card">
      <h2>
        {action === 'issue' ? 'Issue invoice' : 'Void record'}
      </h2>

      <p>
        {transaction.reference_number} ·{' '}
        {financeMoney(transaction.amount)}
      </p>

      <p>
        {action === 'issue'
          ? 'Issuing freezes the invoice contents. Check the customer, dates and line items before confirming.'
          : 'Voiding corrects an erroneous record and keeps its history. It does not send a refund. An invoice with posted payments cannot be voided.'}
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();

          const data = new FormData(event.currentTarget);

          void mutation.run(
            () =>
              financeRequest(
                action === 'issue'
                  ? `/invoices/${transaction.transaction_id}/issue`
                  : `/transactions/${transaction.transaction_id}/void`,
                detailSchema,
                {
                  method: 'POST',
                  body: {
                    expected_revision: transaction.revision,
                    ...(action === 'void'
                      ? { reason: financeText(data, 'reason') }
                      : {}),
                  },
                },
              ),
            onSaved,
          );
        }}
      >
        <fieldset disabled={mutation.busy || mutation.blocked}>
          {action === 'void' && (
            <label>
              Reason
              <textarea
                name="reason"
                required
                maxLength={500}
              />
            </label>
          )}

          <button type="submit" className="primary">
            {mutation.busy
              ? 'Saving…'
              : action === 'issue'
                ? 'Confirm issue'
                : 'Confirm void'}
          </button>
        </fieldset>

        <MutationNotice
          message={mutation.message}
          blocked={mutation.blocked}
        />

        <button
          type="button"
          className="secondary fin-cancel"
          disabled={mutation.busy}
          onClick={onClose}
        >
          Close form
        </button>
      </form>
    </section>
  );
}

function TransactionTable({
  transactions,
  onOpen,
}: {
  transactions: FinanceTransaction[];
  onOpen: (id: number) => void;
}) {
  if (transactions.length === 0) {
    return <p className="muted">No transactions found.</p>;
  }

  return (
    <div className="fin-table-scroll">
      <table className="fin-table">
        <thead>
          <tr>
            <th>Reference</th>
            <th>Type / date</th>
            <th>Customer</th>
            <th>State</th>
            <th>Amount</th>
            <th>Outstanding</th>
          </tr>
        </thead>

        <tbody>
          {transactions.map((transaction) => (
            <tr key={transaction.transaction_id}>
              <td>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    onOpen(transaction.transaction_id)
                  }
                >
                  {transaction.reference_number}
                </button>
              </td>

              <td>
                {transaction.kind}
                <br />
                <span className="muted">
                  {transaction.occurred_on}
                </span>
              </td>

              <td>{transaction.customer_name ?? '—'}</td>

              <td>
                <span className="badge">
                  {transaction.kind === 'invoice'
                    ? transaction.payment_status
                    : transaction.status}
                </span>

                {transaction.overdue && (
                  <span className="fin-overdue">Overdue</span>
                )}
              </td>

              <td>{financeMoney(transaction.amount)}</td>

              <td>
                {transaction.kind === 'invoice'
                  ? financeMoney(transaction.outstanding_amount)
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentHistory({
  invoiceId,
  version,
  onOpen,
}: {
  invoiceId: number;
  version: number;
  onOpen: (id: number) => void;
}) {
  const [offset, setOffset] = useState(0);

  const query = useFinanceQuery(
    financePath('/transactions', {
      kind: 'payment',
      invoice_id: invoiceId,
      limit: 10,
      offset,
    }),
    transactionsSchema,
    version,
  );

  return (
    <section className="fin-card">
      <h2>Payment history</h2>
      <p className="muted">
        Includes voided payments. Only posted payments reduce
        the invoice balance.
      </p>

      <QueryNotice state={query.state} retry={query.reload} />

      {query.state.kind === 'ready' && (
        <>
          <TransactionTable
            transactions={query.state.data.transactions}
            onOpen={onOpen}
          />

          <Pagination
            pagination={query.state.data.pagination}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}

function TransactionDetail({
  id,
  canManage,
  onBack,
  onOpen,
  onChanged,
}: {
  id: number;
  canManage: boolean;
  onBack: () => void;
  onOpen: (id: number) => void;
  onChanged: () => void;
}) {
  const [version, setVersion] = useState(0);

  const [form, setForm] = useState<
    'edit' | 'payment' | 'issue' | 'void' | null
  >(null);

  const query = useFinanceQuery(
    `/transactions/${id}`,
    detailSchema,
    version,
  );

  function refresh() {
    setForm(null);
    setVersion((value) => value + 1);
    onChanged();
  }

  return (
    <>
      <div className="fin-actions">
        <button
          type="button"
          className="secondary"
          onClick={onBack}
        >
          Back to transactions
        </button>

        {form === null && (
          <button
            type="button"
            className="secondary"
            onClick={refresh}
          >
            Refresh record
          </button>
        )}
      </div>

      <QueryNotice state={query.state} retry={query.reload} />

      {query.state.kind === 'ready' && (
        <>
          <section className="fin-card">
            <h2>{query.state.data.transaction.reference_number}</h2>

            <dl className="fin-facts">
              <div>
                <dt>Type</dt>
                <dd>{query.state.data.transaction.kind}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{query.state.data.transaction.status}</dd>
              </div>
              <div>
                <dt>Customer</dt>
                <dd>
                  {query.state.data.transaction.customer_name ?? '—'}
                </dd>
              </div>
              <div>
                <dt>Branch</dt>
                <dd>{query.state.data.transaction.branch_name}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>
                  {financeMoney(query.state.data.transaction.amount)}
                </dd>
              </div>
              <div>
                <dt>Transaction date</dt>
                <dd>{query.state.data.transaction.occurred_on}</dd>
              </div>

              {query.state.data.transaction.kind === 'invoice' && (
                <>
                  <div>
                    <dt>Invoice date</dt>
                    <dd>{query.state.data.transaction.issue_date}</dd>
                  </div>
                  <div>
                    <dt>Due date</dt>
                    <dd>{query.state.data.transaction.due_date}</dd>
                  </div>
                  <div>
                    <dt>Paid</dt>
                    <dd>
                      {financeMoney(
                        query.state.data.transaction.paid_amount,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Outstanding</dt>
                    <dd>
                      {financeMoney(
                        query.state.data.transaction.outstanding_amount,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Payment state</dt>
                    <dd>
                      {query.state.data.transaction.payment_status}
                      {query.state.data.transaction.overdue
                        ? ' — overdue'
                        : ''}
                    </dd>
                  </div>
                </>
              )}

              <div>
                <dt>Recorded by</dt>
                <dd>
                  {query.state.data.transaction.recorded_by_name ?? '—'}
                </dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{query.state.data.transaction.revision}</dd>
              </div>
            </dl>

            {query.state.data.transaction.description && (
              <p className="fin-preserve">
                {query.state.data.transaction.description}
              </p>
            )}

            {query.state.data.transaction.status === 'void' && (
              <p className="error">
                Voided: {query.state.data.transaction.void_reason}
                <br />
                {financeDate(
                  query.state.data.transaction.voided_at,
                )}
              </p>
            )}

            {query.state.data.transaction.invoice_id && (
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  onOpen(
                    query.state.kind === 'ready'
                      ? query.state.data.transaction.invoice_id!
                      : id,
                  )
                }
              >
                Open linked invoice
              </button>
            )}

            {query.state.data.lines.length > 0 && (
              <div className="fin-table-scroll">
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Quantity</th>
                      <th>Unit price</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {query.state.data.lines.map((line) => (
                      <tr key={line.line_id}>
                        <td>{line.description}</td>
                        <td>{line.quantity}</td>
                        <td>{financeMoney(line.unit_price)}</td>
                        <td>{financeMoney(line.line_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {canManage && form === null && (
              <div className="fin-actions">
                {query.state.data.transaction.kind === 'invoice' &&
                  query.state.data.transaction.status === 'draft' && (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setForm('edit')}
                      >
                        Edit draft
                      </button>
                      <button
                        type="button"
                        className="primary"
                        onClick={() => setForm('issue')}
                      >
                        Issue invoice
                      </button>
                    </>
                  )}

                {query.state.data.transaction.kind === 'invoice' &&
                  query.state.data.transaction.status === 'issued' &&
                  Number(
                    query.state.data.transaction.outstanding_amount,
                  ) > 0 && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => setForm('payment')}
                    >
                      Record payment
                    </button>
                  )}

                {query.state.data.transaction.status !== 'void' && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setForm('void')}
                  >
                    Void record
                  </button>
                )}
              </div>
            )}
          </section>

          {canManage && form === 'edit' && (
            <InvoiceForm
              initial={query.state.data}
              onClose={refresh}
              onSaved={refresh}
            />
          )}

          {canManage && form === 'payment' && (
            <CashForm
              invoice={query.state.data.transaction}
              onClose={refresh}
              onSaved={refresh}
            />
          )}

          {canManage && (form === 'issue' || form === 'void') && (
            <TransactionAction
              transaction={query.state.data.transaction}
              action={form}
              onClose={refresh}
              onSaved={refresh}
            />
          )}

          {query.state.data.transaction.kind === 'invoice' && (
            <PaymentHistory
              key={id}
              invoiceId={id}
              version={version}
              onOpen={onOpen}
            />
          )}
        </>
      )}
    </>
  );
}

function FinanceOverview({ version }: { version: number }) {
  const today = financeToday();

  const [range, setRange] = useState({
    from_date: `${today.slice(0, 7)}-01`,
    to_date: today,
  });

  const query = useFinanceQuery(
    financePath('/overview', range),
    overviewSchema,
    version,
  );

  return (
    <section className="fin-card">
      <h2>Finance overview</h2>

      <form
        className="fin-filter-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);

          setRange({
            from_date: financeText(data, 'from_date'),
            to_date: financeText(data, 'to_date'),
          });
        }}
      >
        <label>
          Cash period from
          <input
            name="from_date"
            type="date"
            required
            min="2000-01-01"
            max={today}
            defaultValue={range.from_date}
          />
        </label>

        <label>
          To
          <input
            name="to_date"
            type="date"
            required
            min="2000-01-01"
            max={today}
            defaultValue={range.to_date}
          />
        </label>

        <button className="secondary" type="submit">
          Apply period
        </button>

        <button
          className="secondary"
          type="button"
          onClick={query.reload}
        >
          Refresh summary
        </button>
      </form>

      <QueryNotice state={query.state} retry={query.reload} />

      {query.state.kind === 'ready' && (
        <>
          <div className="fin-summary">
            <div>
              <span>Cash in</span>
              <strong>
                {financeMoney(query.state.data.cash.cash_in)}
              </strong>
            </div>
            <div>
              <span>Cash out</span>
              <strong>
                {financeMoney(query.state.data.cash.cash_out)}
              </strong>
            </div>
            <div>
              <span>Net cash movement</span>
              <strong>
                {financeMoney(
                  query.state.data.cash.net_cash_movement,
                )}
              </strong>
            </div>
            <div>
              <span>Outstanding now</span>
              <strong>
                {financeMoney(
                  query.state.data.receivables_now.outstanding,
                )}
              </strong>
            </div>
            <div>
              <span>Overdue now</span>
              <strong>
                {financeMoney(
                  query.state.data.receivables_now.overdue,
                )}
              </strong>
            </div>
            <div>
              <span>Open invoices</span>
              <strong>
                {query.state.data.receivables_now.open_invoice_count}
              </strong>
            </div>
          </div>

          <p className="muted">
            Cash figures cover {query.state.data.from_date} to{' '}
            {query.state.data.to_date}. Outstanding and overdue
            figures are current snapshots across all issued
            invoices. Draft and void invoices are excluded.
          </p>

          <p className="muted">
            Net cash movement is not a bank balance or forecast.
            Updated {financeDate(query.state.data.as_of)}.
          </p>
        </>
      )}
    </section>
  );
}

function FinanceAudit({ version }: { version: number }) {
  const [offset, setOffset] = useState(0);
  const [transactionId, setTransactionId] = useState('');

  const query = useFinanceQuery(
    financePath('/audit', {
      id: transactionId,
      limit: 20,
      offset,
    }),
    auditSchema,
    version,
  );

  return (
    <section className="fin-card">
      <h2>Finance audit history</h2>

      <form
        className="fin-filter-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setTransactionId(financeText(data, 'id'));
          setOffset(0);
        }}
      >
        <label>
          Transaction ID, optional
          <input
            name="id"
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            placeholder="All Finance records"
          />
        </label>

        <button type="submit" className="secondary">
          Apply
        </button>

        <button
          type="button"
          className="secondary"
          onClick={query.reload}
        >
          Refresh audit
        </button>
      </form>

      <QueryNotice state={query.state} retry={query.reload} />

      {query.state.kind === 'ready' && (
        <>
          {query.state.data.events.length === 0 ? (
            <p className="muted">No audit events found.</p>
          ) : (
            <div className="fin-table-scroll">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Transaction ID</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {query.state.data.events.map((event) => (
                    <tr key={event.audit_log_id}>
                      <td>{financeDate(event.action_date)}</td>
                      <td>{event.actor_name ?? '—'}</td>
                      <td>{event.action}</td>
                      <td>{event.entity_id}</td>
                      <td>{event.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            pagination={query.state.data.pagination}
            onChange={setOffset}
          />
        </>
      )}
    </section>
  );
}

function FinanceWorkspace({
  permissions,
}: {
  permissions: string[];
}) {
  const canManage = permissions.includes('finance.manage');
  const canAudit = permissions.includes('audit.read');

  const [view, setView] = useState<'transactions' | 'audit'>(
    'transactions',
  );

  const [version, setVersion] = useState(0);
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<'invoice' | 'cash' | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});

  const list = useFinanceQuery(
    financePath('/transactions', {
      ...filters,
      limit: 20,
      offset,
    }),
    transactionsSchema,
    version,
  );

  function changed() {
    setVersion((value) => value + 1);
  }

  function closeCreation() {
    setForm(null);
    setOffset(0);
    changed();
  }

  return (
    <div className="finance-workspace">
      <div className="fin-heading">
        <div>
          <p className="eyebrow">VISION-OS</p>
          <h1>Finance</h1>
          <p className="muted">
            Invoices, payments and cash records · ZAR
          </p>
        </div>

        <div className="fin-actions">
          <button
            type="button"
            className="secondary"
            aria-pressed={view === 'transactions'}
            onClick={() => setView('transactions')}
          >
            Transactions
          </button>

          {canAudit && (
            <button
              type="button"
              className="secondary"
              aria-pressed={view === 'audit'}
              onClick={() => setView('audit')}
            >
              Finance audit
            </button>
          )}
        </div>
      </div>

      {view === 'audit' ? (
        canAudit ? (
          <FinanceAudit version={version} />
        ) : (
          <p role="alert">Audit access unavailable.</p>
        )
      ) : selectedId !== null ? (
        <TransactionDetail
          key={selectedId}
          id={selectedId}
          canManage={canManage}
          onBack={() => {
            setSelectedId(null);
            changed();
          }}
          onOpen={setSelectedId}
          onChanged={changed}
        />
      ) : (
        <>
          <FinanceOverview version={version} />

          {canManage && form === null && (
            <div className="fin-actions">
              <button
                type="button"
                className="primary"
                onClick={() => setForm('invoice')}
              >
                Create invoice
              </button>

              <button
                type="button"
                className="secondary"
                onClick={() => setForm('cash')}
              >
                Record income / expense
              </button>
            </div>
          )}

          {canManage && form === 'invoice' && (
            <InvoiceForm
              onClose={closeCreation}
              onSaved={closeCreation}
            />
          )}

          {canManage && form === 'cash' && (
            <CashForm
              onClose={closeCreation}
              onSaved={closeCreation}
            />
          )}

          <section className="fin-card">
            <h2>Transactions</h2>

            <form
              className="fin-filter-form"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);

                const next: Record<string, string> = {};

                for (const name of [
                  'q',
                  'kind',
                  'status',
                  'payment_status',
                  'overdue',
                  'from_date',
                  'to_date',
                ]) {
                  const value = financeText(data, name);
                  if (value) next[name] = value;
                }

                setFilters(next);
                setOffset(0);
              }}
            >
              <label>
                Search
                <input
                  name="q"
                  maxLength={200}
                  placeholder="Reference, customer or description"
                />
              </label>

              <label>
                Type
                <select name="kind" defaultValue="">
                  <option value="">All types</option>
                  <option value="invoice">Invoices</option>
                  <option value="payment">Payments</option>
                  <option value="income">Other income</option>
                  <option value="expense">Expenses</option>
                </select>
              </label>

              <label>
                Record state
                <select name="status" defaultValue="">
                  <option value="">All states</option>
                  <option value="draft">Draft</option>
                  <option value="issued">Issued</option>
                  <option value="posted">Posted</option>
                  <option value="void">Void</option>
                </select>
              </label>

              <label>
                Invoice payment state
                <select name="payment_status" defaultValue="">
                  <option value="">All</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="part_paid">Part paid</option>
                  <option value="paid">Paid</option>
                </select>
              </label>

              <label>
                Overdue
                <select name="overdue" defaultValue="">
                  <option value="">All</option>
                  <option value="true">Overdue only</option>
                  <option value="false">Not overdue</option>
                </select>
              </label>

              <label>
                Transaction date from
                <input name="from_date" type="date" />
              </label>

              <label>
                To
                <input name="to_date" type="date" />
              </label>

              <div className="fin-actions">
                <button type="submit" className="secondary">
                  Apply filters
                </button>

                <button
                  type="button"
                  className="secondary"
                  onClick={(event) => {
                    event.currentTarget.form?.reset();
                    setFilters({});
                    setOffset(0);
                  }}
                >
                  Clear
                </button>

                <button
                  type="button"
                  className="secondary"
                  onClick={changed}
                >
                  Refresh list
                </button>
              </div>
            </form>

            <QueryNotice state={list.state} retry={list.reload} />

            {list.state.kind === 'ready' && (
              <>
                <TransactionTable
                  transactions={list.state.data.transactions}
                  onOpen={setSelectedId}
                />

                <Pagination
                  pagination={list.state.data.pagination}
                  onChange={setOffset}
                />
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function FinancePage({
  businessId,
  permissions,
}: Props) {
  if (!permissions.includes('finance.read')) {
    return (
      <section className="panel">
        <h1>Finance access unavailable</h1>
        <p>You do not have permission to view Finance.</p>
      </section>
    );
  }

  return (
    <FinanceWorkspace
      key={businessId}
      permissions={permissions}
    />
  );
}