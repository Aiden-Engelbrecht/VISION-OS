import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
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

import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { Select } from '../../components/ui/Select';
import { StatusDot } from '../../components/ui/StatusDot';
import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';
import { Textarea } from '../../components/ui/Textarea';

import './finance.css';

type Props = {
  businessId: number;
  permissions: string[];
};

type QueryState<T> =
  | { kind: 'loading'; key: string }
  | { kind: 'error'; key: string; message: string }
  | { kind: 'ready'; key: string; data: T };

type FinanceView = 'transactions' | 'audit';

type DetailAction =
  | 'edit'
  | 'payment'
  | 'issue'
  | 'void'
  | null;

type CreationAction = 'invoice' | 'cash' | null;

type DraftLine = {
  key: string;
  description: string;
  quantity: string;
  unit_price: string;
};

type StatusTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'neutral';

function Field({
  label,
  required = false,
  optional = false,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="finance__field">
      <span className="finance__field-label">
        {label}

        {required && (
          <>
            <span
              className="finance__required"
              aria-hidden="true"
            >
              *
            </span>
            <span className="sr-only"> required</span>
          </>
        )}

        {optional && (
          <span className="finance__optional">
            {' '}
            (optional)
          </span>
        )}
      </span>

      {children}
    </label>
  );
}

function Actions({
  children,
  spacing = 'none',
}: {
  children: ReactNode;
  spacing?: 'none' | 'normal' | 'wide';
}) {
  const className = [
    'finance__actions',
    spacing === 'normal' &&
      'finance__actions--spaced',
    spacing === 'wide' && 'finance__actions--wide',
  ]
    .filter(Boolean)
    .join(' ');

  return <div className={className}>{children}</div>;
}

function RequiredNote() {
  return (
    <p className="finance__required-note">
      Fields marked{' '}
      <span className="finance__required">*</span> are
      required.
    </p>
  );
}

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
          setState({
            kind: 'ready',
            key,
            data,
          });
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

  const currentState: QueryState<T> =
    state.key === key
      ? state
      : {
          kind: 'loading',
          key,
        };

  return {
    state: currentState,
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

  return {
    busy,
    message,
    blocked,
    run,
  };
}

