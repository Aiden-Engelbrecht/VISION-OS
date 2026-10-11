import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  catalogSchema,
  dashboardSchema,
  historySchema,
  readPendingReport,
  reportLabel,
  reportMoney,
  reportPath,
  reportTime,
  reportTypeSchema,
  savedSchema,
} from '../../lib/reportsApi';

import type {
  GenerationInput,
  ReportData,
  ReportFilters,
  ReportType,
} from '../../lib/reportsApi';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  FilterActions,
  FilterBar,
  FilterField,
  FilterMessage,
} from '../../components/ui/FilterBar';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';

import { CashMovementChart } from './charts';
import {
  ReportBuilderDrawer,
  ReportNotice,
  ReportPager,
  ReportRows,
  ReportSummary,
  ReportTrend,
} from './ReportBuilderDrawer';
import { validateReportRange } from './reportValidation';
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

type Tab = 'analytics' | 'saved';

function reportTypeName(type: ReportType) {
  if (type === 'customers') {
    return 'Clients';
  }

  if (type === 'interactions') {
    return 'Client interactions';
  }

  return reportLabel(type);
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
      Period based on {reportLabel(dateBasis)}:{' '}
      {filters.from_date
        ? `${filters.from_date} to ${filters.to_date}`
        : 'all available dates'}
      {filters.q ? ` · Search: ${filters.q}` : ''}
      {filters.status
        ? ` · Status: ${reportLabel(filters.status)}`
        : ''}
    </p>
  );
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
      return `${summary.total} clients`;

    case 'interactions':
      return `${summary.total} client interactions`;
  }
}

