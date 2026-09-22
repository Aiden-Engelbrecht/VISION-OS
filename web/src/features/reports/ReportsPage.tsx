import {
  useRef,
  useState,
} from 'react';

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

import {
  useReportDownload,
  useReportQuery,
} from './useReports';

import './reports.css';

type Props = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

type Tab =
  | 'dashboard'
  | 'builder'
  | 'history';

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
    return <p role="status">Loading reports…</p>;
  }

  if (state.kind !== 'error') return null;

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

function Pager({
  page,
  change,
}: {
  page: ReportPagination;
  change: (offset: number) => void;
}) {
  return (
    <div className="rpt-pagination">
      <p className="muted">
        {page.total === 0
          ? 'No records'
          : page.offset >= page.total
            ? `No rows on this page · ${page.total} total`
            : `${page.offset + 1}–${Math.min(
                page.offset + page.limit,
                page.total,
              )} of ${page.total}`}
      </p>

      <div className="rpt-actions">
        <button
          type="button"
          className="secondary"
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
        </button>

        <button
          type="button"
          className="secondary"
          disabled={
            page.offset + page.limit >= page.total
          }
          onClick={() =>
            change(page.offset + page.limit)
          }
        >
          Next
        </button>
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
  const cards: [string, string][] = [
    ['Matching records', String(summary.total)],
  ];

  if (
    [
      'invoices',
      'tasks',
      'compliance',
      'actions',
    ].includes(type)
  ) {
    cards.push([
      'Overdue',
      String(summary.overdue),
    ]);
  }

  if (type === 'invoices') {
    cards.push(
      [
        'Paid',
        reportMoney(summary.paid_amount),
      ],
      [
        'Outstanding',
        reportMoney(summary.outstanding_amount),
      ],
    );
  }

  if (type === 'cash') {
    cards.push(
      [
        'Cash in',
        reportMoney(summary.cash_in),
      ],
      [
        'Cash out',
        reportMoney(summary.cash_out),
      ],
      [
        'Net cash movement',
        reportMoney(summary.net_cash_movement),
      ],
    );
  }

  return (
    <div className="rpt-metrics">
      {cards.map(([name, value]) => (
        <div key={name}>
          <span>{name}</span>
          <strong>{value}</strong>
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
  const entries = Object.entries(counts).sort(
    (a, b) => b[1] - a[1],
  );

  const max = Math.max(
    1,
    ...entries.map(([, count]) => count),
  );

  return (
    <section className="rpt-chart">
      <h3>Records by state or type</h3>

      {!entries.length ? (
        <p className="muted">
          No matching records.
        </p>
      ) : (
        entries.map(([name, count]) => (
          <div
            className="rpt-bar-row"
            key={name}
          >
            <span>{reportLabel(name)}</span>

            <div
              className="rpt-track"
              aria-hidden="true"
            >
              <div
                style={{
                  width: `${count / max * 100}%`,
                }}
              />
            </div>

            <strong>{count}</strong>
          </div>
        ))
      )}
    </section>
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
  >('records');

  const showCash =
    type === 'cash' && mode === 'cash';

  const max = Math.max(
    1,
    ...monthly.flatMap((row) =>
      showCash
        ? [
            Number(row.cash_in),
            Number(row.cash_out),
          ]
        : [row.records],
    ),
  );

  return (
    <section className="rpt-chart">
      <div className="rpt-section-heading">
        <h3>Monthly distribution</h3>

        {type === 'cash' && (
          <label>
            Measure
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
              <option value="records">
                Record count
              </option>

              <option value="cash">
                Cash in / out
              </option>
            </select>
          </label>
        )}
      </div>

      <p className="muted">
        Grouped using this report’s date field.
        Only months containing records are shown.
      </p>

      <div className="rpt-chart-scroll">
        {!monthly.length ? (
          <p>No dated records.</p>
        ) : (
          monthly.map((row) => (
            <div key={row.month}>
              {showCash ? (
                <>
                  <div className="rpt-bar-row">
                    <span>{row.month} · In</span>

                    <div
                      className="rpt-track"
                      aria-hidden="true"
                    >
                      <div
                        style={{
                          width:
                            `${Number(row.cash_in) / max * 100}%`,
                        }}
                      />
                    </div>

                    <strong>
                      {reportMoney(row.cash_in)}
                    </strong>
                  </div>

                  <div className="rpt-bar-row">
                    <span>{row.month} · Out</span>

                    <div
                      className="rpt-track rpt-out"
                      aria-hidden="true"
                    >
                      <div
                        style={{
                          width:
                            `${Number(row.cash_out) / max * 100}%`,
                        }}
                      />
                    </div>

                    <strong>
                      {reportMoney(row.cash_out)}
                    </strong>
                  </div>
                </>
              ) : (
                <div className="rpt-bar-row">
                  <span>{row.month}</span>

                  <div
                    className="rpt-track"
                    aria-hidden="true"
                  >
                    <div
                      style={{
                        width:
                          `${row.records / max * 100}%`,
                      }}
                    />
                  </div>

                  <strong>{row.records}</strong>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function Rows({
  columns,
  rows,
}: {
  columns: string[];
  rows: ReportData['rows'];
}) {
  if (!rows.length) {
    return (
      <p className="muted">
        No matching records.
      </p>
    );
  }

  return (
    <div
      className="rpt-table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Report records"
    >
      <table className="rpt-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>
                {reportLabel(column)}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column}>
                  {reportCell(
                    column,
                    row[column],
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
    <p className="muted">
      Dates use {reportLabel(dateBasis)}:{' '}
      {filters.from_date
        ? `${filters.from_date} to ${filters.to_date}`
        : 'all dates, including undated records'}.
      {filters.q
        ? ` Search: ${filters.q}.`
        : ''}
      {filters.status
        ? ` State/type: ${filters.status}.`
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

  if (
    from &&
    (
      from > to ||
      (
        Date.parse(to) - Date.parse(from)
      ) / 86400000 > 366
    )
  ) {
    return 'Dates must be in order and span at most 367 days.';
  }

  return '';
}

function Dashboard({
  businessId,
  onBuild,
}: {
  businessId: number;
  onBuild: (type: ReportType) => void;
}) {
  const [range, setRange] =
    useState<ReportFilters>({});

  const [error, setError] = useState('');

  const query = useReportQuery(
    reportPath('/dashboard', range),
    dashboardSchema,
    businessId,
  );

  return (
    <>
      <section className="rpt-card">
        <h2>Business analytics</h2>

        <form
          className="rpt-filter-grid"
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

            const problem = validRange(from, to);

            setError(problem);

            if (!problem) {
              setRange(
                from
                  ? {
                      from_date: from,
                      to_date: to,
                    }
                  : {},
              );
            }
          }}
        >
          <label>
            From
            <input name="from" type="date" />
          </label>

          <label>
            To
            <input name="to" type="date" />
          </label>

          <div className="rpt-actions">
            <button
              type="submit"
              className="primary"
            >
              Apply period
            </button>

            <button
              type="button"
              className="secondary"
              onClick={(event) => {
                event.currentTarget.form?.reset();
                setRange({});
                setError('');
              }}
            >
              All dates
            </button>

            <button
              type="button"
              className="secondary"
              onClick={query.reload}
            >
              Refresh
            </button>
          </div>
        </form>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <p className="muted">
          Each module uses its own date field,
          shown below. These are operational
          summaries; date filters do not
          reconstruct past balances.
        </p>

        <Notice
          state={query.state}
          retry={query.reload}
        />
      </section>

      {query.state.kind === 'ready' && (
        <>
          <p className="muted">
            Updated{' '}
            {reportTime(query.state.data.as_of)}
            {' '}· South African time
          </p>

          {!Object.keys(
            query.state.data.modules,
          ).length && (
            <p>
              No source modules are available
              with your current permissions.
            </p>
          )}

          {Object.values(
            query.state.data.modules,
          ).map((module) => (
            <section
              className="rpt-card"
              key={module.report_type}
            >
              <div className="rpt-section-heading">
                <h2>
                  {reportLabel(
                    module.report_type,
                  )}
                </h2>

                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    onBuild(module.report_type)
                  }
                >
                  Build report
                </button>
              </div>

              <FilterDescription
                filters={module.filters}
                dateBasis={module.date_basis}
              />

              <Summary
                type={module.report_type}
                summary={module.summary}
              />

              <div className="rpt-chart-grid">
                <StatusChart
                  counts={
                    module.summary.by_status
                  }
                />

                <Trend
                  type={module.report_type}
                  monthly={module.monthly}
                />
              </div>

              {module.report_type === 'cash' && (
                <p className="muted">
                  Cash movement is not a bank
                  balance or forecast. Voided
                  records are excluded.
                </p>
              )}

              {module.report_type === 'compliance' && (
                <p className="muted">
                  Latest assessments are
                  internal records, not
                  compliance certification.
                </p>
              )}
            </section>
          ))}
        </>
      )}
    </>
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
  setWorking: (value: boolean) => void;
  onSaved: (report: SavedReport) => void;
}) {
  const initial = {
    ...emptyFilters,
    from_date: pending?.from_date ?? '',
    to_date: pending?.to_date ?? '',
    q: pending?.q ?? '',
    status: pending?.status ?? '',
  };

  const [draft, setDraft] =
    useState<DraftFilters>(initial);

  const [applied, setApplied] =
    useState<DraftFilters>(initial);

  const [title, setTitle] = useState(
    pending?.title ?? '',
  );

  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState('');
  const lock = useRef(false);

  const dirty =
    JSON.stringify(draft) !==
    JSON.stringify(applied);

  const query = useReportQuery(
    reportPath('/preview', {
      report_type: template.report_type,
      ...applied,
      limit: 25,
      offset,
    }),
    previewSchema,
    businessId,
  );

  async function generate() {
    if (lock.current || !canGenerate) return;

    if (!pending && !title.trim()) {
      setMessage('Enter a report title.');
      return;
    }

    const request: GenerationInput =
      pending ?? {
        report_type: template.report_type,
        title: title.trim(),
        request_id: crypto.randomUUID(),

        ...(applied.from_date
          ? {
              from_date: applied.from_date,
              to_date: applied.to_date,
            }
          : {}),

        ...(applied.q.trim()
          ? { q: applied.q.trim() }
          : {}),

        ...(applied.status.trim()
          ? { status: applied.status.trim() }
          : {}),
      };

    if (!persist(request)) return;

    lock.current = true;
    setWorking(true);
    setMessage('');

    let saved: SavedReport | null = null;

    try {
      const result = await reportsRequest(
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
        error instanceof ReportsApiError &&
        error.status === 400
      ) {
        persist(null);
      }
    } finally {
      lock.current = false;
      setWorking(false);
    }

    if (saved) onSaved(saved);
  }

  return (
    <section className="rpt-card">
      <h2>{template.label}</h2>

      <p className="muted">
        Date filters apply to{' '}
        {reportLabel(template.date_basis)}.
        Leave both dates empty to include
        undated records.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();

          const problem = validRange(
            draft.from_date,
            draft.to_date,
          );

          setMessage(problem);

          if (!problem) {
            setApplied({ ...draft });
            setOffset(0);
          }
        }}
      >
        <fieldset
          disabled={
            working || Boolean(pending)
          }
          className="rpt-filter-grid"
        >
          <label>
            From
            <input
              type="date"
              value={draft.from_date}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  from_date: event.target.value,
                })
              }
            />
          </label>

          <label>
            To
            <input
              type="date"
              value={draft.to_date}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  to_date: event.target.value,
                })
              }
            />
          </label>

          <label>
            Search
            <input
              value={draft.q}
              maxLength={200}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  q: event.target.value,
                })
              }
            />
          </label>

          <label>
            Exact state or type, optional
            <input
              value={draft.status}
              maxLength={50}
              placeholder="For example: issued"
              onChange={(event) =>
                setDraft({
                  ...draft,
                  status: event.target.value,
                })
              }
            />
          </label>

          <div className="rpt-actions">
            <button
              type="submit"
              className="primary"
            >
              Apply filters
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => {
                setDraft(emptyFilters);
                setApplied(emptyFilters);
                setOffset(0);
                setMessage('');
              }}
            >
              Clear
            </button>
          </div>
        </fieldset>
      </form>

      <FilterDescription
        filters={applied}
        dateBasis={template.date_basis}
      />

      {dirty && (
        <p className="rpt-notice">
          Filters have changed. Apply them
          before saving a report.
        </p>
      )}

      <button
        type="button"
        className="secondary"
        disabled={working}
        onClick={query.reload}
      >
        Refresh preview
      </button>

      <Notice
        state={query.state}
        retry={query.reload}
      />

      {query.state.kind === 'ready' && (
        <>
          <p className="muted">
            Live preview ·{' '}
            {reportTime(query.state.data.as_of)}.
            Summaries cover all matching records.
          </p>

          <Summary
            type={template.report_type}
            summary={query.state.data.summary}
          />

          <StatusChart
            counts={
              query.state.data.summary.by_status
            }
          />

          <Rows
            columns={query.state.data.columns}
            rows={query.state.data.rows}
          />

          <Pager
            page={query.state.data.pagination}
            change={setOffset}
          />

          {query.state.data.summary.total > maxRows && (
            <p className="rpt-notice">
              There are more than {maxRows}{' '}
              matching records. Narrow the
              filters before saving.
            </p>
          )}
        </>
      )}

      {canGenerate ? (
        <div className="rpt-save">
          <h3>
            {pending
              ? 'Resume report generation'
              : 'Save a report snapshot'}
          </h3>

          <label>
            Report title
            <input
              value={pending?.title ?? title}
              maxLength={160}
              disabled={
                working || Boolean(pending)
              }
              onChange={(event) =>
                setTitle(event.target.value)
              }
            />
          </label>

          <p className="muted">
            Saving captures all matching records,
            not just this page. Download CSV or
            PDF after the snapshot is saved.
          </p>

          <button
            type="button"
            className="primary"
            onClick={() => void generate()}
            disabled={
              working ||
              (
                !pending &&
                (
                  dirty ||
                  !title.trim() ||
                  query.state.kind !== 'ready' ||
                  query.state.data.summary.total >
                    maxRows
                )
              )
            }
          >
            {working
              ? 'Generating…'
              : pending
                ? 'Retry same request'
                : 'Generate saved report'}
          </button>

          {pending && (
            <p className="rpt-notice">
              This request is retained for safe
              retry. Retrying returns the original
              report if it was already saved.
            </p>
          )}
        </div>
      ) : (
        <p className="muted">
          Your permissions allow previews but
          not report generation.
        </p>
      )}

      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
    </section>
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

  const [offset, setOffset] = useState(0);
  const download = useReportDownload();

  const report =
    query.state.kind === 'ready'
      ? query.state.data.report
      : null;

  const wrongOwner =
    report &&
    report.requested_by !== currentUserId;

  return (
    <section className="rpt-card">
      <div className="rpt-actions">
        <button
          type="button"
          className="secondary"
          onClick={onBack}
        >
          Back to saved reports
        </button>

        <button
          type="button"
          className="secondary"
          onClick={query.reload}
        >
          Refresh access
        </button>
      </div>

      <Notice
        state={query.state}
        retry={query.reload}
      />

      {wrongOwner ? (
        <p className="error" role="alert">
          Unexpected report owner. Sign in again.
        </p>
      ) : report && (
        <>
          <h2>{report.title}</h2>

          <p>
            {report.snapshot.business_name}
            {' '}· Report #{report.report_id}
          </p>

          <p className="rpt-notice">
            Saved snapshot ·{' '}
            {reportTime(report.snapshot.as_of)}.
            Source changes do not update this
            report.
          </p>

          <FilterDescription
            filters={report.filters}
            dateBasis={
              report.snapshot.date_basis
            }
          />

          <Summary
            type={report.report_type}
            summary={report.snapshot.summary}
          />

          <div className="rpt-chart-grid">
            <StatusChart
              counts={
                report.snapshot.summary.by_status
              }
            />

            <Trend
              type={report.report_type}
              monthly={report.snapshot.monthly}
            />
          </div>

          {canExport && (
            <div className="rpt-actions">
              <button
                type="button"
                className="primary"
                disabled={download.busy}
                onClick={() =>
                  void download.download(
                    id,
                    'csv',
                  )
                }
              >
                Download CSV
              </button>

              <button
                type="button"
                className="secondary"
                disabled={download.busy}
                onClick={() =>
                  void download.download(
                    id,
                    'pdf',
                  )
                }
              >
                Download PDF
              </button>
            </div>
          )}

          {!canExport && (
            <p className="muted">
              Export permission is required to
              download this report.
            </p>
          )}

          {download.busy && (
            <p role="status">
              Preparing download…
            </p>
          )}

          {download.message && (
            <p
              className="rpt-notice"
              role="status"
            >
              {download.message}
            </p>
          )}

          <Rows
            columns={report.snapshot.columns}
            rows={report.snapshot.rows.slice(
              offset,
              offset + 25,
            )}
          />

          <Pager
            page={{
              limit: 25,
              offset,
              total:
                report.snapshot.rows.length,
            }}
            change={setOffset}
          />

          <p className="muted">
            Downloads include the entire saved
            snapshot. Date filters select records;
            they do not reconstruct historical
            balances.
          </p>
        </>
      )}
    </section>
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
  const [offset, setOffset] = useState(0);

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
    query.state.kind === 'ready' &&
    query.state.data.reports.some(
      (report) =>
        report.requested_by !== currentUserId,
    );

  return (
    <section className="rpt-card">
      <div className="rpt-section-heading">
        <h2>My saved reports</h2>

        <button
          type="button"
          className="secondary"
          onClick={query.reload}
        >
          Refresh history
        </button>
      </div>

      <p className="muted">
        Only reports you created and still have
        permission to access appear here.
      </p>

      <Notice
        state={query.state}
        retry={query.reload}
      />

      {wrongOwner ? (
        <p className="error" role="alert">
          Unexpected report owner. Sign in again.
        </p>
      ) : query.state.kind === 'ready' && (
        <>
          {!query.state.data.reports.length ? (
            <p>No saved reports on this page.</p>
          ) : (
            <div className="rpt-table-scroll">
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>Report</th>
                    <th>Type</th>
                    <th>Generated</th>
                    <th>Dates</th>
                  </tr>
                </thead>

                <tbody>
                  {query.state.data.reports.map(
                    (report) => (
                      <tr key={report.report_id}>
                        <td>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() =>
                              open(report.report_id)
                            }
                          >
                            {report.title}
                          </button>

                          <br />

                          #{report.report_id}
                        </td>

                        <td>
                          {reportLabel(
                            report.report_type,
                          )}
                        </td>

                        <td>
                          {reportTime(
                            report.generated_at,
                          )}
                        </td>

                        <td>
                          {report.filters.from_date
                            ? `${report.filters.from_date} to ${report.filters.to_date}`
                            : 'All dates'}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}

          <Pager
            page={query.state.data.pagination}
            change={setOffset}
          />
        </>
      )}
    </section>
  );
}

function ReportsWorkspace({
  businessId,
  currentUserId,
  permissions,
}: Props) {
  const canGenerate = permissions.includes(
    'reports.generate',
  );

  const canExport = permissions.includes(
    'reports.export',
  );

  const storageKey =
    `vision-reports-pending:${businessId}:${currentUserId}`;

  const [recovery, setRecovery] = useState<{
    pending: GenerationInput | null;
    error: string;
  }>(() => {
    try {
      return {
        pending: readPendingReport(storageKey),
        error: '',
      };
    } catch {
      return {
        pending: null,
        error:
          'Could not read saved retry information. Check report history before clearing it.',
      };
    }
  });

  const [acknowledged, setAcknowledged] =
    useState(false);

  const [view, setView] =
    useState<Tab>('dashboard');

  const [selectedType, setSelectedType] =
    useState<ReportType>('invoices');

  const [selectedId, setSelectedId] =
    useState<number | null>(null);

  const [version, setVersion] = useState(0);
  const [working, setWorking] = useState(false);
  const [success, setSuccess] = useState('');

  const catalog = useReportQuery(
    '/catalog',
    catalogSchema,
    businessId,
  );

  function persist(
    input: GenerationInput | null,
  ) {
    try {
      if (input) {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify(input),
        );
      } else {
        sessionStorage.removeItem(storageKey);
      }

      setRecovery({
        pending: input,
        error: '',
      });

      setAcknowledged(false);

      return true;
    } catch {
      setRecovery((previous) => ({
        ...previous,
        error:
          'Could not save retry information in this browser. Allow session storage and check saved history.',
      }));

      return false;
    }
  }

  const templates =
    catalog.state.kind === 'ready'
      ? catalog.state.data.reports
      : [];

  const template = recovery.pending
    ? templates.find(
        (item) =>
          item.report_type ===
          recovery.pending?.report_type,
      )
    : templates.find(
        (item) =>
          item.report_type === selectedType,
      ) ?? templates[0];

  function open(id: number) {
    setSelectedId(id);
    setView('history');
  }

  return (
    <div className="reports-workspace">
      <header className="rpt-section-heading">
        <div>
          <p className="eyebrow">VISION-OS</p>
          <h1>Reports & Analytics</h1>
        </div>

        <nav
          className="rpt-actions"
          aria-label="Reports sections"
        >
          {(
            [
              'dashboard',
              'builder',
              'history',
            ] as Tab[]
          ).map((tab) => (
            <button
              type="button"
              key={tab}
              className={
                view === tab
                  ? 'primary'
                  : 'secondary'
              }
              disabled={working}
              aria-pressed={view === tab}
              onClick={() => {
                setView(tab);
                setSelectedId(null);
                setSuccess('');
              }}
            >
              {tab === 'dashboard'
                ? 'Analytics'
                : tab === 'builder'
                  ? 'Build report'
                  : 'My saved reports'}
            </button>
          ))}
        </nav>
      </header>

      {success && (
        <p
          className="rpt-notice"
          role="status"
        >
          {success}
        </p>
      )}

      {(
        (
          recovery.pending &&
          !working
        ) ||
        recovery.error
      ) && (
        <section className="rpt-card rpt-recovery">
          <h2>Report request to check</h2>

          <p>
            {recovery.pending
              ? `${recovery.pending.title}: retry the same request or check saved history before starting another.`
              : recovery.error}
          </p>

          {recovery.pending && (
            <button
              type="button"
              className="secondary"
              disabled={working}
              onClick={() => setView('builder')}
            >
              Open retry
            </button>
          )}

          {recovery.error && recovery.pending && (
            <p className="error" role="alert">
              {recovery.error}
            </p>
          )}

          <label className="rpt-check">
            <input
              type="checkbox"
              checked={acknowledged}
              disabled={working}
              onChange={(event) =>
                setAcknowledged(
                  event.target.checked,
                )
              }
            />

            I checked saved history and want to
            clear this retry request.
          </label>

          <button
            type="button"
            className="secondary"
            disabled={
              working || !acknowledged
            }
            onClick={() => persist(null)}
          >
            Clear retry request
          </button>
        </section>
      )}

      {view === 'dashboard' && (
        <Dashboard
          businessId={businessId}
          onBuild={(type) => {
            setSelectedType(type);
            setView('builder');
          }}
        />
      )}

      {view === 'builder' && (
        <>
          <section className="rpt-card">
            <h2>Choose a report</h2>

            <Notice
              state={catalog.state}
              retry={catalog.reload}
            />

            {catalog.state.kind === 'ready' && (
              template ? (
                <label>
                  Report type
                  <select
                    value={template.report_type}
                    disabled={
                      working ||
                      Boolean(recovery.pending)
                    }
                    onChange={(event) => {
                      const found = templates.find(
                        (item) =>
                          item.report_type ===
                          event.target.value,
                      );

                      if (found) {
                        setSelectedType(
                          found.report_type,
                        );
                      }
                    }}
                  >
                    {templates.map((item) => (
                      <option
                        key={item.report_type}
                        value={item.report_type}
                      >
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>
                  No available template for this
                  request. Check your source-module
                  permissions.
                </p>
              )
            )}
          </section>

          {template &&
            !recovery.error &&
            catalog.state.kind === 'ready' && (
              <Builder
                key={template.report_type}
                template={template}
                businessId={businessId}
                canGenerate={canGenerate}
                maxRows={
                  catalog.state.data.max_snapshot_rows
                }
                pending={recovery.pending}
                persist={persist}
                working={working}
                setWorking={setWorking}
                onSaved={(report) => {
                  setVersion(
                    (value) => value + 1,
                  );

                  setSuccess(
                    `Saved report #${report.report_id}.`,
                  );

                  open(report.report_id);
                }}
              />
            )}
        </>
      )}

      {view === 'history' && (
        selectedId === null ? (
          <History
            businessId={businessId}
            currentUserId={currentUserId}
            version={version}
            open={open}
          />
        ) : (
          <SavedDetail
            key={selectedId}
            id={selectedId}
            businessId={businessId}
            currentUserId={currentUserId}
            canExport={canExport}
            onBack={() => {
              setSelectedId(null);
              setVersion(
                (value) => value + 1,
              );
            }}
          />
        )
      )}
    </div>
  );
}

export default function ReportsPage(
  props: Props,
) {
  if (
    !props.permissions.includes('reports.read')
  ) {
    return (
      <section className="panel">
        <h1>Reports access unavailable</h1>

        <p>
          You do not have permission to view
          Reports and Analytics.
        </p>
      </section>
    );
  }

  return (
    <ReportsWorkspace
      key={
        `${props.businessId}:${props.currentUserId}`
      }
      {...props}
    />
  );
}