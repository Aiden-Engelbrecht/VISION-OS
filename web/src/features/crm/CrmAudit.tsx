import { FormEvent, useState } from 'react';

import {
  auditResultSchema,
  crmDate,
  crmPath,
} from '../../lib/crmApi';

import {
  CrmPagination,
  CrmQueryNotice,
} from './CrmShared';

import { useCrmQuery } from './useCrm';

type CrmAuditProps = {
  businessId: number;
};

type AuditFilters = {
  entity_name: string;
  entity_id: string;
  action: string;
};

const INITIAL_FILTERS: AuditFilters = {
  entity_name: '',
  entity_id: '',
  action: '',
};

const DEFAULT_LIMIT = 20;

export default function CrmAudit({
  businessId,
}: CrmAuditProps) {
  const [draftFilters, setDraftFilters] =
    useState<AuditFilters>(INITIAL_FILTERS);

  const [appliedFilters, setAppliedFilters] =
    useState<AuditFilters>(INITIAL_FILTERS);

  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [validationError, setValidationError] =
    useState('');

  const query = useCrmQuery(
    businessId,

    crmPath('/audit', {
      entity_name:
        appliedFilters.entity_name || undefined,

      entity_id:
        appliedFilters.entity_id || undefined,

      action:
        appliedFilters.action || undefined,

      limit,
      offset,
    }),

    auditResultSchema,
  );

  function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const nextFilters: AuditFilters = {
      entity_name: draftFilters.entity_name.trim(),
      entity_id: draftFilters.entity_id.trim(),
      action: draftFilters.action.trim(),
    };

    if (
      nextFilters.entity_id &&
      !nextFilters.entity_name
    ) {
      setValidationError(
        'Choose an entity type before filtering by record ID.',
      );

      return;
    }

    if (
      nextFilters.entity_id &&
      !/^\d+$/.test(nextFilters.entity_id)
    ) {
      setValidationError(
        'Record ID must be a whole number.',
      );

      return;
    }

    setValidationError('');
    setAppliedFilters(nextFilters);
    setOffset(0);
    query.reload();
  }

  function handleClear() {
    setDraftFilters({ ...INITIAL_FILTERS });
    setAppliedFilters({ ...INITIAL_FILTERS });
    setValidationError('');
    setOffset(0);
    query.reload();
  }

  function handleLimit(nextLimit: number) {
    setLimit(nextLimit);
    setOffset(0);
  }

  return (
    <section
      className="crm-audit"
      aria-labelledby="crm-audit-heading"
    >
      <header className="crm-audit__header">
        <div>
          <h2
            id="crm-audit-heading"
            className="crm-audit__title"
          >
            Audit history
          </h2>

          <p className="crm-audit__subtitle">
            Review customer and interaction changes for
            this business. Times are shown in South
            African time.
          </p>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={query.reload}
          disabled={query.loading}
        >
          {query.loading
            ? 'Refreshing…'
            : 'Refresh audit'}
        </button>
      </header>

      <form
        className="crm-card crm-audit__filters"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="crm-form-grid">
          <label>
            <span>Entity type</span>

            <select
              name="entity_name"
              value={draftFilters.entity_name}
              onChange={(event) => {
                const entityName = event.target.value;

                setDraftFilters((current) => ({
                  ...current,
                  entity_name: entityName,
                  entity_id:
                    entityName === ''
                      ? ''
                      : current.entity_id,
                }));
              }}
            >
              <option value="">
                All CRM entities
              </option>

              <option value="customer">
                Customer
              </option>

              <option value="customer_interaction">
                Interaction
              </option>
            </select>
          </label>

          <label>
            <span>Record ID</span>

            <input
              name="entity_id"
              type="number"
              inputMode="numeric"
              min={1}
              max={2147483647}
              step={1}
              placeholder="For example, 42"
              value={draftFilters.entity_id}
              disabled={!draftFilters.entity_name}
              onChange={(event) => {
                setDraftFilters((current) => ({
                  ...current,
                  entity_id: event.target.value,
                }));
              }}
            />
          </label>

          <label>
            <span>Action</span>

            <select
              name="action"
              value={draftFilters.action}
              onChange={(event) => {
                setDraftFilters((current) => ({
                  ...current,
                  action: event.target.value,
                }));
              }}
            >
              <option value="">All actions</option>
              <option value="CREATE">Created</option>
              <option value="UPDATE">Updated</option>
              <option value="DELETE">Deleted</option>
            </select>
          </label>
        </div>

        {validationError ? (
          <p className="crm-error" role="alert">
            {validationError}
          </p>
        ) : null}

        <div className="crm-actions">
          <button
            type="submit"
            className="primary"
          >
            Apply filters
          </button>

          <button
            type="button"
            className="secondary"
            onClick={handleClear}
          >
            Clear
          </button>
        </div>
      </form>

      <CrmQueryNotice query={query} />

      {query.data ? (
        <>
          {query.data.events.length === 0 ? (
            <div className="crm-card crm-audit__empty">
              <h3>No audit entries found</h3>

              <p>
                No CRM activity matches the selected
                filters.
              </p>
            </div>
          ) : (
            <div className="crm-audit__table-scroll">
              <table className="crm-audit__table">
                <caption className="sr-only">
                  CRM customer and interaction audit
                  events
                </caption>

                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Action</th>
                    <th scope="col">Record</th>
                    <th scope="col">Description</th>
                  </tr>
                </thead>

                <tbody>
                  {query.data.events.map((event) => (
                    <tr key={event.audit_log_id}>
                      <td>
                        <time
                          dateTime={event.action_date}
                        >
                          {crmDate(
                            event.action_date,
                          )}
                        </time>
                      </td>

                      <td>
                        {event.actor_name ??
                          (event.user_id
                            ? `User #${event.user_id}`
                            : 'System / database')}
                      </td>

                      <td>
                        <span className="crm-badge">
                          {formatAction(
                            event.action,
                          )}
                        </span>
                      </td>

                      <td>
                        <div className="crm-audit__entity">
                          <strong>
                            {formatEntityName(
                              event.entity_name,
                            )}
                          </strong>

                          <span>
                            #{event.entity_id}
                          </span>
                        </div>
                      </td>

                      <td className="crm-audit__details">
                        {event.description ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <CrmPagination
            pagination={query.data.pagination}
            onOffset={setOffset}
            onLimit={handleLimit}
          />
        </>
      ) : null}
    </section>
  );
}

function formatAction(
  action: 'CREATE' | 'UPDATE' | 'DELETE',
) {
  const labels = {
    CREATE: 'Created',
    UPDATE: 'Updated',
    DELETE: 'Deleted',
  } as const;

  return labels[action];
}

function formatEntityName(
  entityName:
    | 'customer'
    | 'customer_interaction',
) {
  if (entityName === 'customer_interaction') {
    return 'Interaction';
  }

  return 'Customer';
}