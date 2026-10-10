import { useRef, useState } from 'react';

import {
  ReportsApiError,
  catalogSchema,
  dashboardSchema,
  historySchema,
  previewSchema,
  readPendingReport,
  reportCell,
  reportLabel,
  reportMoney,
  reportPath,
  reportTime,
  reportsRequest,
  savedSchema,
} from '../../lib/reportsApi';

import type {
  GenerationInput,
  ReportData,
  ReportFilters,
  ReportPagination,
  ReportTemplate,
  ReportType,
  SavedReport,
} from '../../lib/reportsApi';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';

import {
  useReportDownload,
  useReportQuery,
} from './useReports';

import {
  CashMovementChart,
  MonthlyRecordsChart,
  StatusBarChart,
} from './charts';

import './reports.css';

type Props = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

type Tab = 'dashboard' | 'builder' | 'history';

type DraftFilters = {
  from_date: string;
  to_date: string;
  q: string;
  status: string;
};

const emptyFilters: DraftFilters = {
  from_date: '',
  to_date: '',
  q: '',
  status: '',
};

function Notice({
  state,
  retry,
}: {
  state: {
    kind: string;
    message?: string;
  };
  retry: () => void;
}) {
  if (state.kind === 'loading') {
    return (
      <p className="reports__notice" role="status">
        Loading reports…
      </p>
    );
  }

  if (state.kind !== 'error') {
    return null;
  }

  return (
    <div className="reports__error" role="alert">
      <p>{state.message}</p>

      <Button
        variant="secondary"
        size="sm"
        onClick={retry}
      >
        Try again
      </Button>
    </div>
  );
}

