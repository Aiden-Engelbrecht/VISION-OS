import {
  useEffect,
  useState,
  type ReactNode,
  type SubmitEventHandler,
} from 'react';

import {
  auditEntities,
  auditEntityLabels,
  auditOperations,
  auditQuery,
  emptyAuditFilters,
  getAuditEvents,
  type AuditEntity,
  type AuditFilters,
  type AuditOperation,
  type AuditResponse,
} from '../../lib/auditApi';

import './audit.css';

const operationLabels: Record<AuditOperation, string> = {
  CREATE: 'Created',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
};

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'error';
      message: string;
    }
  | {
      kind: 'ready';
      data: AuditResponse;
    };

type AuditResultsProps = {
  businessId: number;
  query: string;
  filterForm: ReactNode;
  appliedSummary: string;
  onRetry: () => void;
  onPage: (offset: number) => void;
};

function formatAuditTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('en-ZA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function AuditResults({
  businessId,
  query,
  filterForm,
  appliedSummary,
  onRetry,
  onPage,
}: AuditResultsProps) {
  const [state, setState] = useState<LoadState>({
    kind: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    getAuditEvents(query, businessId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            data,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Audit events could not be loaded.',
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [businessId, query]);

  const resultsSummary =
    state.kind === 'ready'
      ? `${state.data.pagination.total} recorded`
      : state.kind === 'loading'
        ? 'Loading events'
        : 'Events unavailable';

  return (
    <section className="co-panel">
      <div className="co-toolbar audit-events-toolbar">
        <h2>Events</h2>

        <div className="audit-results-summary">
          <span>{resultsSummary}</span>
          <span aria-hidden="true">·</span>
          <span>Newest first</span>
        </div>
      </div>

      <div className="audit-events-filters">
        {filterForm}

        <p className="audit-applied-summary">
          {appliedSummary}
        </p>
      </div>

      {state.kind === 'loading' ? (
        <div
          className="audit-loading"
          role="status"
          aria-live="polite"
        >
          Loading audit events…
        </div>
      ) : null}

      {state.kind === 'error' ? (
        <div className="audit-results-error">
          <p className="co-error" role="alert">
            {state.message}
          </p>

          <div className="co-actions co-actions--spaced">
            <button type="button" onClick={onRetry}>
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {state.kind === 'ready' ? (
        <>
          {state.data.events.length === 0 ? (
            <div className="audit-empty">
              <h3>
                {state.data.pagination.offset > 0
                  ? 'No events on this page'
                  : 'No matching audit events'}
              </h3>

              <p>
                {state.data.pagination.offset > 0
                  ? 'Return to an earlier page or refresh the results.'
                  : 'Try clearing the filters. Only changes recorded after audit logging was enabled can appear.'}
              </p>
            </div>
          ) : (
            <div
              className="co-table-wrap"
              tabIndex={0}
              role="region"
              aria-label="Audit events table"
            >
              <table className="audit-table">
                <caption className="co-sr-only">
                  Business audit events, newest first
                </caption>

                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Operation</th>
                    <th scope="col">Record</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>

                <tbody>
                  {state.data.events.map((auditEvent) => (
                    <tr key={auditEvent.audit_log_id}>
                      <td>
                        <time
                          className="audit-time"
                          dateTime={auditEvent.action_date}
                        >
                          {formatAuditTime(
                            auditEvent.action_date,
                          )}
                        </time>

                        <small className="audit-secondary">
                          Event #{auditEvent.audit_log_id}
                        </small>
                      </td>

                      <td>
                        {auditEvent.user_id === null ? (
                          <>
                            <span className="audit-actor audit-actor--system">
                              No application identity
                            </span>

                            <small className="audit-secondary">
                              Database operation
                            </small>
                          </>
                        ) : (
                          <>
                            <strong className="audit-actor">
                              {auditEvent.actor_name ||
                                `User #${auditEvent.user_id}`}
                            </strong>

                            <small className="audit-secondary">
                              User #{auditEvent.user_id}
                            </small>
                          </>
                        )}
                      </td>

                      <td>
                        <span
                          className={[
                            'co-badge',
                            `audit-operation-${auditEvent.action.toLowerCase()}`,
                          ].join(' ')}
                        >
                          {operationLabels[auditEvent.action]}
                        </span>
                      </td>

                      <td>
                        <span className="audit-record">
                          {
                            auditEntityLabels[
                              auditEvent.entity_name
                            ]
                          }
                        </span>

                        <small className="audit-secondary">
                          Record #{auditEvent.entity_id}
                        </small>
                      </td>

                      <td>
                        <p className="co-full-description">
                          {auditEvent.description}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="co-pagination">
            <span>
              {state.data.pagination.total === 0 ||
              state.data.pagination.offset >=
                state.data.pagination.total
                ? 0
                : state.data.pagination.offset + 1}
              –
              {Math.min(
                state.data.pagination.offset +
                  state.data.pagination.limit,
                state.data.pagination.total,
              )}{' '}
              of {state.data.pagination.total}
            </span>

            <div className="co-actions">
              <button
                type="button"
                disabled={
                  state.data.pagination.offset === 0
                }
                onClick={() => {
                  onPage(
                    Math.max(
                      0,
                      state.data.pagination.offset -
                        state.data.pagination.limit,
                    ),
                  );
                }}
              >
                Previous
              </button>

              <button
                type="button"
                disabled={
                  state.data.pagination.offset +
                    state.data.pagination.limit >=
                    state.data.pagination.total ||
                  state.data.pagination.offset +
                    state.data.pagination.limit >
                    1000000
                }
                onClick={() => {
                  onPage(
                    state.data.pagination.offset +
                      state.data.pagination.limit,
                  );
                }}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

export default function AuditTrailPage({
  businessId,
  permissions,
}: {
  businessId: number;
  permissions: string[];
}) {
  const [draft, setDraft] = useState<AuditFilters>(
    emptyAuditFilters,
  );

  const [applied, setApplied] = useState<AuditFilters>(
    emptyAuditFilters,
  );

  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [filterError, setFilterError] = useState('');

  const canRead = permissions.includes('audit.read');

  const applyFilters: SubmitEventHandler<
    HTMLFormElement
  > = (event) => {
    event.preventDefault();

    const rawId = draft.entityId.trim();

    if (rawId) {
      if (!draft.entityName) {
        setFilterError(
          'Select a record type before entering a record ID.',
        );
        return;
      }

      const id = Number(rawId);

      if (
        !/^\d+$/.test(rawId) ||
        !Number.isInteger(id) ||
        id < 1 ||
        id > 2147483647
      ) {
        setFilterError(
          'Record ID must be a whole number between 1 and 2147483647.',
        );
        return;
      }
    }

    setFilterError('');

    setApplied({
      ...draft,
      entityId: rawId ? String(Number(rawId)) : '',
    });

    setOffset(0);
    setRevision((current) => current + 1);
  };

  function clearFilters() {
    setDraft(emptyAuditFilters);
    setApplied(emptyAuditFilters);
    setFilterError('');
    setOffset(0);
    setRevision((current) => current + 1);
  }

  function refresh() {
    setOffset(0);
    setRevision((current) => current + 1);
  }

  const query = auditQuery(applied, offset);

  const appliedSummary = `Applied: ${
    applied.entityName
      ? auditEntityLabels[applied.entityName]
      : 'All record types'
  }${applied.entityId ? ` #${applied.entityId}` : ''} · ${
    applied.action
      ? operationLabels[applied.action]
      : 'All operations'
  }`;

  if (!canRead) {
    return (
      <section className="co-page">
        <p className="co-error" role="alert">
          You do not have permission to view the audit
          trail.
        </p>
      </section>
    );
  }

  const filterForm = (
    <form
      className="audit-filter-form"
      onSubmit={applyFilters}
    >
      <div className="audit-filters">
        <select
          value={draft.entityName}
          aria-label="Record type"
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              entityName: event.target.value as
                | AuditEntity
                | '',
              entityId: '',
            }))
          }
        >
          <option value="">Record type</option>

          {auditEntities.map((entity) => (
            <option key={entity} value={entity}>
              {auditEntityLabels[entity]}
            </option>
          ))}
        </select>

        <input
          type="text"
          inputMode="numeric"
          maxLength={10}
          disabled={!draft.entityName}
          value={draft.entityId}
          aria-label="Record ID"
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              entityId: event.target.value,
            }))
          }
          placeholder={
            draft.entityName
              ? 'Record ID'
              : 'Select type first'
          }
        />

        <select
          value={draft.action}
          aria-label="Operation"
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              action: event.target.value as
                | AuditOperation
                | '',
            }))
          }
        >
          <option value="">Operation</option>

          {auditOperations.map((operation) => (
            <option key={operation} value={operation}>
              {operationLabels[operation]}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="co-primary audit-filters__apply"
        >
          Apply
        </button>

        <button
          type="button"
          className="audit-filters__clear"
          onClick={clearFilters}
        >
          Clear
        </button>
      </div>

      {filterError ? (
        <p
          className="co-error audit-filter-error"
          role="alert"
        >
          {filterError}
        </p>
      ) : null}
    </form>
  );

  return (
    <section
      className="co-page"
      aria-label="Audit trail"
    >
      <header className="co-header">
        <div>
          <span className="co-eyebrow">
            The Nerve / Governance
          </span>

          <h1>Audit trail</h1>

          <p>
            Review recorded changes to frameworks,
            requirements, assessments, and corrective
            actions.
          </p>
        </div>

        <button type="button" onClick={refresh}>
          Refresh events
        </button>
      </header>

      <AuditResults
        key={`${businessId}:${query}:${revision}`}
        businessId={businessId}
        query={query}
        filterForm={filterForm}
        appliedSummary={appliedSummary}
        onRetry={refresh}
        onPage={setOffset}
      />

      <p className="co-assessment-help audit-footnote">
        Times use your browser’s local time zone. Actor
        names reflect current user profiles. Events are
        read-only and cover changes recorded since audit
        logging was enabled.
      </p>
    </section>
  );
}