function Analytics({
  businessId,
  onBuild,
}: {
  businessId: number;
  onBuild: (type: ReportType) => void;
}) {
  const [range, setRange] =
    useState<ReportFilters>({});

  const [rangeError, setRangeError] =
    useState('');

  const query = useReportQuery(
    reportPath('/dashboard', range),
    dashboardSchema,
    businessId,
  );

  const dashboard =
    query.state.kind === 'ready'
      ? query.state.data
      : null;

  const modules = dashboard?.modules ?? {};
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
      (
        module,
      ): module is NonNullable<typeof module> =>
        module !== undefined,
    );

  return (
    <div className="reports__stack">
      <section className="reports__period-panel">
        <div className="reports__period-copy">
          <h2>Performance overview</h2>

          <p>
            Choose a period to review financial and
            operational activity.
          </p>
        </div>

        <FilterBar
          className="reports__period-filter"
          aria-label="Analytics period"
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

            const problem = validateReportRange(
              from,
              to,
            );

            setRangeError(problem);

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
          <FilterField label="From">
            <Input name="from" type="date" />
          </FilterField>

          <FilterField label="To">
            <Input name="to" type="date" />
          </FilterField>

          <FilterActions>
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
                setRangeError('');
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
          </FilterActions>

          {rangeError ? (
            <FilterMessage tone="error">
              {rangeError}
            </FilterMessage>
          ) : null}
        </FilterBar>

        <div className="reports__period-status">
          <ReportNotice
            state={query.state}
            retry={query.reload}
          />
        </div>
      </section>

      {dashboard ? (
        <>
          <p className="reports__updated">
            Updated {reportTime(dashboard.as_of)}
          </p>

          <div className="reports__kpis reports__kpis--overview">
            <div className="reports__kpi reports__kpi--positive">
              <span className="reports__kpi-label">
                Cash received
              </span>

              <span className="reports__kpi-value">
                {reportMoney(
                  cash?.summary.cash_in ?? '0',
                )}
              </span>

              <span className="reports__kpi-note">
                {cash?.summary.total ?? 0} cash entries
              </span>
            </div>

            <div className="reports__kpi reports__kpi--outgoing">
              <span className="reports__kpi-label">
                Cash paid
              </span>

              <span className="reports__kpi-value">
                {reportMoney(
                  cash?.summary.cash_out ?? '0',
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
                    .outstanding_amount ?? '0',
                )}
              </span>

              <span className="reports__kpi-note">
                {invoices?.summary.total ?? 0}{' '}
                invoices
              </span>
            </div>

            <div className="reports__kpi reports__kpi--danger">
              <span className="reports__kpi-label">
                Overdue invoices
              </span>

              <span className="reports__kpi-value">
                {invoices?.summary.overdue ?? 0}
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
              monthly={cash?.monthly ?? []}
            />

            <p className="reports__context-note">
              Net cash movement is based on posted
              transactions and is not the same as the
              current bank balance.
            </p>
          </Panel>

          <Panel
            title="Business areas"
            subtitle="Open a focused report in the side drawer for detailed filters and records."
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
                      label: 'Business area',
                    },
                    {
                      key: 'overview',
                      label: 'Overview',
                    },
                    {
                      key: 'attention',
                      label: 'Needs attention',
                      align: 'right',
                    },
                    {
                      key: 'action',
                      label: '',
                      align: 'right',
                    },
                  ]}
                >
                  {moduleRows.map((module) => (
                    <TableRow
                      key={module.report_type}
                    >
                      <TableCell>
                        <strong className="reports__area-name">
                          {reportTypeName(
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
                        {module.summary.overdue > 0 ? (
                          <span className="reports__attention">
                            {module.summary.overdue}{' '}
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
                          Build report
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
              </div>
            )}
          </Panel>
        </>
      ) : null}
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

  const [offset, setOffset] = useState(0);
  const download = useReportDownload();

  const report =
    query.state.kind === 'ready'
      ? query.state.data.report
      : null;

  const wrongOwner =
    report !== null &&
    report.requested_by !== currentUserId;

  return (
    <Panel
      title={
        report?.title ?? 'Loading saved report…'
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
            onClick={query.reload}
          >
            Refresh
          </Button>
        </div>
      }
    >
      <div className="reports__stack">
        <ReportNotice
          state={query.state}
          retry={query.reload}
        />

        {wrongOwner ? (
          <p
            className="reports__error"
            role="alert"
          >
            This report belongs to a different user.
            Sign in again.
          </p>
        ) : null}

        {report && !wrongOwner ? (
          <>
            <div className="reports__detail-meta">
              <span>
                Saved{' '}
                {reportTime(report.generated_at)}
              </span>

              <span>
                {reportTypeName(report.report_type)}
              </span>
            </div>

            <FilterDescription
              filters={report.filters}
              dateBasis={report.snapshot.date_basis}
            />

            <ReportSummary
              type={report.report_type}
              summary={report.snapshot.summary}
            />

            <ReportTrend
              type={report.report_type}
              monthly={report.snapshot.monthly}
            />

            {canExport ? (
              <div className="reports__export">
                <div>
                  <h3 className="reports__section-title">
                    Download report
                  </h3>

                  <p className="reports__module-meta">
                    Downloads contain the complete saved
                    snapshot.
                  </p>
                </div>

                <div className="reports__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={download.busy}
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
                    loading={download.busy}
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
                Export permission is required to
                download this report.
              </p>
            )}

            {download.message ? (
              <p
                className="reports__notice"
                role="status"
              >
                {download.message}
              </p>
            ) : null}

            <ReportRows
              columns={report.snapshot.columns}
              rows={report.snapshot.rows.slice(
                offset,
                offset + 25,
              )}
              caption={report.title}
            />

            <ReportPager
              page={{
                limit: 25,
                offset,
                total: report.snapshot.rows.length,
              }}
              change={setOffset}
            />
          </>
        ) : null}
      </div>
    </Panel>
  );
}

function SavedReports({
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

  const history =
    query.state.kind === 'ready'
      ? query.state.data
      : null;

  const wrongOwner =
    history?.reports.some(
      (report) =>
        report.requested_by !== currentUserId,
    ) ?? false;

  return (
    <Panel
      title="Saved reports"
      subtitle="Open previously generated report snapshots."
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
      <div className="reports__stack">
        <ReportNotice
          state={query.state}
          retry={query.reload}
        />

        {wrongOwner ? (
          <p
            className="reports__error"
            role="alert"
          >
            An unexpected report owner was returned.
            Sign in again.
          </p>
        ) : null}

        {history && !wrongOwner ? (
          <>
            {!history.reports.length ? (
              <EmptyState
                title="No saved reports"
                description="Use Build report to create your first saved report."
              />
            ) : (
              <div className="reports__table-wrap">
                <Table
                  caption="Saved reports"
                  columns={[
                    {
                      key: 'title',
                      label: 'Report',
                    },
                    {
                      key: 'type',
                      label: 'Type',
                    },
                    {
                      key: 'generated',
                      label: 'Generated',
                    },
                    {
                      key: 'period',
                      label: 'Period',
                    },
                    {
                      key: 'action',
                      label: '',
                      align: 'right',
                    },
                  ]}
                >
                  {history.reports.map((report) => (
                    <TableRow
                      key={report.report_id}
                    >
                      <TableCell>
                        <strong className="reports__report-title">
                          {report.title}
                        </strong>

                        <span className="reports__report-number">
                          #{report.report_id}
                        </span>
                      </TableCell>

                      <TableCell muted>
                        {reportTypeName(
                          report.report_type,
                        )}
                      </TableCell>

                      <TableCell muted>
                        {reportTime(
                          report.generated_at,
                        )}
                      </TableCell>

                      <TableCell muted>
                        {report.filters.from_date
                          ? `${report.filters.from_date} to ${report.filters.to_date}`
                          : 'All dates'}
                      </TableCell>

                      <TableCell align="right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            open(report.report_id)
                          }
                        >
                          Open
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </Table>
              </div>
            )}

            <ReportPager
              page={history.pagination}
              change={setOffset}
            />
          </>
        ) : null}
      </div>
    </Panel>
  );
}

function ReportsWorkspace({
  businessId,
  currentUserId,
  permissions,
}: Props) {
  const [searchParams, setSearchParams] =
    useSearchParams();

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
          'Saved retry information could not be read. Check Saved reports before clearing it.',
      };
    }
  });

  const [acknowledged, setAcknowledged] =
    useState(false);

  const [view, setView] =
    useState<Tab>('analytics');

  const [selectedId, setSelectedId] =
    useState<number | null>(null);

  const [version, setVersion] = useState(0);
  const [working, setWorking] =
    useState(false);

  const [success, setSuccess] =
    useState('');

  const catalog = useReportQuery(
    '/catalog',
    catalogSchema,
    businessId,
  );

  const catalogData =
    catalog.state.kind === 'ready'
      ? catalog.state.data
      : null;

  const templates =
    catalogData?.reports.map((template) => {
      if (template.report_type === 'customers') {
        return {
          ...template,
          label: 'Clients',
        };
      }

      if (
        template.report_type === 'interactions'
      ) {
        return {
          ...template,
          label: 'Client interactions',
        };
      }

      return template;
    }) ?? [];

  const rawBuild = searchParams.get('build');

  const parsedBuild =
    rawBuild === null
      ? null
      : reportTypeSchema.safeParse(rawBuild);

  const buildType =
    parsedBuild?.success === true
      ? parsedBuild.data
      : null;

  const invalidBuild =
    rawBuild !== null &&
    parsedBuild?.success !== true;

  const selectedTemplate =
    buildType === null
      ? null
      : templates.find(
          (template) =>
            template.report_type === buildType,
        ) ?? null;

  const unavailableBuild =
    buildType !== null &&
    catalogData !== null &&
    selectedTemplate === null;

  function setBuild(type: ReportType | null) {
    const next = new URLSearchParams(
      searchParams,
    );

    if (type === null) {
      next.delete('build');
    } else {
      next.set('build', type);
    }

    setSearchParams(next);
  }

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
          'Retry information could not be saved. Allow session storage and check Saved reports.',
      }));

      return false;
    }
  }

  function openSavedReport(id: number) {
    setBuild(null);
    setSelectedId(id);
    setView('saved');
  }

  function changeTab(tab: Tab) {
    if (working) {
      return;
    }

    setBuild(null);
    setView(tab);
    setSelectedId(null);
    setSuccess('');
  }

  const firstTemplate = templates[0] ?? null;

  const tabs: Array<{
    value: Tab;
    label: string;
  }> = [
    {
      value: 'analytics',
      label: 'Analytics',
    },
    {
      value: 'saved',
      label: 'Saved reports',
    },
  ];

  return (
    <section className="reports">
      <PageHeader
        title="Reports & Analytics"
        description="Financial and operational insight across your business."
        actions={
          <Button
            variant="primary"
            disabled={
              working || firstTemplate === null
            }
            onClick={() => {
              if (firstTemplate) {
                setSelectedId(null);

                setBuild(
                  recovery.pending?.report_type ??
                    firstTemplate.report_type,
                );
              }
            }}
          >
            Build report
          </Button>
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
            aria-current={
              view === tab.value
                ? 'page'
                : undefined
            }
            onClick={() =>
              changeTab(tab.value)
            }
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <div className="reports__content">
        {success ? (
          <p
            className="reports__success"
            role="status"
          >
            {success}
          </p>
        ) : null}

        <ReportNotice
          state={catalog.state}
          retry={catalog.reload}
        />

        {invalidBuild ? (
          <div
            className="reports__error"
            role="alert"
          >
            <p>
              The requested report type is not valid.
            </p>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setBuild(null)}
            >
              Clear request
            </Button>
          </div>
        ) : null}

        {unavailableBuild ? (
          <div
            className="reports__error"
            role="alert"
          >
            <p>
              This report is not available with your
              current permissions.
            </p>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setBuild(null)}
            >
              Close
            </Button>
          </div>
        ) : null}

        {(recovery.pending || recovery.error) &&
        !working ? (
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

              {recovery.pending ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={working}
                  onClick={() =>
                    setBuild(
                      recovery.pending!
                        .report_type,
                    )
                  }
                >
                  Open retry
                </Button>
              ) : null}

              <label className="reports__check">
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

                I checked Saved reports and want to clear
                this retry request.
              </label>

              <Button
                variant="secondary"
                size="sm"
                disabled={
                  working || !acknowledged
                }
                onClick={() => persist(null)}
              >
                Clear retry request
              </Button>
            </div>
          </Panel>
        ) : null}

        {view === 'analytics' ? (
          <Analytics
            businessId={businessId}
            onBuild={(type) => {
              setSelectedId(null);
              setBuild(type);
            }}
          />
        ) : selectedId === null ? (
          <SavedReports
            businessId={businessId}
            currentUserId={currentUserId}
            version={version}
            open={openSavedReport}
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
                (current) => current + 1,
              );
            }}
          />
        )}
      </div>

      {selectedTemplate &&
      catalogData &&
      !recovery.error ? (
        <ReportBuilderDrawer
          key={selectedTemplate.report_type}
          open
          template={selectedTemplate}
          templates={templates}
          businessId={businessId}
          canGenerate={canGenerate}
          maxRows={
            catalogData.max_snapshot_rows
          }
          pending={
            recovery.pending?.report_type ===
            selectedTemplate.report_type
              ? recovery.pending
              : null
          }
          working={working}
          persist={persist}
          setWorking={setWorking}
          onTypeChange={setBuild}
          onClose={() => setBuild(null)}
          onSaved={(report) => {
            setVersion(
              (current) => current + 1,
            );

            setSuccess(
              `Saved report #${report.report_id}.`,
            );

            openSavedReport(report.report_id);
          }}
        />
      ) : null}
    </section>
  );
}

export default function ReportsPage(
  props: Props,
) {
  if (
    !props.permissions.includes('reports.read')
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