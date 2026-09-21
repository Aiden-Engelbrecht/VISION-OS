import { useState } from 'react';

import {
  auditResultSchema,
  crmDate,
  crmPath,
  formText,
} from '../../lib/crmApi';

import {
  CrmPagination,
  CrmQueryNotice,
} from './CrmShared';

import { useCrmQuery } from './useCrm';

type Filters = {
  entity_name: string;
  entity_id: string;
  action: string;
};

const initialFilters: Filters = {
  entity_name: '',
  entity_id: '',
  action: '',
};

export default function CrmAudit({
  businessId,
}: {
  businessId: number;
}) {
  const [filters, setFilters] =
    useState<Filters>(initialFilters);

  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(20);
  const [validation, setValidation] = useState('');
  const [filterVersion, setFilterVersion] = useState(0);

  const query = useCrmQuery(
    businessId,

    crmPath('/audit', {
      ...filters,
      limit,
      offset,
    }),

    auditResultSchema,
  );

  return (
    <section className="crm-section">
      <h2>CRM audit history</h2>

      <p className="muted">
        Customer and interaction changes for this business.
        Times are displayed in South African time.
      </p>

      <form
        key={filterVersion}
        className="crm-card crm-filters"
        onSubmit={(event) => {
          event.preventDefault();

          const form = new FormData(event.currentTarget);

          const next = {
            entity_name: formText(form, 'entity_name'),
            entity_id: formText(form, 'entity_id'),
            action: formText(form, 'action'),
          };

          if (next.entity_id && !next.entity_name) {
            setValidation(
              'Choose an entity type when filtering by record ID.',
            );

            return;
          }

          setValidation('');
          setFilters(next);
          setOffset(0);
          query.reload();
        }}
      >
        <div className="crm-form-grid">
          <label>
            Entity
            <select
              name="entity_name"
              defaultValue={filters.entity_name}
            >
              <option value="">All CRM entities</option>
              <option value="customer">Customer</option>
              <option value="customer_interaction">
                Interaction
              </option>
            </select>
          </label>

          <label>
            Record ID
            <input
              name="entity_id"
              type="number"
              min={1}
              max={2147483647}
              step={1}
              defaultValue={filters.entity_id}
            />
          </label>

          <label>
            Action
            <select
              name="action"
              defaultValue={filters.action}
            >
              <option value="">All actions</option>
              <option value="CREATE">Create</option>
              <option value="UPDATE">Update</option>
              <option value="DELETE">Delete</option>
            </select>
          </label>
        </div>

        {validation && (
          <p className="crm-error" role="alert">
            {validation}
          </p>
        )}

        <div className="crm-actions">
          <button type="submit" className="primary">
            Apply
          </button>

          <button
            type="button"
            className="secondary"
            onClick={() => {
              setFilters({ ...initialFilters });
              setOffset(0);
              setValidation('');
              setFilterVersion((value) => value + 1);
              query.reload();
            }}
          >
            Clear
          </button>

          <button
            type="button"
            className="secondary"
            onClick={query.reload}
          >
            Refresh audit
          </button>
        </div>
      </form>

      <CrmQueryNotice query={query} />

      {query.data && (
        <>
          {query.data.events.length === 0 ? (
            <p className="crm-notice">
              No audit events match these filters.
            </p>
          ) : (
            <div className="crm-table-scroll">
              <table className="crm-table">
                <caption className="crm-sr-only">
                  CRM audit events
                </caption>

                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Action</th>
                    <th scope="col">Record</th>
                    <th scope="col">Description</th>
                  </tr>
                </thead>

                <tbody>
                  {query.data.events.map((event) => (
                    <tr key={event.audit_log_id}>
                      <td>{crmDate(event.action_date)}</td>

                      <td>
                        {event.actor_name ??
                          (
                            event.user_id
                              ? `User #${event.user_id}`
                              : 'System / database'
                          )}
                      </td>

                      <td>{event.action}</td>

                      <td>
                        {event.entity_name}
                        {' '}#{event.entity_id}
                      </td>

                      <td>{event.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <CrmPagination
            pagination={query.data.pagination}
            onOffset={setOffset}
            onLimit={(value) => {
              setLimit(value);
              setOffset(0);
            }}
          />
        </>
      )}
    </section>
  );
}