function QueryNotice({
  state,
  retry,
}: {
  state: { kind: string; message?: string };
  retry: () => void;
}) {
  if (state.kind === 'loading') {
    return (
      <p className="finance__muted" role="status">
        Loading…
      </p>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="finance__error" role="alert">
        <p>{state.message}</p>

        <Actions spacing="normal">
          <Button
            variant="secondary"
            size="sm"
            onClick={retry}
          >
            Try again
          </Button>
        </Actions>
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
    <div className="finance__error" role="alert">
      <p>{message}</p>

      {blocked && (
        <p>
          Close this form and refresh the records before trying
          again. The previous request might have been saved.
        </p>
      )}
    </div>
  );
}

function ValidationNotice({
  message,
}: {
  message: string;
}) {
  if (!message) return null;

  return (
    <div
      className="finance__error-summary"
      role="alert"
    >
      <strong>Check the required information</strong>
      {message}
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
    <div className="finance__pagination">
      <span>
        {total === 0
          ? 'No records'
          : `${offset + 1}–${Math.min(
              offset + limit,
              total,
            )} of ${total}`}
      </span>

      <Actions>
        <Button
          variant="secondary"
          size="sm"
          disabled={offset === 0}
          onClick={() =>
            onChange(Math.max(0, offset - limit))
          }
        >
          Previous
        </Button>

        <Button
          variant="secondary"
          size="sm"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </Button>
      </Actions>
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

  function runSearch() {
    setQuery(search.trim());
    setOffset(0);
  }

  return (
    <fieldset className="finance__picker">
      <legend>
        Client
        <span
          className="finance__required"
          aria-hidden="true"
        >
          *
        </span>
        <span className="sr-only"> required</span>
      </legend>

      {value ? (
        <div className="finance__picker-selected">
          <div>
            <span className="finance__picker-selected-label">
              Selected client
            </span>

            <strong>{value.name}</strong>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              onChange(null);
              setSearch('');
              setQuery('');
              setOffset(0);
            }}
          >
            Change
          </Button>
        </div>
      ) : (
        <>
          <p className="finance__picker-description">
            Search for and select the client receiving this invoice.
          </p>

          <div className="finance__picker-search">
            <Field label="Search active clients">
              <Input
                value={search}
                maxLength={200}
                placeholder="Client name or email"
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    runSearch();
                  }
                }}
              />
            </Field>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={runSearch}
            >
              Search
            </Button>
          </div>

          <QueryNotice state={result.state} retry={result.reload} />

          {result.state.kind === 'ready' && (
            <>
              {result.state.data.customers.length === 0 ? (
                <p className="finance__muted">No active clients found.</p>
              ) : (
                <div className="finance__picker-list">
                  {result.state.data.customers.map((customer) => (
                    <button
                      type="button"
                      className="finance__picker-option"
                      key={customer.customer_id}
                      onClick={() =>
                        onChange({
                          id: customer.customer_id,
                          name: customer.customer_name,
                        })
                      }
                    >
                      <span>{customer.customer_name}</span>

                      {customer.email && <small>{customer.email}</small>}
                    </button>
                  ))}
                </div>
              )}

              {result.state.data.pagination.total >
                result.state.data.pagination.limit && (
                <Pagination
                  pagination={result.state.data.pagination}
                  onChange={setOffset}
                />
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}

function createDraftLine(): DraftLine {
  return {
    key: crypto.randomUUID(),
    description: '',
    quantity: '1',
    unit_price: '',
  };
}

function InvoiceDrawer({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial?: FinanceDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const invoice = initial?.transaction;

  return (
    <Drawer
      open={open}
      title={
        invoice
          ? 'Edit invoice draft'
          : 'Create invoice'
      }
      subtitle={
        invoice
          ? invoice.reference_number
          : 'Create and save a new draft invoice'
      }
      size="wide"
      onClose={onClose}
    >
      {open && (
        <InvoiceForm
          initial={initial}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Drawer>
  );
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
  const options = useFinanceQuery(
    '/options',
    optionsSchema,
  );
  const mutation = useFinanceMutation();
  const [requestId] = useState(() =>
    crypto.randomUUID(),
  );

  const [customer, setCustomer] = useState<{
    id: number;
    name: string;
  } | null>(() =>
    invoice?.customer_id
      ? {
          id: invoice.customer_id,
          name:
            invoice.customer_name ??
            'Selected client',
        }
      : null,
  );

  const [lines, setLines] = useState<DraftLine[]>(
    () =>
      initial
        ? initial.lines.map((line) => ({
            key: crypto.randomUUID(),
            description: line.description,
            quantity: line.quantity,
            unit_price: line.unit_price,
          }))
        : [createDraftLine()],
  );

  const [localError, setLocalError] = useState('');

  function updateLine(
    index: number,
    field:
      | 'description'
      | 'quantity'
      | 'unit_price',
    value: string,
  ) {
    setLines((previous) =>
      previous.map((line, position) =>
        position === index
          ? {
              ...line,
              [field]: value,
            }
          : line,
      ),
    );
  }

  function validateInvoice() {
    if (!customer) {
      return 'Select a client before saving the invoice.';
    }

    const incompleteLine = lines.findIndex(
      (line) =>
        !line.description.trim() ||
        !line.quantity.trim() ||
        !line.unit_price.trim(),
    );

    if (incompleteLine >= 0) {
      return `Complete all required fields in line item ${
        incompleteLine + 1
      }.`;
    }

    return '';
  }

  return (
    <div className="finance__drawer">
      <RequiredNote />

      <p className="finance__drawer-intro">
        Prices are final ZAR amounts. Line totals are
        calculated when you save. The invoice remains a
        draft until it is issued.
      </p>

      <QueryNotice
        state={options.state}
        retry={options.reload}
      />

      {options.state.kind === 'ready' && (
        <form
          className="finance__drawer-form"
          onSubmit={(event) => {
            event.preventDefault();
            setLocalError('');

            const validationMessage =
              validateInvoice();

            if (validationMessage) {
              setLocalError(validationMessage);
              return;
            }

            const data = new FormData(
              event.currentTarget,
            );

            const body = {
              customer_id: customer!.id,
              branch_id: Number(
                financeText(data, 'branch_id'),
              ),
              issue_date: financeText(
                data,
                'issue_date',
              ),
              due_date: financeText(data, 'due_date'),
              description:
                financeText(data, 'description') ||
                null,
              lines: lines.map((line) => ({
                description:
                  line.description.trim(),
                quantity: line.quantity.trim(),
                unit_price:
                  line.unit_price.trim(),
              })),
              ...(invoice
                ? {
                    expected_revision:
                      invoice.revision,
                  }
                : {
                    request_id: requestId,
                  }),
            };

            void mutation.run(
              () =>
                financeRequest(
                  invoice
                    ? `/invoices/${invoice.transaction_id}`
                    : '/invoices',
                  detailSchema,
                  {
                    method: invoice
                      ? 'PATCH'
                      : 'POST',
                    body,
                  },
                ),
              onSaved,
            );
          }}
        >
          <fieldset
            className="finance__fieldset"
            disabled={
              mutation.busy || mutation.blocked
            }
          >
            <div className="finance__drawer-form">
              <section className="finance__drawer-section">
                <CustomerPicker
                  value={customer}
                  onChange={(nextCustomer) => {
                    setCustomer(nextCustomer);

                    if (nextCustomer) {
                      setLocalError('');
                    }
                  }}
                />
              </section>

              <section className="finance__drawer-section">
                <h3 className="finance__section-title">
                  Invoice details
                </h3>

                <Field label="Branch" required>
                  <Select
                    name="branch_id"
                    required
                    defaultValue={
                      invoice?.branch_id ?? ''
                    }
                  >
                    <option value="">
                      Select a branch
                    </option>

                    {invoice &&
                      !options.state.data.branches.some(
                        (branch) =>
                          branch.branch_id ===
                          invoice.branch_id,
                      ) && (
                        <option
                          value={invoice.branch_id}
                        >
                          {invoice.branch_name} —
                          inactive
                        </option>
                      )}

                    {options.state.data.branches.map(
                      (branch) => (
                        <option
                          key={branch.branch_id}
                          value={branch.branch_id}
                        >
                          {branch.branch_name}
                        </option>
                      ),
                    )}
                  </Select>
                </Field>

                <div className="finance__grid">
                  <Field
                    label="Invoice date"
                    required
                  >
                    <Input
                      type="date"
                      name="issue_date"
                      required
                      min="2000-01-01"
                      defaultValue={
                        invoice?.issue_date ??
                        options.state.data.today
                      }
                    />
                  </Field>

                  <Field
                    label="Due date"
                    required
                  >
                    <Input
                      type="date"
                      name="due_date"
                      required
                      min="2000-01-01"
                      defaultValue={
                        invoice?.due_date ??
                        options.state.data.today
                      }
                    />
                  </Field>
                </div>

                <Field
                  label="Description"
                  optional
                >
                  <Textarea
                    name="description"
                    maxLength={2000}
                    defaultValue={
                      invoice?.description ?? ''
                    }
                    placeholder="Add a note or description for this invoice"
                  />
                </Field>
              </section>

              <section className="finance__drawer-section">
                <h3 className="finance__section-title">
                  Line items
                </h3>

                <p className="finance__section-description">
                  Add at least one complete line item.
                  Description, quantity and unit price
                  are required for every line.
                </p>

                <div className="finance__line-list">
                  {lines.map((line, index) => (
                    <div
                      className="finance__line"
                      key={line.key}
                    >
                      <p className="finance__line-number">
                        Line item {index + 1}
                      </p>

                      <Field
                        label="Description"
                        required
                      >
                        <Input
                          required
                          maxLength={300}
                          value={line.description}
                          placeholder="Product or service"
                          onChange={(event) =>
                            updateLine(
                              index,
                              'description',
                              event.target.value,
                            )
                          }
                        />
                      </Field>

                      <Field
                        label="Quantity"
                        required
                      >
                        <Input
                          required
                          inputMode="decimal"
                          pattern="[0-9]+([.][0-9]{1,3})?"
                          title="Enter a positive quantity with up to three decimal places."
                          value={line.quantity}
                          onChange={(event) =>
                            updateLine(
                              index,
                              'quantity',
                              event.target.value,
                            )
                          }
                        />
                      </Field>

                      <Field
                        label="Unit price (ZAR)"
                        required
                      >
                        <Input
                          required
                          inputMode="decimal"
                          pattern="[0-9]+([.][0-9]{1,2})?"
                          title="Enter an amount with up to two decimal places."
                          value={line.unit_price}
                          placeholder="0.00"
                          onChange={(event) =>
                            updateLine(
                              index,
                              'unit_price',
                              event.target.value,
                            )
                          }
                        />
                      </Field>

                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((previous) =>
                            previous.filter(
                              (_, position) =>
                                position !== index,
                            ),
                          )
                        }
                      >
                        Remove line
                      </Button>
                    </div>
                  ))}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={lines.length >= 100}
                  onClick={() =>
                    setLines((previous) => [
                      ...previous,
                      createDraftLine(),
                    ])
                  }
                >
                  Add another line
                </Button>
              </section>

              <ValidationNotice
                message={localError}
              />

              <MutationNotice
                message={mutation.message}
                blocked={mutation.blocked}
              />

              <div className="finance__drawer-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onClose}
                  disabled={mutation.busy}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  loading={mutation.busy}
                >
                  {invoice
                    ? 'Save changes'
                    : 'Save draft invoice'}
                </Button>
              </div>
            </div>
          </fieldset>
        </form>
      )}

      {options.state.kind !== 'ready' && (
        <div className="finance__drawer-actions">
          <Button
            variant="secondary"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      )}
    </div>
  );
}

function CashDrawer({
  open,
  invoice,
  onClose,
  onSaved,
}: {
  open: boolean;
  invoice?: FinanceTransaction;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Drawer
      open={open}
      title={
        invoice
          ? 'Record invoice payment'
          : 'Record income or expense'
      }
      subtitle={
        invoice
          ? `${invoice.reference_number} · Outstanding ${financeMoney(
              invoice.outstanding_amount,
            )}`
          : 'Record money already received or paid'
      }
      onClose={onClose}
    >
      {open && (
        <CashForm
          invoice={invoice}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Drawer>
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
  const options = useFinanceQuery(
    '/options',
    optionsSchema,
  );
  const mutation = useFinanceMutation();
  const [requestId] = useState(() =>
    crypto.randomUUID(),
  );

  const [customer, setCustomer] = useState<{
    id: number;
    name: string;
  } | null>(null);

  return (
    <div className="finance__drawer">
      <RequiredNote />

      <p className="finance__drawer-intro">
        This records an existing financial transaction.
        It does not process a bank transfer or card
        payment.
      </p>

      <QueryNotice
        state={options.state}
        retry={options.reload}
      />

      {options.state.kind === 'ready' && (
        <form
          className="finance__drawer-form"
          onSubmit={(event) => {
            event.preventDefault();

            const data = new FormData(
              event.currentTarget,
            );

            const common = {
              request_id: requestId,
              amount: financeText(data, 'amount'),
              occurred_on: financeText(
                data,
                'occurred_on',
              ),
              description:
                financeText(data, 'description') ||
                null,
            };

            const body = invoice
              ? {
                  ...common,
                  invoice_id:
                    invoice.transaction_id,
                }
              : {
                  ...common,
                  kind: financeText(data, 'kind'),
                  branch_id: Number(
                    financeText(
                      data,
                      'branch_id',
                    ),
                  ),
                  ...(customer
                    ? {
                        customer_id: customer.id,
                      }
                    : {}),
                };

            void mutation.run(
              () =>
                financeRequest(
                  invoice
                    ? '/payments'
                    : '/cash',
                  detailSchema,
                  {
                    method: 'POST',
                    body,
                  },
                ),
              onSaved,
            );
          }}
        >
          <fieldset
            className="finance__fieldset"
            disabled={
              mutation.busy || mutation.blocked
            }
          >
            <div className="finance__drawer-form">
              {!invoice && (
                <>
                  <section className="finance__drawer-section">
                    <div className="finance__grid">
                      <Field
                        label="Type"
                        required
                      >
                        <Select
                          name="kind"
                          required
                          defaultValue="income"
                        >
                          <option value="income">
                            Other income
                          </option>
                          <option value="expense">
                            Expense
                          </option>
                        </Select>
                      </Field>

                      <Field
                        label="Branch"
                        required
                      >
                        <Select
                          name="branch_id"
                          required
                          defaultValue=""
                        >
                          <option value="">
                            Select a branch
                          </option>

                          {options.state.data.branches.map(
                            (branch) => (
                              <option
                                key={
                                  branch.branch_id
                                }
                                value={
                                  branch.branch_id
                                }
                              >
                                {
                                  branch.branch_name
                                }
                              </option>
                            ),
                          )}
                        </Select>
                      </Field>
                    </div>
                  </section>

                  <section className="finance__drawer-section">
                    <h3 className="finance__section-title">
                      Client
                    </h3>

                    <p className="finance__section-description">
                      Linking a client is optional for
                      other income and expense records.
                    </p>

                    <CustomerPicker
                      value={customer}
                      onChange={setCustomer}
                    />
                  </section>
                </>
              )}

              <section className="finance__drawer-section">
                <div className="finance__grid">
                  <Field
                    label="Amount (ZAR)"
                    required
                  >
                    <Input
                      name="amount"
                      required
                      inputMode="decimal"
                      pattern="[0-9]+([.][0-9]{1,2})?"
                      title="Enter a positive amount with up to two decimal places."
                      placeholder="0.00"
                      defaultValue={
                        invoice?.outstanding_amount ??
                        ''
                      }
                    />
                  </Field>

                  <Field
                    label="Transaction date"
                    required
                  >
                    <Input
                      type="date"
                      name="occurred_on"
                      required
                      min={
                        invoice?.issue_date ??
                        '2000-01-01'
                      }
                      max={
                        options.state.data.today
                      }
                      defaultValue={
                        options.state.data.today
                      }
                    />
                  </Field>
                </div>

                <Field
                  label="Description"
                  optional
                >
                  <Textarea
                    name="description"
                    maxLength={2000}
                    placeholder="Add a note about this transaction"
                  />
                </Field>
              </section>

              <MutationNotice
                message={mutation.message}
                blocked={mutation.blocked}
              />

              <div className="finance__drawer-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onClose}
                  disabled={mutation.busy}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  loading={mutation.busy}
                >
                  {invoice
                    ? 'Record payment'
                    : 'Save transaction'}
                </Button>
              </div>
            </div>
          </fieldset>
        </form>
      )}

      {options.state.kind !== 'ready' && (
        <div className="finance__drawer-actions">
          <Button
            variant="secondary"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      )}
    </div>
  );
}

function TransactionActionDrawer({
  open,
  transaction,
  action,
  onClose,
  onSaved,
}: {
  open: boolean;
  transaction: FinanceTransaction;
  action: 'issue' | 'void';
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Drawer
      open={open}
      title={
        action === 'issue'
          ? 'Issue invoice'
          : 'Void record'
      }
      subtitle={`${transaction.reference_number} · ${financeMoney(
        transaction.amount,
      )}`}
      onClose={onClose}
    >
      {open && (
        <TransactionActionForm
          transaction={transaction}
          action={action}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Drawer>
  );
}

function TransactionActionForm({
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
    <div className="finance__drawer">
      {action === 'void' && <RequiredNote />}

      <p className="finance__drawer-intro">
        {action === 'issue'
          ? 'Issuing freezes the invoice contents. Check the client, dates and line items before confirming.'
          : 'Voiding corrects an erroneous record while keeping its history. It does not send a refund. An invoice with posted payments cannot be voided.'}
      </p>

      <form
        className="finance__drawer-form"
        onSubmit={(event) => {
          event.preventDefault();

          const data = new FormData(
            event.currentTarget,
          );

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
                    expected_revision:
                      transaction.revision,
                    ...(action === 'void'
                      ? {
                          reason: financeText(
                            data,
                            'reason',
                          ),
                        }
                      : {}),
                  },
                },
              ),
            onSaved,
          );
        }}
      >
        <fieldset
          className="finance__fieldset"
          disabled={
            mutation.busy || mutation.blocked
          }
        >
          <div className="finance__drawer-form">
            {action === 'void' && (
              <Field label="Reason" required>
                <Textarea
                  name="reason"
                  required
                  maxLength={500}
                  placeholder="Explain why this record must be voided"
                />
              </Field>
            )}

            <MutationNotice
              message={mutation.message}
              blocked={mutation.blocked}
            />

            <div className="finance__drawer-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={mutation.busy}
              >
                Cancel
              </Button>

              <Button
                type="submit"
                variant={
                  action === 'void'
                    ? 'danger'
                    : 'primary'
                }
                loading={mutation.busy}
              >
                {action === 'issue'
                  ? 'Confirm issue'
                  : 'Confirm void'}
              </Button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

function statusTone(
  status: string,
  overdue: boolean,
): StatusTone {
  if (overdue) return 'danger';

  switch (status) {
    case 'paid':
    case 'posted':
      return 'success';

    case 'part_paid':
    case 'issued':
      return 'info';

    case 'unpaid':
      return 'warning';

    case 'draft':
    case 'void':
    default:
      return 'neutral';
  }
}

function statusLabel(status: string) {
  return status.replaceAll('_', ' ');
}

function transactionDisplayStatus(
  transaction: FinanceTransaction,
) {
  return transaction.kind === 'invoice'
    ? transaction.payment_status
    : transaction.status;
}

function TransactionTable({
  transactions,
  onOpen,
}: {
  transactions: FinanceTransaction[];
  onOpen: (id: number) => void;
}) {
  if (transactions.length === 0) {
    return (
      <p className="finance__muted">
        No transactions found.
      </p>
    );
  }

  return (
    <div className="finance__table-wrap">
      <Table
        caption="Finance transactions"
        columns={[
          {
            key: 'reference',
            label: 'Reference',
          },
          {
            key: 'type',
            label: 'Type',
          },
          {
            key: 'customer',
            label: 'Client',
          },
          {
            key: 'status',
            label: 'Status',
          },
          {
            key: 'amount',
            label: 'Amount',
            align: 'right',
          },
          {
            key: 'outstanding',
            label: 'Outstanding',
            align: 'right',
          },
        ]}
      >
        {transactions.map((transaction) => {
          const displayStatus =
            transactionDisplayStatus(transaction);

          return (
            <TableRow
              key={transaction.transaction_id}
              onClick={() =>
                onOpen(
                  transaction.transaction_id,
                )
              }
            >
              <TableCell>
                <strong>
                  {transaction.reference_number}
                </strong>
              </TableCell>

              <TableCell muted>
                {transaction.kind}

                <div className="finance__muted">
                  {transaction.occurred_on}
                </div>
              </TableCell>

              <TableCell muted>
                {transaction.customer_name ?? '—'}
              </TableCell>

              <TableCell>
                <StatusDot
                  tone={statusTone(
                    displayStatus,
                    transaction.overdue,
                  )}
                >
                  {statusLabel(displayStatus)}
                </StatusDot>
              </TableCell>

              <TableCell align="right" numeric>
                {financeMoney(
                  transaction.amount,
                )}
              </TableCell>

              <TableCell align="right" numeric>
                {transaction.kind === 'invoice'
                  ? financeMoney(
                      transaction.outstanding_amount,
                    )
                  : '—'}
              </TableCell>
            </TableRow>
          );
        })}
      </Table>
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
    <Panel
      title="Payment history"
      subtitle="Includes voided payments. Only posted payments reduce the invoice balance."
    >
      <QueryNotice
        state={query.state}
        retry={query.reload}
      />

      {query.state.kind === 'ready' && (
        <>
          <TransactionTable
            transactions={
              query.state.data.transactions
            }
            onOpen={onOpen}
          />

          <Pagination
            pagination={
              query.state.data.pagination
            }
            onChange={setOffset}
          />
        </>
      )}
    </Panel>
  );
}

function TransactionDetailReady({
  detail,
  id,
  version,
  action,
  canManage,
  onBack,
  onOpen,
  onRefresh,
  onActionChange,
}: {
  detail: FinanceDetail;
  id: number;
  version: number;
  action: DetailAction;
  canManage: boolean;
  onBack: () => void;
  onOpen: (id: number) => void;
  onRefresh: () => void;
  onActionChange: (
    action: DetailAction,
  ) => void;
}) {
  const transaction = detail.transaction;
  const displayStatus =
    transactionDisplayStatus(transaction);

  return (
    <>
      <Actions>
        <Button
          variant="secondary"
          size="sm"
          onClick={onBack}
        >
          Back to transactions
        </Button>

        <Button
          variant="secondary"
          size="sm"
          onClick={onRefresh}
        >
          Refresh
        </Button>
      </Actions>

      <Panel
        title={transaction.reference_number}
        subtitle={`${transaction.kind} · ${transaction.branch_name}`}
        actions={
          <StatusDot
            tone={statusTone(
              displayStatus,
              transaction.overdue,
            )}
          >
            {statusLabel(displayStatus)}
          </StatusDot>
        }
      >
        <dl className="finance__facts">
          <div>
            <dt>Client</dt>
            <dd>
              {transaction.customer_name ?? '—'}
            </dd>
          </div>

          <div>
            <dt>Amount</dt>
            <dd>
              {financeMoney(transaction.amount)}
            </dd>
          </div>

          <div>
            <dt>Transaction date</dt>
            <dd>{transaction.occurred_on}</dd>
          </div>

          {transaction.kind === 'invoice' && (
            <>
              <div>
                <dt>Invoice date</dt>
                <dd>{transaction.issue_date}</dd>
              </div>

              <div>
                <dt>Due date</dt>
                <dd>{transaction.due_date}</dd>
              </div>

              <div>
                <dt>Paid</dt>
                <dd>
                  {financeMoney(
                    transaction.paid_amount,
                  )}
                </dd>
              </div>

              <div>
                <dt>Outstanding</dt>
                <dd>
                  {financeMoney(
                    transaction.outstanding_amount,
                  )}
                </dd>
              </div>

              <div>
                <dt>Payment state</dt>
                <dd>
                  {statusLabel(
                    transaction.payment_status,
                  )}

                  {transaction.overdue
                    ? ' — overdue'
                    : ''}
                </dd>
              </div>
            </>
          )}

          <div>
            <dt>Recorded by</dt>
            <dd>
              {transaction.recorded_by_name ??
                '—'}
            </dd>
          </div>
        </dl>

        {transaction.description && (
          <div className="finance__description-block">
            <span className="kicker">
              Description
            </span>

            <p className="finance__description">
              {transaction.description}
            </p>
          </div>
        )}

        {transaction.status === 'void' && (
          <div className="finance__error finance__void-notice">
            <p>
              <strong>Voided:</strong>{' '}
              {transaction.void_reason}
            </p>

            <p>
              {financeDate(
                transaction.voided_at,
              )}
            </p>
          </div>
        )}

        {transaction.invoice_id && (
          <Actions spacing="normal">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                onOpen(transaction.invoice_id!)
              }
            >
              Open linked invoice
            </Button>
          </Actions>
        )}

        {detail.lines.length > 0 && (
          <div className="finance__table-wrap finance__actions--wide">
            <Table
              caption="Invoice line items"
              columns={[
                {
                  key: 'description',
                  label: 'Description',
                },
                {
                  key: 'quantity',
                  label: 'Quantity',
                },
                {
                  key: 'unit-price',
                  label: 'Unit price',
                  align: 'right',
                },
                {
                  key: 'total',
                  label: 'Total',
                  align: 'right',
                },
              ]}
            >
              {detail.lines.map((line) => (
                <TableRow key={line.line_id}>
                  <TableCell>
                    {line.description}
                  </TableCell>

                  <TableCell numeric muted>
                    {line.quantity}
                  </TableCell>

                  <TableCell
                    align="right"
                    numeric
                  >
                    {financeMoney(
                      line.unit_price,
                    )}
                  </TableCell>

                  <TableCell
                    align="right"
                    numeric
                  >
                    {financeMoney(
                      line.line_total,
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </Table>
          </div>
        )}

        {canManage && (
          <Actions spacing="wide">
            {transaction.kind === 'invoice' &&
              transaction.status ===
                'draft' && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onActionChange('edit')
                    }
                  >
                    Edit draft
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      onActionChange('issue')
                    }
                  >
                    Issue invoice
                  </Button>
                </>
              )}

            {transaction.kind === 'invoice' &&
              transaction.status ===
                'issued' &&
              Number(
                transaction.outstanding_amount,
              ) > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    onActionChange('payment')
                  }
                >
                  Record payment
                </Button>
              )}

            {transaction.status !== 'void' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  onActionChange('void')
                }
              >
                Void record
              </Button>
            )}
          </Actions>
        )}
      </Panel>

      <InvoiceDrawer
        open={canManage && action === 'edit'}
        initial={detail}
        onClose={() => onActionChange(null)}
        onSaved={onRefresh}
      />

      <CashDrawer
        open={
          canManage && action === 'payment'
        }
        invoice={transaction}
        onClose={() => onActionChange(null)}
        onSaved={onRefresh}
      />

      <TransactionActionDrawer
        open={canManage && action === 'issue'}
        transaction={transaction}
        action="issue"
        onClose={() => onActionChange(null)}
        onSaved={onRefresh}
      />

      <TransactionActionDrawer
        open={canManage && action === 'void'}
        transaction={transaction}
        action="void"
        onClose={() => onActionChange(null)}
        onSaved={onRefresh}
      />

      {transaction.kind === 'invoice' && (
        <PaymentHistory
          key={id}
          invoiceId={id}
          version={version}
          onOpen={onOpen}
        />
      )}
    </>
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
  const [action, setAction] =
    useState<DetailAction>(null);

  const query = useFinanceQuery(
    `/transactions/${id}`,
    detailSchema,
    version,
  );

  function refresh() {
    setAction(null);
    setVersion((value) => value + 1);
    onChanged();
  }

  return (
    <div className="finance__stack">
      {query.state.kind !== 'ready' && (
        <>
          <Actions>
            <Button
              variant="secondary"
              size="sm"
              onClick={onBack}
            >
              Back to transactions
            </Button>
          </Actions>

          <QueryNotice
            state={query.state}
            retry={query.reload}
          />
        </>
      )}

      {query.state.kind === 'ready' && (
        <TransactionDetailReady
          detail={query.state.data}
          id={id}
          version={version}
          action={action}
          canManage={canManage}
          onBack={onBack}
          onOpen={onOpen}
          onRefresh={refresh}
          onActionChange={setAction}
        />
      )}
    </div>
  );
}

function FinanceOverviewReady({
  data,
}: {
  data: z.infer<typeof overviewSchema>;
}) {
  return (
    <>
      <div className="finance__kpis">
        <div className="finance__kpi">
          <span className="finance__kpi-label">
            Cash in
          </span>

          <span className="finance__kpi-value">
            {financeMoney(
              data.cash.cash_in,
            )}
          </span>

          <span className="finance__kpi-meta">
            Recorded inflows in period
          </span>
        </div>

        <div className="finance__kpi">
          <span className="finance__kpi-label">
            Cash out
          </span>

          <span className="finance__kpi-value">
            {financeMoney(
              data.cash.cash_out,
            )}
          </span>

          <span className="finance__kpi-meta">
            Recorded outflows in period
          </span>
        </div>

        <div
          className={[
            'finance__kpi',
            Number(
              data.receivables_now.outstanding,
            ) > 0
              ? 'finance__kpi--warning'
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="finance__kpi-label">
            Outstanding
          </span>

          <span className="finance__kpi-value">
            {financeMoney(
              data.receivables_now.outstanding,
            )}
          </span>

          <span className="finance__kpi-meta">
            Current across all issued invoices
          </span>
        </div>

        <div
          className={[
            'finance__kpi',
            Number(
              data.receivables_now.overdue,
            ) > 0
              ? 'finance__kpi--danger'
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="finance__kpi-label">
            Overdue
          </span>

          <span className="finance__kpi-value">
            {financeMoney(
              data.receivables_now.overdue,
            )}
          </span>

          <span className="finance__kpi-meta">
            Invoices past their due date
          </span>
        </div>
      </div>

      <div className="finance__kpi-secondary">
        <div>
          <span>Net cash movement</span>

          <strong>
            {financeMoney(
              data.cash.net_cash_movement,
            )}
          </strong>
        </div>

        <div>
          <span>Open invoices</span>

          <strong>
            {
              data.receivables_now
                .open_invoice_count
            }
          </strong>
        </div>

        <div>
          <span>Updated</span>

          <strong>
            {financeDate(data.as_of)}
          </strong>
        </div>
      </div>

      <p className="finance__footnote">
        Net cash movement is not a bank balance.
        Draft and void records are excluded.
      </p>
    </>
  );
}

function FinanceOverview({
  version,
}: {
  version: number;
}) {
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
    <Panel
      title="Overview"
      subtitle={`Cash from ${range.from_date} to ${range.to_date}`}
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={query.reload}
        >
          Refresh
        </Button>
      }
    >
      <form
        className="finance__filters finance__panel-gap"
        onSubmit={(event) => {
          event.preventDefault();

          const data = new FormData(
            event.currentTarget,
          );

          setRange({
            from_date: financeText(
              data,
              'from_date',
            ),
            to_date: financeText(
              data,
              'to_date',
            ),
          });
        }}
      >
        <Field label="From">
          <Input
            name="from_date"
            type="date"
            required
            min="2000-01-01"
            max={today}
            defaultValue={range.from_date}
          />
        </Field>

        <Field label="To">
          <Input
            name="to_date"
            type="date"
            required
            min="2000-01-01"
            max={today}
            defaultValue={range.to_date}
          />
        </Field>

        <div className="finance__filters-actions">
          <Button
            type="submit"
            variant="primary"
            size="sm"
          >
            Apply period
          </Button>
        </div>
      </form>

      <QueryNotice
        state={query.state}
        retry={query.reload}
      />

      {query.state.kind === 'ready' && (
        <FinanceOverviewReady
          data={query.state.data}
        />
      )}
    </Panel>
  );
}

function FinanceAuditReady({
  data,
  onOffsetChange,
}: {
  data: z.infer<typeof auditSchema>;
  onOffsetChange: (offset: number) => void;
}) {
  return (
    <>
      {data.events.length === 0 ? (
        <EmptyState
          title="No audit events"
          description="Changes to finance records will appear here."
        />
      ) : (
        <div className="finance__table-wrap">
          <Table
            caption="Finance audit events"
            columns={[
              {
                key: 'time',
                label: 'Time',
              },
              {
                key: 'actor',
                label: 'Actor',
              },
              {
                key: 'action',
                label: 'Action',
              },
              {
                key: 'record',
                label: 'Record',
              },
              {
                key: 'description',
                label: 'Description',
              },
            ]}
          >
            {data.events.map(
              (auditEvent) => (
                <TableRow
                  key={
                    auditEvent.audit_log_id
                  }
                >
                  <TableCell muted>
                    {financeDate(
                      auditEvent.action_date,
                    )}
                  </TableCell>

                  <TableCell>
                    {auditEvent.actor_name ??
                      '—'}
                  </TableCell>

                  <TableCell>
                    <StatusDot
                      tone={
                        auditEvent.action ===
                        'CREATE'
                          ? 'success'
                          : auditEvent.action ===
                              'DELETE'
                            ? 'danger'
                            : 'info'
                      }
                    >
                      {auditEvent.action}
                    </StatusDot>
                  </TableCell>

                  <TableCell muted>
                    #{auditEvent.entity_id}
                  </TableCell>

                  <TableCell muted>
                    {auditEvent.description ??
                      '—'}
                  </TableCell>
                </TableRow>
              ),
            )}
          </Table>
        </div>
      )}

      <Pagination
        pagination={data.pagination}
        onChange={onOffsetChange}
      />
    </>
  );
}

function FinanceAudit({
  version,
}: {
  version: number;
}) {
  const [offset, setOffset] = useState(0);
  const [transactionId, setTransactionId] =
    useState('');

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
    <Panel
      title="Finance audit history"
      subtitle="Every change to a finance record is logged here."
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={query.reload}
        >
          Refresh
        </Button>
      }
    >
      <form
        className="finance__filters finance__panel-gap"
        onSubmit={(event) => {
          event.preventDefault();

          const data = new FormData(
            event.currentTarget,
          );

          setTransactionId(
            financeText(data, 'id'),
          );
          setOffset(0);
        }}
      >
        <Field label="Transaction ID (optional)">
          <Input
            name="id"
            inputMode="numeric"
            pattern="[1-9][0-9]*"
            placeholder="All records"
          />
        </Field>

        <div className="finance__filters-actions">
          <Button
            type="submit"
            variant="primary"
            size="sm"
          >
            Apply
          </Button>
        </div>
      </form>

      <QueryNotice
        state={query.state}
        retry={query.reload}
      />

      {query.state.kind === 'ready' && (
        <FinanceAuditReady
          data={query.state.data}
          onOffsetChange={setOffset}
        />
      )}
    </Panel>
  );
}

function TransactionFilters({
  onApply,
  onClear,
}: {
  onApply: (
    filters: Record<string, string>,
  ) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] =
    useState(false);

  return (
    <form
      className={
        expanded
          ? 'finance__transaction-filters is-expanded'
          : 'finance__transaction-filters'
      }
      aria-label="Transaction filters"
      onSubmit={(event) => {
        event.preventDefault();

        const data = new FormData(
          event.currentTarget,
        );

        const nextFilters: Record<
          string,
          string
        > = {};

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

          if (value) {
            nextFilters[name] = value;
          }
        }

        onApply(nextFilters);
      }}
    >
      <div className="finance__filter-primary">
        <label className="finance__filter-control finance__filter-control--search">
          <span className="sr-only">
            Search transactions
          </span>

          <Input
            name="q"
            maxLength={200}
            placeholder="Search transactions"
          />
        </label>

        <label className="finance__filter-control">
          <span className="sr-only">
            Transaction type
          </span>

          <Select name="kind" defaultValue="">
            <option value="">All types</option>
            <option value="invoice">
              Invoices
            </option>
            <option value="payment">
              Payments
            </option>
            <option value="income">
              Other income
            </option>
            <option value="expense">
              Expenses
            </option>
          </Select>
        </label>

        <label className="finance__filter-control">
          <span className="sr-only">
            Transaction state
          </span>

          <Select name="status" defaultValue="">
            <option value="">All states</option>
            <option value="draft">Draft</option>
            <option value="issued">Issued</option>
            <option value="posted">Posted</option>
            <option value="void">Void</option>
          </Select>
        </label>

        <div className="finance__filter-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls="finance-secondary-filters"
            onClick={() =>
              setExpanded((value) => !value)
            }
          >
            {expanded
              ? 'Fewer filters'
              : 'More filters'}
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="sm"
          >
            Apply
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={(event) => {
              event.currentTarget.form?.reset();
              setExpanded(false);
              onClear();
            }}
          >
            Clear
          </Button>
        </div>
      </div>

      {expanded ? (
        <div
          id="finance-secondary-filters"
          className="finance__filter-secondary"
        >
          <Field label="Payment state">
            <Select
              name="payment_status"
              defaultValue=""
            >
              <option value="">
                All payment states
              </option>
              <option value="unpaid">
                Unpaid
              </option>
              <option value="part_paid">
                Part paid
              </option>
              <option value="paid">
                Paid
              </option>
            </Select>
          </Field>

          <Field label="Due state">
            <Select
              name="overdue"
              defaultValue=""
            >
              <option value="">
                All due states
              </option>
              <option value="true">
                Overdue only
              </option>
              <option value="false">
                Not overdue
              </option>
            </Select>
          </Field>

          <Field label="From">
            <Input
              name="from_date"
              type="date"
            />
          </Field>

          <Field label="To">
            <Input
              name="to_date"
              type="date"
            />
          </Field>
        </div>
      ) : null}
    </form>
  );
}

function TransactionListReady({
  data,
  onOpen,
  onOffsetChange,
}: {
  data: z.infer<typeof transactionsSchema>;
  onOpen: (id: number) => void;
  onOffsetChange: (offset: number) => void;
}) {
  return (
    <>
      <TransactionTable
        transactions={data.transactions}
        onOpen={onOpen}
      />

      <Pagination
        pagination={data.pagination}
        onChange={onOffsetChange}
      />
    </>
  );
}

function FinanceWorkspace({
  permissions,
}: {
  permissions: string[];
}) {
  const canManage =
    permissions.includes('finance.manage');
  const canAudit =
    permissions.includes('audit.read');

  const [view, setView] =
    useState<FinanceView>('transactions');

  const [version, setVersion] = useState(0);
  const [offset, setOffset] = useState(0);

  const [selectedId, setSelectedId] =
    useState<number | null>(null);

  const [creationAction, setCreationAction] =
    useState<CreationAction>(null);

  const [filters, setFilters] = useState<
    Record<string, string>
  >({});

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

  function savedCreation() {
    setCreationAction(null);
    setOffset(0);
    changed();
  }

  const tabs: Array<{
    value: FinanceView;
    label: string;
  }> = [
    {
      value: 'transactions',
      label: 'Transactions',
    },
    {
      value: 'audit',
      label: 'Finance audit',
    },
  ];

  return (
    <section className="finance">
      <PageHeader
        title="Finance"
        description="Invoices, payments and cash records · ZAR"
        actions={
          canManage &&
          view === 'transactions' &&
          selectedId === null ? (
            <Actions>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  setCreationAction('invoice')
                }
              >
                Create invoice
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setCreationAction('cash')
                }
              >
                Record income / expense
              </Button>
            </Actions>
          ) : undefined
        }
      />

      <nav
        className="finance__tabs"
        aria-label="Finance sections"
        role="tablist"
      >
        {tabs
          .filter(
            (tab) =>
              tab.value !== 'audit' ||
              canAudit,
          )
          .map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              className={
                view === tab.value
                  ? 'finance__tab is-active'
                  : 'finance__tab'
              }
              aria-selected={
                view === tab.value
              }
              onClick={() => {
                setView(tab.value);
                setSelectedId(null);
                setCreationAction(null);
              }}
            >
              {tab.label}
            </button>
          ))}
      </nav>

      <div className="finance__content">
        {view === 'audit' ? (
          canAudit ? (
            <FinanceAudit
              version={version}
            />
          ) : (
            <Panel>
              <EmptyState
                title="Audit access unavailable"
                description="You do not have permission to view the finance audit trail."
              />
            </Panel>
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
            <FinanceOverview
              version={version}
            />

            <Panel
              title="Transactions"
              subtitle="Invoices, payments, income and expenses."
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={changed}
                >
                  Refresh
                </Button>
              }
            >
              <TransactionFilters
                onApply={(nextFilters) => {
                  setFilters(nextFilters);
                  setOffset(0);
                }}
                onClear={() => {
                  setFilters({});
                  setOffset(0);
                }}
              />

              <QueryNotice
                state={list.state}
                retry={list.reload}
              />

              {list.state.kind ===
                'ready' && (
                <TransactionListReady
                  data={list.state.data}
                  onOpen={setSelectedId}
                  onOffsetChange={
                    setOffset
                  }
                />
              )}
            </Panel>
          </>
        )}
      </div>

      <InvoiceDrawer
        open={
          canManage &&
          creationAction === 'invoice'
        }
        onClose={() =>
          setCreationAction(null)
        }
        onSaved={savedCreation}
      />

      <CashDrawer
        open={
          canManage &&
          creationAction === 'cash'
        }
        onClose={() =>
          setCreationAction(null)
        }
        onSaved={savedCreation}
      />
    </section>
  );
}

export default function FinancePage({
  businessId,
  permissions,
}: Props) {
  if (
    !permissions.includes('finance.read')
  ) {
    return (
      <section className="finance">
        <PageHeader
          title="Finance"
          description="Invoices, payments and cash records · ZAR"
        />

        <Panel>
          <EmptyState
            title="Finance access unavailable"
            description="You do not have permission to view Finance."
          />
        </Panel>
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
