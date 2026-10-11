import { useRef, useState } from 'react';

import {
  ReportsApiError,
  previewSchema,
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
import { Drawer } from '../../components/ui/Drawer';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  FilterActions,
  FilterBar,
  FilterField,
  FilterMessage,
} from '../../components/ui/FilterBar';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';

import {
  CashMovementChart,
  MonthlyRecordsChart,
} from './charts';
import { useReportQuery } from './useReports';
import { validateReportRange } from './reportValidation';
type QueryNoticeState =
  | {
      kind: 'loading';
      key: string;
    }
  | {
      kind: 'error';
      key: string;
      message: string;
    }
  | {
      kind: 'ready';
      key: string;
      data: unknown;
    };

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

const reportStatusOptions: Record<
  ReportType,
  readonly string[]
> = {
  invoices: ['draft', 'issued', 'void'],

  cash: ['payment', 'income', 'expense'],

  projects: [
    'planned',
    'active',
    'on_hold',
    'completed',
    'archived',
  ],

  tasks: [
    'todo',
    'in_progress',
    'in_review',
    'done',
    'cancelled',
  ],

  compliance: [
    'compliant',
    'partially_compliant',
    'non_compliant',
    'not_assessed',
  ],

  actions: [
    'open',
    'in_progress',
    'completed',
  ],

  customers: ['active', 'inactive'],

  interactions: [
    'call',
    'email',
    'meeting',
    'note',
    'other',
  ],
};