function Pager({
  page,
  change,
}: {
  page: ReportPagination;
  change: (offset: number) => void;
}) {
  const first =
    page.total === 0
      ? 0
      : Math.min(page.offset + 1, page.total);

  const last = Math.min(
    page.offset + page.limit,
    page.total,
  );

  return (
    <div className="reports__pagination">
      <span>
        {page.total === 0
          ? 'No records'
          : `${first}–${last} of ${page.total}`}
      </span>

      <div className="reports__actions">
        <Button
          variant="secondary"
          size="sm"
          disabled={page.offset === 0}
          onClick={() =>
            change(
              Math.max(
                0,
                page.offset - page.limit,
              ),
            )
          }
        >
          Previous
        </Button>

        <Button
          variant="secondary"
          size="sm"
          disabled={
            page.offset + page.limit >= page.total
          }
          onClick={() =>
            change(page.offset + page.limit)
          }
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function Summary({
  type,
  summary,
}: {
  type: ReportType;
  summary: ReportData['summary'];
}) {
  const cards: Array<{
    label: string;
    value: string;
    tone?: string;
  }> = [
    {
      label: 'Total records',
      value: String(summary.total),
    },
  ];

  if (
    [
      'invoices',
      'tasks',
      'compliance',
      'actions',
    ].includes(type)
  ) {
    cards.push({
      label: 'Overdue items',
      value: String(summary.overdue),
      tone:
        summary.overdue > 0
          ? 'reports__kpi--danger'
          : undefined,
    });
  }

  if (type === 'invoices') {
    cards.push(
      {
        label: 'Paid',
        value: reportMoney(
          summary.paid_amount,
        ),
        tone: 'reports__kpi--positive',
      },
      {
        label: 'Outstanding',
        value: reportMoney(
          summary.outstanding_amount,
        ),
        tone: 'reports__kpi--warning',
      },
    );
  }

  if (type === 'cash') {
    cards.push(
      {
        label: 'Cash received',
        value: reportMoney(summary.cash_in),
        tone: 'reports__kpi--positive',
      },
      {
        label: 'Cash paid',
        value: reportMoney(summary.cash_out),
        tone: 'reports__kpi--outgoing',
      },
      {
        label: 'Net movement',
        value: reportMoney(
          summary.net_cash_movement,
        ),
      },
    );
  }

  return (
    <div className="reports__kpis">
      {cards.map((card) => (
        <div
          className={[
            'reports__kpi',
            card.tone,
          ]
            .filter(Boolean)
            .join(' ')}
          key={card.label}
        >
          <span className="reports__kpi-label">
            {card.label}
          </span>

          <span className="reports__kpi-value">
            {card.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function StatusChart({
  counts,
}: {
  counts: Record<string, number>;
}) {
  return (
    <div className="reports__chart">
      <h3 className="reports__chart-title">
        Status overview
      </h3>

      <StatusBarChart counts={counts} />
    </div>
  );
}

function Trend({
  type,
  monthly,
}: {
  type: ReportType;
  monthly: ReportData['monthly'];
}) {
  const [mode, setMode] = useState<
    'records' | 'cash'
  >(type === 'cash' ? 'cash' : 'records');

  const showCash =
    type === 'cash' && mode === 'cash';

  return (
    <div className="reports__chart">
      <div className="reports__module-head">
        <h3 className="reports__chart-title">
          Monthly activity
        </h3>

        {type === 'cash' && (
          <label className="reports__field reports__chart-measure">
            <span>Measure</span>

            <select
              value={mode}
              onChange={(event) =>
                setMode(
                  event.target.value === 'cash'
                    ? 'cash'
                    : 'records',
                )
              }
            >
              <option value="cash">
                Cash received and paid
              </option>

              <option value="records">
                Record count
              </option>
            </select>
          </label>
        )}
      </div>

      {showCash ? (
        <CashMovementChart monthly={monthly} />
      ) : (
        <MonthlyRecordsChart
          monthly={monthly}
        />
      )}
    </div>
  );
}

function Rows({
  columns,
  rows,
  caption,
}: {
  columns: string[];
  rows: ReportData['rows'];
  caption?: string;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        title="No matching records"
        description="Try changing the filters or selecting a different period."
      />
    );
  }

  const tableColumns = columns.map(
    (column) => ({
      key: column,
      label: reportLabel(column),
    }),
  );

  return (
    <div className="reports__table-wrap">
      <Table
        columns={tableColumns}
        caption={
          caption ?? 'Report records'
        }
      >
        {rows.map((row, index) => (
          <TableRow key={index}>
            {columns.map((column) => (
              <TableCell key={column}>
                {reportCell(
                  column,
                  row[column],
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </Table>
    </div>
  );
}

function FilterDescription({
  filters,
  dateBasis,
}: {
  filters: ReportFilters;
  dateBasis: string;
}) {
  return (
    <p className="reports__module-meta">
      Period based on{' '}
      {reportLabel(dateBasis)}:{' '}
      {filters.from_date
        ? `${filters.from_date} to ${filters.to_date}`
        : 'all available dates'}.
      {filters.q
        ? ` Search: ${filters.q}.`
        : ''}
      {filters.status
        ? ` Status: ${filters.status}.`
        : ''}
    </p>
  );
}

function validRange(
  from: string,
  to: string,
) {
  if (Boolean(from) !== Boolean(to)) {
    return 'Supply both dates or leave both empty.';
  }

  if (from && from > to) {
    return 'The start date must be before the end date.';
  }

  if (
    from &&
    (Date.parse(to) -
      Date.parse(from)) /
      86400000 >
      366
  ) {
    return 'The reporting period cannot exceed 367 days.';
  }

  return '';
}

function moduleOverview(
  type: ReportType,
  summary: ReportData['summary'],
) {
  switch (type) {
    case 'cash':
      return `${summary.total} entries · ${reportMoney(
        summary.cash_in,
      )} received · ${reportMoney(
        summary.cash_out,
      )} paid`;

    case 'invoices':
      return `${summary.total} invoices · ${reportMoney(
        summary.outstanding_amount,
      )} outstanding`;

    case 'projects':
      return `${summary.total} projects`;

    case 'tasks':
      return `${summary.total} tasks`;

    case 'compliance':
      return `${summary.total} compliance records`;

    case 'actions':
      return `${summary.total} corrective actions`;

    case 'customers':
      return `${summary.total} customers`;

    case 'interactions':
      return `${summary.total} interactions`;
  }
}

function Dashboard({
  businessId,
  onBuild,
}: {
  businessId: number;
  onBuild: (
    type: ReportType,
  ) => void;
}) {
  const [range, setRange] =
    useState<ReportFilters>({});

  const [error, setError] =
    useState('');

  const query = useReportQuery(
    reportPath('/dashboard', range),
    dashboardSchema,
    businessId,
  );

  const modules =
    query.state.kind === 'ready'
      ? query.state.data.modules
      : {};

  const cash = modules.cash;
  const invoices = modules.invoices;

  const moduleOrder: ReportType[] = [
    'cash',
    'invoices',
    'projects',
    'tasks',
    'compliance',
    'actions',
    'customers',
    'interactions',
  ];

  const moduleRows = moduleOrder
    .map((type) => modules[type])
    .filter(
      (module) =>
        module !== undefined,
    );

  return (
    <div className="reports__stack">
      <Panel
        title="Performance overview"
        subtitle="Choose a period to review financial and operational activity."
      >
        <form
          className="reports__filters reports__filters--period"
          onSubmit={(event) => {
            event.preventDefault();

            const data = new FormData(
              event.currentTarget,
            );

            const from = String(
              data.get('from') ?? '',
            );

            const to = String(
              data.get('to') ?? '',
            );

            const problem =
              validRange(from, to);

            setError(problem);

            if (!problem) {
              setRange(
                from
                  ? {
                      from_date:
                        from,
                      to_date: to,
                    }
                  : {},
              );
            }
          }}
        >
          <label className="reports__field">
            <span>From</span>
            <input
              name="from"
              type="date"
            />
          </label>

          <label className="reports__field">
            <span>To</span>
            <input
              name="to"
              type="date"
            />
          </label>

          <div className="reports__filters-actions">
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
                setRange({});
                setError('');
              }}
            >
              Clear
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={query.reload}
            >
              Refresh
            </Button>
          </div>
        </form>

        {error && (
          <p
            className="reports__error"
            role="alert"
          >
            {error}
          </p>
        )}

        <Notice
          state={query.state}
          retry={query.reload}
        />
      </Panel>

      {query.state.kind ===
        'ready' && (
        <>
          <p className="reports__updated">
            Updated{' '}
            {reportTime(
              query.state.data.as_of,
            )}
          </p>

          <div className="reports__kpis reports__kpis--overview">
            <div className="reports__kpi reports__kpi--positive">
              <span className="reports__kpi-label">
                Cash received
              </span>

              <span className="reports__kpi-value">
                {reportMoney(
                  cash?.summary
                    .cash_in ?? '0',
                )}
              </span>

              <span className="reports__kpi-note">
                {cash?.summary
                  .total ?? 0}{' '}
                cash entries
              </span>
            </div>

            <div className="reports__kpi reports__kpi--outgoing">
              <span className="reports__kpi-label">
                Cash paid
              </span>

              <span className="reports__kpi-value">
                {reportMoney(
                  cash?.summary
                    .cash_out ?? '0',
                )}
              </span>

              <span className="reports__kpi-note">
                For the selected period
              </span>
            </div>

            <div className="reports__kpi reports__kpi--warning">
              <span className="reports__kpi-label">
                Outstanding invoices
              </span>

              <span className="reports__kpi-value">
                {reportMoney(
                  invoices?.summary
                    .outstanding_amount ??
                    '0',
                )}
              </span>

              <span className="reports__kpi-note">
                {invoices?.summary
                  .total ?? 0}{' '}
                invoices
              </span>
            </div>

            <div className="reports__kpi reports__kpi--danger">
              <span className="reports__kpi-label">
                Overdue invoices
              </span>

              <span className="reports__kpi-value">
                {invoices?.summary
                  .overdue ?? 0}
              </span>

              <span className="reports__kpi-note">
                Requires attention
              </span>
            </div>
          </div>

          <Panel
            title="Cash movement"
            subtitle="Cash received and paid during the selected period."
          >
            <CashMovementChart
              monthly={
                cash?.monthly ?? []
              }
            />
          </Panel>

          <Panel
            title="Business areas"
            subtitle="Open a focused report for detailed records and filters."
          >
            {!moduleRows.length ? (
              <EmptyState
                title="No reporting data available"
                description="No business areas are available with your current permissions."
              />
            ) : (
              <div className="reports__table-wrap">
                <Table
                  caption="Business area report summary"
                  columns={[
                    {
                      key: 'area',
                      label:
                        'Business area',
                    },
                    {
                      key: 'overview',
                      label: 'Overview',
                    },
                    {
                      key: 'attention',
                      label:
                        'Needs attention',
                      align: 'right',
                    },
                    {
                      key: 'action',
                      label: '',
                      align: 'right',
                    },
                  ]}
                >
                  {moduleRows.map(
                    (module) => (
                      <TableRow
                        key={
                          module.report_type
                        }
                      >
                        <TableCell>
                          <strong className="reports__area-name">
                            {reportLabel(
                              module.report_type,
                            )}
                          </strong>
                        </TableCell>

                        <TableCell muted>
                          {moduleOverview(
                            module.report_type,
                            module.summary,
                          )}
                        </TableCell>

                        <TableCell align="right">
                          {module.summary
                            .overdue > 0 ? (
                            <span className="reports__attention">
                              {
                                module
                                  .summary
                                  .overdue
                              }{' '}
                              overdue
                            </span>
                          ) : (
                            <span className="reports__quiet">
                              None
                            </span>
                          )}
                        </TableCell>

                        <TableCell align="right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              onBuild(
                                module.report_type,
                              )
                            }
                          >
                            Create report
                          </Button>
                        </TableCell>
                      </TableRow>
                    ),
                  )}
                </Table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

function Builder({
  template,
  businessId,
  canGenerate,
  maxRows,
  pending,
  persist,
  working,
  setWorking,
  onSaved,
}: {
  template: ReportTemplate;
  businessId: number;
  canGenerate: boolean;
  maxRows: number;
  pending: GenerationInput | null;
  persist: (
    input: GenerationInput | null,
  ) => boolean;
  working: boolean;
  setWorking: (
    value: boolean,
  ) => void;
  onSaved: (
    report: SavedReport,
  ) => void;
}) {
  const initial: DraftFilters = {
    ...emptyFilters,
    from_date:
      pending?.from_date ?? '',
    to_date:
      pending?.to_date ?? '',
    q: pending?.q ?? '',
    status:
      pending?.status ?? '',
  };

  const [draft, setDraft] =
    useState<DraftFilters>(
      initial,
    );

  const [applied, setApplied] =
    useState<DraftFilters>(
      initial,
    );

  const [title, setTitle] =
    useState(
      pending?.title ?? '',
    );

  const [offset, setOffset] =
    useState(0);

  const [message, setMessage] =
    useState('');

  const lock = useRef(false);

  const dirty =
    JSON.stringify(draft) !==
    JSON.stringify(applied);

  const query = useReportQuery(
    reportPath('/preview', {
      report_type:
        template.report_type,
      ...applied,
      limit: 25,
      offset,
    }),
    previewSchema,
    businessId,
  );

  function updateDraft(
    field: keyof DraftFilters,
    value: string,
  ) {
    setDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function generate() {
    if (
      lock.current ||
      !canGenerate
    ) {
      return;
    }

    if (
      !pending &&
      !title.trim()
    ) {
      setMessage(
        'Enter a report title.',
      );

      return;
    }

    const request: GenerationInput =
      pending ?? {
        report_type:
          template.report_type,

        title: title.trim(),

        request_id:
          crypto.randomUUID(),

        ...(applied.from_date
          ? {
              from_date:
                applied.from_date,
              to_date:
                applied.to_date,
            }
          : {}),

        ...(applied.q.trim()
          ? {
              q: applied.q.trim(),
            }
          : {}),

        ...(applied.status.trim()
          ? {
              status:
                applied.status.trim(),
            }
          : {}),
      };

    if (!persist(request)) {
      return;
    }

    lock.current = true;
    setWorking(true);
    setMessage('');

    let saved:
      | SavedReport
      | null = null;

    try {
      const result =
        await reportsRequest(
          '',
          savedSchema,
          businessId,
          {
            method: 'POST',
            body: request,
          },
        );

      saved = result.report;
      persist(null);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Generation failed.',
      );

      if (
        error instanceof
          ReportsApiError &&
        error.status === 400
      ) {
        persist(null);
      }
    } finally {
      lock.current = false;
      setWorking(false);
    }

    if (saved) {
      onSaved(saved);
    }
  }

  return (
    <div className="reports__stack">
      <Panel
        title="Report filters"
        subtitle="Set the criteria used for the live preview and saved report."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();

            const problem =
              validRange(
                draft.from_date,
                draft.to_date,
              );

            setMessage(problem);

            if (!problem) {
              setApplied({
                ...draft,
              });

              setOffset(0);
            }
          }}
        >
          <fieldset
            className="reports__filters"
            disabled={
              working ||
              Boolean(pending)
            }
          >
            <label className="reports__field">
              <span>From</span>

              <input
                type="date"
                value={
                  draft.from_date
                }
                onChange={(event) =>
                  updateDraft(
                    'from_date',
                    event.target.value,
                  )
                }
              />
            </label>

            <label className="reports__field">
              <span>To</span>

              <input
                type="date"
                value={
                  draft.to_date
                }
                onChange={(event) =>
                  updateDraft(
                    'to_date',
                    event.target.value,
                  )
                }
              />
            </label>

            <label className="reports__field">
              <span>Search</span>

              <input
                type="search"
                value={draft.q}
                maxLength={200}
                placeholder="Search report records"
                onChange={(event) =>
                  updateDraft(
                    'q',
                    event.target.value,
                  )
                }
              />
            </label>

            <label className="reports__field">
              <span>
                Status or type
              </span>

              <input
                value={
                  draft.status
                }
                maxLength={50}
                placeholder="For example: issued"
                onChange={(event) =>
                  updateDraft(
                    'status',
                    event.target.value,
                  )
                }
              />
            </label>

            <div className="reports__filters-actions">
              <Button
                type="submit"
                variant="primary"
                size="sm"
              >
                Apply filters
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDraft(
                    emptyFilters,
                  );

                  setApplied(
                    emptyFilters,
                  );

                  setOffset(0);
                  setMessage('');
                }}
              >
                Clear
              </Button>
            </div>
          </fieldset>
        </form>

        <FilterDescription
          filters={applied}
          dateBasis={
            template.date_basis
          }
        />

        {dirty && (
          <p className="reports__notice">
            Apply the changed filters before saving the report.
          </p>
        )}

        {message && (
          <p
            className="reports__error"
            role="alert"
          >
            {message}
          </p>
        )}
      </Panel>

      <Panel
        title="Live preview"
        subtitle="The summary covers every matching record. The table displays 25 records per page."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={working}
            onClick={
              query.reload
            }
          >
            Refresh
          </Button>
        }
      >
        <div className="reports__stack">
          <Notice
            state={query.state}
            retry={
              query.reload
            }
          />

          {query.state.kind ===
            'ready' && (
            <>
              <p className="reports__updated">
                Updated{' '}
                {reportTime(
                  query.state.data
                    .as_of,
                )}
              </p>

              <Summary
                type={
                  template.report_type
                }
                summary={
                  query.state.data
                    .summary
                }
              />

              <div className="reports__chart-grid">
                <StatusChart
                  counts={
                    query.state.data
                      .summary
                      .by_status
                  }
                />

                <Trend
                  type={
                    template.report_type
                  }
                  monthly={
                    query.state.data
                      .monthly
                  }
                />
              </div>

              <Rows
                columns={
                  query.state.data
                    .columns
                }
                rows={
                  query.state.data
                    .rows
                }
              />

              <Pager
                page={
                  query.state.data
                    .pagination
                }
                change={
                  setOffset
                }
              />

              {query.state.data
                .summary.total >
                maxRows && (
                <p className="reports__notice">
                  More than {maxRows}{' '}
                  records match these filters. Narrow the filters before saving.
                </p>
              )}
            </>
          )}
        </div>
      </Panel>

      {canGenerate ? (
        <Panel
          title={
            pending
              ? 'Resume report generation'
              : 'Save report'
          }
          subtitle="Save an immutable snapshot that can be downloaded as CSV or PDF."
        >
          <div className="reports__save-layout">
            <label className="reports__field reports__title-field">
              <span>
                Report title
              </span>

              <input
                value={
                  pending?.title ??
                  title
                }
                maxLength={160}
                disabled={
                  working ||
                  Boolean(pending)
                }
                placeholder="For example: September invoice summary"
                onChange={(event) =>
                  setTitle(
                    event.target.value,
                  )
                }
              />
            </label>

            <Button
              variant="primary"
              loading={working}
              onClick={() =>
                void generate()
              }
              disabled={
                working ||
                (!pending &&
                  (dirty ||
                    !title.trim() ||
                    query.state
                      .kind !==
                      'ready' ||
                    query.state.data
                      .summary.total >
                      maxRows))
              }
            >
              {pending
                ? 'Retry request'
                : 'Save report'}
            </Button>
          </div>

          <p className="reports__notice">
            The saved report includes every matching record. CSV and PDF exports become available after saving.
          </p>

          {pending && (
            <p className="reports__notice">
              This request has been retained for a safe retry. Retrying returns the original report if it was already saved.
            </p>
          )}
        </Panel>
      ) : (
        <Panel>
          <EmptyState
            title="Report generation unavailable"
            description="You can preview reports, but you do not have permission to save them."
          />
        </Panel>
      )}
    </div>
  );
}

function SavedDetail({
  id,
  businessId,
  currentUserId,
  canExport,
  onBack,
}: {
  id: number;
  businessId: number;
  currentUserId: number;
  canExport: boolean;
  onBack: () => void;
}) {
  const query = useReportQuery(
    `/${id}`,
    savedSchema,
    businessId,
  );

  const [offset, setOffset] =
    useState(0);

  const download =
    useReportDownload();

  const report =
    query.state.kind ===
    'ready'
      ? query.state.data
          .report
      : null;

  const wrongOwner =
    report !== null &&
    report.requested_by !==
      currentUserId;

  return (
    <Panel
      title={
        report?.title ??
        'Loading saved report…'
      }
      subtitle={
        report
          ? `${report.snapshot.business_name} · Report #${report.report_id}`
          : undefined
      }
      actions={
        <div className="reports__actions">
          <Button
            variant="secondary"
            size="sm"
            onClick={onBack}
          >
            Back
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={
              query.reload
            }
          >
            Refresh
          </Button>
        </div>
      }
    >
      <div className="reports__stack">
        <Notice
          state={query.state}
          retry={query.reload}
        />

        {wrongOwner ? (
          <p
            className="reports__error"
            role="alert"
          >
            This report belongs to a different user. Sign in again.
          </p>
        ) : (
          report && (
            <>
              <div className="reports__detail-meta">
                <span>
                  Saved{' '}
                  {reportTime(
                    report.generated_at,
                  )}
                </span>

                <span>
                  {reportLabel(
                    report.report_type,
                  )}
                </span>
              </div>

              <FilterDescription
                filters={
                  report.filters
                }
                dateBasis={
                  report.snapshot
                    .date_basis
                }
              />

              <Summary
                type={
                  report.report_type
                }
                summary={
                  report.snapshot
                    .summary
                }
              />

              <div className="reports__chart-grid">
                <StatusChart
                  counts={
                    report.snapshot
                      .summary
                      .by_status
                  }
                />

                <Trend
                  type={
                    report.report_type
                  }
                  monthly={
                    report.snapshot
                      .monthly
                  }
                />
              </div>

              {canExport ? (
                <div className="reports__export">
                  <div>
                    <h3 className="reports__section-title">
                      Download report
                    </h3>

                    <p className="reports__module-meta">
                      Downloads contain the complete saved snapshot.
                    </p>
                  </div>

                  <div className="reports__actions">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={
                        download.busy
                      }
                      onClick={() =>
                        void download.download(
                          id,
                          'csv',
                        )
                      }
                    >
                      Download CSV
                    </Button>

                    <Button
                      variant="primary"
                      size="sm"
                      loading={
                        download.busy
                      }
                      onClick={() =>
                        void download.download(
                          id,
                          'pdf',
                        )
                      }
                    >
                      Download PDF
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="reports__notice">
                  Export permission is required to download this report.
                </p>
              )}

              {download.message && (
                <p
                  className="reports__notice"
                  role="status"
                >
                  {
                    download.message
                  }
                </p>
              )}

              <Rows
                columns={
                  report.snapshot
                    .columns
                }
                rows={report.snapshot.rows.slice(
                  offset,
                  offset + 25,
                )}
                caption={
                  report.title
                }
              />

              <Pager
                page={{
                  limit: 25,
                  offset,
                  total:
                    report.snapshot
                      .rows.length,
                }}
                change={
                  setOffset
                }
              />
            </>
          )
        )}
      </div>
    </Panel>
  );
}

function History({
  businessId,
  currentUserId,
  version,
  open,
}: {
  businessId: number;
  currentUserId: number;
  version: number;
  open: (id: number) => void;
}) {
  const [offset, setOffset] =
    useState(0);

  const query = useReportQuery(
    reportPath('/history', {
      limit: 20,
      offset,
    }),
    historySchema,
    businessId,
    version,
  );

  const wrongOwner =
    query.state.kind ===
      'ready' &&
    query.state.data.reports.some(
      (report) =>
        report.requested_by !==
        currentUserId,
    );

  return (
    <Panel
      title="Saved reports"
      subtitle="Open previously generated report snapshots."
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={
            query.reload
          }
        >
          Refresh
        </Button>
      }
    >
      <div className="reports__stack">
        <Notice
          state={query.state}
          retry={query.reload}
        />

        {wrongOwner ? (
          <p
            className="reports__error"
            role="alert"
          >
            An unexpected report owner was returned. Sign in again.
          </p>
        ) : (
          query.state.kind ===
            'ready' && (
            <>
              {!query.state.data
                .reports.length ? (
                <EmptyState
                  title="No saved reports"
                  description="Create a report from the Build report tab to see it here."
                />
              ) : (
                <div className="reports__table-wrap">
                  <Table
                    caption="Saved reports"
                    columns={[
                      {
                        key: 'title',
                        label:
                          'Report',
                      },
                      {
                        key: 'type',
                        label:
                          'Type',
                      },
                      {
                        key: 'generated',
                        label:
                          'Generated',
                      },
                      {
                        key: 'period',
                        label:
                          'Period',
                      },
                    ]}
                  >
                    {query.state.data.reports.map(
                      (report) => (
                        <TableRow
                          key={
                            report.report_id
                          }
                          onClick={() =>
                            open(
                              report.report_id,
                            )
                          }
                        >
                          <TableCell>
                            <strong className="reports__report-title">
                              {
                                report.title
                              }
                            </strong>

                            <span className="reports__report-number">
                              #
                              {
                                report.report_id
                              }
                            </span>
                          </TableCell>

                          <TableCell muted>
                            {reportLabel(
                              report.report_type,
                            )}
                          </TableCell>

                          <TableCell muted>
                            {reportTime(
                              report.generated_at,
                            )}
                          </TableCell>

                          <TableCell muted>
                            {report.filters
                              .from_date
                              ? `${report.filters.from_date} to ${report.filters.to_date}`
                              : 'All dates'}
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </Table>
                </div>
              )}

              <Pager
                page={
                  query.state.data
                    .pagination
                }
                change={
                  setOffset
                }
              />
            </>
          )
        )}
      </div>
    </Panel>
  );
}

function ReportsWorkspace({
  businessId,
  currentUserId,
  permissions,
}: Props) {
  const canGenerate =
    permissions.includes(
      'reports.generate',
    );

  const canExport =
    permissions.includes(
      'reports.export',
    );

  const storageKey =
    `vision-reports-pending:${businessId}:${currentUserId}`;

  const [recovery, setRecovery] =
    useState<{
      pending:
        | GenerationInput
        | null;
      error: string;
    }>(() => {
      try {
        return {
          pending:
            readPendingReport(
              storageKey,
            ),
          error: '',
        };
      } catch {
        return {
          pending: null,
          error:
            'Saved retry information could not be read. Check saved reports before clearing it.',
        };
      }
    });

  const [
    acknowledged,
    setAcknowledged,
  ] = useState(false);

  const [view, setView] =
    useState<Tab>('dashboard');

  const [
    selectedType,
    setSelectedType,
  ] = useState<ReportType>(
    'invoices',
  );

  const [
    selectedId,
    setSelectedId,
  ] = useState<number | null>(
    null,
  );

  const [version, setVersion] =
    useState(0);

  const [working, setWorking] =
    useState(false);

  const [success, setSuccess] =
    useState('');

  const catalog =
    useReportQuery(
      '/catalog',
      catalogSchema,
      businessId,
    );

  function persist(
    input:
      | GenerationInput
      | null,
  ) {
    try {
      if (input) {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify(input),
        );
      } else {
        sessionStorage.removeItem(
          storageKey,
        );
      }

      setRecovery({
        pending: input,
        error: '',
      });

      setAcknowledged(false);

      return true;
    } catch {
      setRecovery(
        (previous) => ({
          ...previous,
          error:
            'Retry information could not be saved. Allow session storage and check saved reports.',
        }),
      );

      return false;
    }
  }

  const templates =
    catalog.state.kind ===
    'ready'
      ? catalog.state.data
          .reports
      : [];

  const template =
    recovery.pending
      ? templates.find(
          (item) =>
            item.report_type ===
            recovery.pending
              ?.report_type,
        )
      : templates.find(
          (item) =>
            item.report_type ===
            selectedType,
        ) ?? templates[0];

  function open(id: number) {
    setSelectedId(id);
    setView('history');
  }

  const tabs: Array<{
    value: Tab;
    label: string;
  }> = [
    {
      value: 'dashboard',
      label: 'Analytics',
    },
    {
      value: 'builder',
      label: 'Build report',
    },
    {
      value: 'history',
      label: 'Saved reports',
    },
  ];

  return (
    <section className="reports">
      <PageHeader
        title="Reports & Analytics"
        description="Financial and operational insight across your business."
        actions={
          canGenerate ? (
            <Button
              variant="primary"
              onClick={() => {
                setView('builder');
                setSelectedId(null);
              }}
            >
              Create report
            </Button>
          ) : undefined
        }
      />

      <nav
        className="reports__tabs"
        aria-label="Reports sections"
      >
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            className={
              view === tab.value
                ? 'reports__tab is-active'
                : 'reports__tab'
            }
            disabled={working}
            aria-pressed={
              view === tab.value
            }
            onClick={() => {
              setView(tab.value);
              setSelectedId(null);
              setSuccess('');
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="reports__content">
        {success && (
          <p
            className="reports__success"
            role="status"
          >
            {success}
          </p>
        )}

        {((recovery.pending &&
          !working) ||
          recovery.error) && (
          <Panel
            title="Report request to check"
            className="reports__recovery"
          >
            <div className="reports__stack reports__stack--compact">
              <p>
                {recovery.pending
                  ? `${recovery.pending.title}: retry this request or check Saved reports before clearing it.`
                  : recovery.error}
              </p>

              {recovery.pending && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={working}
                  onClick={() =>
                    setView(
                      'builder',
                    )
                  }
                >
                  Open retry
                </Button>
              )}

              <label className="reports__check">
                <input
                  type="checkbox"
                  checked={
                    acknowledged
                  }
                  disabled={
                    working
                  }
                  onChange={(
                    event,
                  ) =>
                    setAcknowledged(
                      event.target
                        .checked,
                    )
                  }
                />

                I checked Saved reports and want to clear this retry request.
              </label>

              <Button
                variant="secondary"
                size="sm"
                disabled={
                  working ||
                  !acknowledged
                }
                onClick={() =>
                  persist(null)
                }
              >
                Clear retry request
              </Button>
            </div>
          </Panel>
        )}

        {view ===
          'dashboard' && (
          <Dashboard
            businessId={
              businessId
            }
            onBuild={(type) => {
              setSelectedType(
                type,
              );

              setView(
                'builder',
              );
            }}
          />
        )}

        {view ===
          'builder' && (
          <div className="reports__stack">
            <Panel
              title="Choose report"
              subtitle="Select the business area you want to review."
            >
              <Notice
                state={
                  catalog.state
                }
                retry={
                  catalog.reload
                }
              />

              {catalog.state.kind ===
                'ready' &&
                (template ? (
                  <label className="reports__field reports__template-field">
                    <span>
                      Report type
                    </span>

                    <select
                      value={
                        template.report_type
                      }
                      disabled={
                        working ||
                        Boolean(
                          recovery.pending,
                        )
                      }
                      onChange={(
                        event,
                      ) => {
                        const found =
                          templates.find(
                            (
                              item,
                            ) =>
                              item.report_type ===
                              event
                                .target
                                .value,
                          );

                        if (found) {
                          setSelectedType(
                            found.report_type,
                          );
                        }
                      }}
                    >
                      {templates.map(
                        (item) => (
                          <option
                            key={
                              item.report_type
                            }
                            value={
                              item.report_type
                            }
                          >
                            {
                              item.label
                            }
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                ) : (
                  <EmptyState
                    title="No report types available"
                    description="Your current permissions do not provide access to any reporting modules."
                  />
                ))}
            </Panel>

            {template &&
              !recovery.error &&
              catalog.state.kind ===
                'ready' && (
                <Builder
                  key={
                    template.report_type
                  }
                  template={
                    template
                  }
                  businessId={
                    businessId
                  }
                  canGenerate={
                    canGenerate
                  }
                  maxRows={
                    catalog.state.data
                      .max_snapshot_rows
                  }
                  pending={
                    recovery.pending
                  }
                  persist={
                    persist
                  }
                  working={
                    working
                  }
                  setWorking={
                    setWorking
                  }
                  onSaved={(
                    report,
                  ) => {
                    setVersion(
                      (value) =>
                        value + 1,
                    );

                    setSuccess(
                      `Saved report #${report.report_id}.`,
                    );

                    open(
                      report.report_id,
                    );
                  }}
                />
              )}
          </div>
        )}

        {view ===
          'history' &&
          (selectedId === null ? (
            <History
              businessId={
                businessId
              }
              currentUserId={
                currentUserId
              }
              version={
                version
              }
              open={open}
            />
          ) : (
            <SavedDetail
              key={selectedId}
              id={selectedId}
              businessId={
                businessId
              }
              currentUserId={
                currentUserId
              }
              canExport={
                canExport
              }
              onBack={() => {
                setSelectedId(
                  null,
                );

                setVersion(
                  (value) =>
                    value + 1,
                );
              }}
            />
          ))}
      </div>
    </section>
  );
}

export default function ReportsPage(
  props: Props,
) {
  if (
    !props.permissions.includes(
      'reports.read',
    )
  ) {
    return (
      <section className="reports">
        <PageHeader
          title="Reports & Analytics"
          description="Financial and operational insight across your business."
        />

        <Panel>
          <EmptyState
            title="Reports access unavailable"
            description="You do not have permission to view Reports and Analytics."
          />
        </Panel>
      </section>
    );
  }

  return (
    <ReportsWorkspace
      key={`${props.businessId}:${props.currentUserId}`}
      {...props}
    />
  );
}