export function ReportNotice({
  state,
  retry,
}: {
  state: QueryNoticeState;
  retry: () => void;
}) {
  if (state.kind === 'loading') {
    return (
      <p
        className="reports__notice"
        role="status"
      >
        Loading report data…
      </p>
    );
  }

  if (state.kind !== 'error') {
    return null;
  }

  return (
    <div
      className="reports__error"
      role="alert"
    >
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

export function ReportSummary({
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
      label: 'Overdue',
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
        value: reportMoney(
          summary.cash_in,
        ),
        tone: 'reports__kpi--positive',
      },
      {
        label: 'Cash paid',
        value: reportMoney(
          summary.cash_out,
        ),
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
            card.tone ?? '',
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

export function ReportTrend({
  type,
  monthly,
}: {
  type: ReportType;
  monthly: ReportData['monthly'];
}) {
  return (
    <div className="reports__chart">
      <h3 className="reports__chart-title">
        Monthly activity
      </h3>

      {type === 'cash' ? (
        <CashMovementChart
          monthly={monthly}
        />
      ) : (
        <MonthlyRecordsChart
          monthly={monthly}
        />
      )}
    </div>
  );
}

export function ReportRows({
  columns,
  rows,
  caption = 'Report records',
}: {
  columns: string[];
  rows: ReportData['rows'];
  caption?: string;
}) {
  if (!rows.length) {
    return (
      <EmptyState
        title="No matching records"
        description="Try changing the filters or selecting a different reporting period."
      />
    );
  }

  return (
    <div className="reports__table-wrap">
      <Table
        caption={caption}
        columns={columns.map(
          (column) => ({
            key: column,
            label: reportLabel(column),
          }),
        )}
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

export function ReportPager({
  page,
  change,
  disabled = false,
}: {
  page: ReportPagination;
  change: (offset: number) => void;
  disabled?: boolean;
}) {
  const first =
    page.total === 0
      ? 0
      : Math.min(
          page.offset + 1,
          page.total,
        );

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
          disabled={
            disabled ||
            page.offset === 0
          }
          onClick={() =>
            change(
              Math.max(
                0,
                page.offset -
                  page.limit,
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
            disabled ||
            page.offset +
              page.limit >=
              page.total
          }
          onClick={() =>
            change(
              page.offset +
                page.limit,
            )
          }
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function reportContextNote(
  type: ReportType,
) {
  switch (type) {
    case 'cash':
      return 'Cash reports include posted payments, income and expenses. Net movement is not the same as the current bank balance.';

    case 'invoices':
      return 'Invoice balances reflect their current values. Voided invoices are only included when the selected status is Void.';

    case 'projects':
      return 'Project reports use the project start date as their reporting date.';

    case 'tasks':
      return 'Archived tasks are excluded. Completed and cancelled tasks are not treated as overdue.';

    case 'compliance':
      return 'Compliance reports use the latest assessment for each requirement. Requirements without an assessment appear as Not assessed.';

    case 'actions':
      return 'Corrective actions are considered overdue when their due date has passed and they are not completed.';

    case 'customers':
      return 'Client reports can be filtered by active or inactive status.';

    case 'interactions':
      return 'Voided client interactions are excluded from reports.';
  }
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
        : 'all available dates'}
      {filters.q
        ? ` · Search: ${filters.q}`
        : ''}
      {filters.status
        ? ` · Status: ${reportLabel(
            filters.status,
          )}`
        : ''}
    </p>
  );
}

export interface ReportBuilderDrawerProps {
  open: boolean;
  template: ReportTemplate;
  templates: ReportTemplate[];
  businessId: number;
  canGenerate: boolean;
  maxRows: number;
  pending: GenerationInput | null;
  working: boolean;

  persist: (
    input: GenerationInput | null,
  ) => boolean;

  setWorking: (value: boolean) => void;

  onTypeChange: (
    type: ReportType,
  ) => void;

  onSaved: (
    report: SavedReport,
  ) => void;

  onClose: () => void;
}

export function ReportBuilderDrawer({
  open,
  template,
  templates,
  businessId,
  canGenerate,
  maxRows,
  pending,
  working,
  persist,
  setWorking,
  onTypeChange,
  onSaved,
  onClose,
}: ReportBuilderDrawerProps) {
  const retryRequest =
    pending?.report_type ===
    template.report_type
      ? pending
      : null;

  const initialFilters: DraftFilters = {
    ...emptyFilters,

    from_date:
      retryRequest?.from_date ??
      '',

    to_date:
      retryRequest?.to_date ??
      '',

    q: retryRequest?.q ?? '',

    status:
      retryRequest?.status ?? '',
  };

  const [draft, setDraft] =
    useState<DraftFilters>(
      initialFilters,
    );

  const [applied, setApplied] =
    useState<DraftFilters>(
      initialFilters,
    );

  const [title, setTitle] =
    useState(
      retryRequest?.title ?? '',
    );

  const [offset, setOffset] =
    useState(0);

  const [message, setMessage] =
    useState('');

  const generationLock =
    useRef(false);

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

  const preview =
    query.state.kind === 'ready'
      ? query.state.data
      : null;

  const statusOptions =
    reportStatusOptions[
      template.report_type
    ];

  const tooManyRows =
    preview !== null &&
    preview.summary.total >
      maxRows;

  const canSaveNewReport =
    !working &&
    !dirty &&
    title.trim().length > 0 &&
    preview !== null &&
    !tooManyRows;

  function updateDraft(
    field: keyof DraftFilters,
    value: string,
  ) {
    setDraft((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function clearFilters() {
    setDraft(emptyFilters);
    setApplied(emptyFilters);
    setOffset(0);
    setMessage('');
  }

  function applyFilters() {
    const problem =
      validateReportRange(
        draft.from_date,
        draft.to_date,
      );

    setMessage(problem);

    if (problem) {
      return;
    }

    setApplied({
      from_date:
        draft.from_date,

      to_date:
        draft.to_date,

      q: draft.q.trim(),

      status:
        draft.status,
    });

    setOffset(0);
  }

  async function generate() {
    if (
      generationLock.current ||
      working ||
      !canGenerate
    ) {
      return;
    }

    const rangeProblem =
      validateReportRange(
        applied.from_date,
        applied.to_date,
      );

    if (rangeProblem) {
      setMessage(rangeProblem);
      return;
    }

    if (!retryRequest) {
      if (dirty) {
        setMessage(
          'Apply the changed filters before saving the report.',
        );

        return;
      }

      if (!title.trim()) {
        setMessage(
          'Enter a report title.',
        );

        return;
      }

      if (preview === null) {
        setMessage(
          'Wait for the live preview to finish loading.',
        );

        return;
      }

      if (
        preview.summary.total >
        maxRows
      ) {
        setMessage(
          `This report contains more than ${maxRows} records. Narrow the filters before saving.`,
        );

        return;
      }
    }

    const request: GenerationInput =
      retryRequest ?? {
        report_type:
          template.report_type,

        title:
          title.trim(),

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

        ...(applied.q
          ? {
              q: applied.q,
            }
          : {}),

        ...(applied.status
          ? {
              status:
                applied.status,
            }
          : {}),
      };

    if (!persist(request)) {
      setMessage(
        'The retry request could not be stored in this browser. The report was not submitted.',
      );

      return;
    }

    generationLock.current = true;
    setWorking(true);
    setMessage('');

    let savedReport:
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

      savedReport =
        result.report;

      persist(null);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Report generation failed.',
      );

      if (
        error instanceof
          ReportsApiError &&
        error.status === 400
      ) {
        persist(null);
      }
    } finally {
      generationLock.current =
        false;

      setWorking(false);
    }

    if (savedReport) {
      onSaved(savedReport);
    }
  }

  const drawerFooter =
    canGenerate ? (
      <div className="reports__drawer-footer">
        <label className="reports__footer-field">
          <span>
            Report title
            <strong aria-hidden="true">
              {' '}
              *
            </strong>
          </span>

          <Input
            value={
              retryRequest?.title ??
              title
            }
            maxLength={160}
            required
            disabled={
              working ||
              Boolean(retryRequest)
            }
            placeholder="For example: September invoice summary"
            aria-label="Report title"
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
          disabled={
            working ||
            (!retryRequest &&
              !canSaveNewReport)
          }
          onClick={() =>
            void generate()
          }
        >
          {retryRequest
            ? 'Retry request'
            : 'Save report'}
        </Button>
      </div>
    ) : (
      <p className="reports__footer-message">
        You can preview reports, but
        you do not have permission to
        save them.
      </p>
    );

  return (
    <Drawer
      open={open}
      size="wide"
      locked={working}
      title={`Build ${template.label}`}
      subtitle="Filter the live information, review the result and save an immutable report snapshot."
      footer={drawerFooter}
      onClose={onClose}
    >
      <div className="reports__builder">
        <section className="reports__builder-section">
          <div className="reports__section-heading">
            <div>
              <h3>
                Report setup
              </h3>

              <p>
                Select the business
                area and narrow the
                records you want to
                include.
              </p>
            </div>
          </div>

          <FilterBar
            aria-label="Report filters"
            onSubmit={(event) => {
              event.preventDefault();
              applyFilters();
            }}
          >
            <FilterField
              label="Report type"
              wide
            >
              <Select
                value={
                  template.report_type
                }
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                onChange={(event) =>
                  onTypeChange(
                    event.target
                      .value as ReportType,
                  )
                }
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
                      {item.label}
                    </option>
                  ),
                )}
              </Select>
            </FilterField>

            <FilterField label="From">
              <Input
                type="date"
                value={
                  draft.from_date
                }
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                onChange={(event) =>
                  updateDraft(
                    'from_date',
                    event.target.value,
                  )
                }
              />
            </FilterField>

            <FilterField label="To">
              <Input
                type="date"
                value={draft.to_date}
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                onChange={(event) =>
                  updateDraft(
                    'to_date',
                    event.target.value,
                  )
                }
              />
            </FilterField>

            <FilterField
              label="Search"
              wide
            >
              <Input
                type="search"
                value={draft.q}
                maxLength={200}
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                placeholder="Search names, titles and report values"
                onChange={(event) =>
                  updateDraft(
                    'q',
                    event.target.value,
                  )
                }
              />
            </FilterField>

            <FilterField
              label={
                template.report_type ===
                'interactions'
                  ? 'Interaction type'
                  : template.report_type ===
                      'cash'
                    ? 'Transaction type'
                    : 'Status'
              }
            >
              <Select
                value={
                  draft.status
                }
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                onChange={(event) =>
                  updateDraft(
                    'status',
                    event.target.value,
                  )
                }
              >
                <option value="">
                  All
                </option>

                {statusOptions.map(
                  (status) => (
                    <option
                      key={status}
                      value={status}
                    >
                      {reportLabel(
                        status,
                      )}
                    </option>
                  ),
                )}
              </Select>
            </FilterField>

            <FilterActions>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
              >
                Apply filters
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={
                  working ||
                  Boolean(
                    retryRequest,
                  )
                }
                onClick={
                  clearFilters
                }
              >
                Clear
              </Button>
            </FilterActions>

            {dirty ? (
              <FilterMessage>
                Apply the changed
                filters before saving
                this report.
              </FilterMessage>
            ) : null}

            {message ? (
              <FilterMessage tone="error">
                {message}
              </FilterMessage>
            ) : null}
          </FilterBar>

          <FilterDescription
            filters={applied}
            dateBasis={
              template.date_basis
            }
          />

          <p className="reports__context-note">
            {reportContextNote(
              template.report_type,
            )}
          </p>

          {retryRequest ? (
            <p className="reports__recovery-note">
              This request was retained
              after an interrupted save.
              Retrying uses the same
              request ID and safely
              returns the original report
              if it was already created.
            </p>
          ) : null}
        </section>

        <section className="reports__builder-section">
          <div className="reports__section-heading">
            <div>
              <h3>
                Live preview
              </h3>

              <p>
                The summary covers every
                matching record. The
                table displays 25 records
                per page.
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={working}
              onClick={query.reload}
            >
              Refresh
            </Button>
          </div>

          <ReportNotice
            state={query.state}
            retry={query.reload}
          />

          {preview ? (
            <div className="reports__preview">
              <p className="reports__updated">
                Updated{' '}
                {reportTime(
                  preview.as_of,
                )}
              </p>

              <ReportSummary
                type={
                  template.report_type
                }
                summary={
                  preview.summary
                }
              />

              <ReportTrend
                type={
                  template.report_type
                }
                monthly={
                  preview.monthly
                }
              />

              <ReportRows
                columns={
                  preview.columns
                }
                rows={preview.rows}
              />

              <ReportPager
                page={
                  preview.pagination
                }
                change={setOffset}
                disabled={working}
              />

              {tooManyRows ? (
                <FilterMessage tone="error">
                  More than {maxRows}{' '}
                  records match these
                  filters. Narrow the
                  filters before saving.
                </FilterMessage>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </Drawer>
  );
}