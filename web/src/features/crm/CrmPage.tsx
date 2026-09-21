import { useState } from 'react';

import {
  contractOptions,
  crmDate,
  crmPath,
  customersResultSchema,
  formText,
  overviewSchema,
} from '../../lib/crmApi';

import CustomerDetail from './CustomerDetail';
import CustomerForm from './CustomerForm';
import CrmAudit from './CrmAudit';

import {
  CrmPagination,
  CrmQueryNotice,
} from './CrmShared';

import { useCrmQuery } from './useCrm';

import './crm.css';

type Props = {
  businessId: number;
  businessName: string;
  permissions: string[];
};

type Filters = {
  q: string;
  active: string;
  contract_status: string;
  follow_up: string;
  sort: string;
};

const initialFilters: Filters = {
  q: '',
  active: 'true',
  contract_status: '',
  follow_up: 'all',
  sort: 'name',
};

function CrmWorkspace({
  businessId,
  businessName,
  permissions,
}: Props) {
  const [view, setView] =
    useState<'customers' | 'audit'>('customers');

  const [selectedId, setSelectedId] =
    useState<number | null>(null);

  const [creating, setCreating] = useState(false);

  const [filters, setFilters] =
    useState<Filters>(initialFilters);

  const [filterVersion, setFilterVersion] = useState(0);
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(20);

  const canManage = permissions.includes('crm.manage');
  const canAudit = permissions.includes('audit.read');

  const overview = useCrmQuery(
    businessId,
    '/overview',
    overviewSchema,
  );

  const customers = useCrmQuery(
    businessId,

    view === 'customers' && selectedId === null
      ? crmPath('/customers', {
          ...filters,
          limit,
          offset,
        })
      : null,

    customersResultSchema,
  );

  function reloadAll() {
    customers.reload();
    overview.reload();
  }

  function backToCustomers() {
    setSelectedId(null);
    setCreating(false);
    reloadAll();
  }

  return (
    <div className="crm">
      <header className="crm-heading">
        <div>
          <p className="eyebrow">CUSTOMER RELATIONSHIPS</p>
          <h1>CRM</h1>
          <p className="muted">{businessName}</p>
        </div>

        {view === 'customers' &&
          selectedId === null &&
          canManage &&
          !creating && (
            <button
              type="button"
              className="primary"
              onClick={() => setCreating(true)}
            >
              Create customer
            </button>
          )}
      </header>

      <CrmQueryNotice query={overview} />

      {overview.data && (
        <>
          <div className="crm-stats">
            <div className="crm-stat">
              <span>Active customers</span>
              <strong>
                {overview.data.customers.active_customers}
              </strong>
            </div>

            <div className="crm-stat">
              <span>Active contracts</span>
              <strong>
                {overview.data.customers.active_contracts}
              </strong>
            </div>

            <div className="crm-stat">
              <span>Needs follow-up</span>
              <strong>
                {overview.data.customers.needs_follow_up}
              </strong>
            </div>

            <div className="crm-stat">
              <span>Interactions in 30 days</span>
              <strong>
                {overview.data.valid_interactions_last_30_days}
              </strong>
            </div>
          </div>

          <p className="muted">
            {overview.data.customers.total_customers}
            {' '}customers in total ·{' '}
            {overview.data.customers.inactive_customers}
            {' '}archived ·{' '}
            {overview.data.customers.pending_contracts}
            {' '}pending contracts
          </p>

          <p className="muted">
            Follow-up means no valid interaction, or none
            within the last 30 days. Updated{' '}
            {crmDate(overview.data.as_of)} SAST.
          </p>
        </>
      )}

      <nav className="crm-tabs" aria-label="CRM sections">
        <button
          type="button"
          className={
            view === 'customers' ? 'primary' : 'secondary'
          }
          aria-pressed={view === 'customers'}
          onClick={() => {
            setView('customers');
            backToCustomers();
          }}
        >
          Customers
        </button>

        {canAudit && (
          <button
            type="button"
            className={
              view === 'audit' ? 'primary' : 'secondary'
            }
            aria-pressed={view === 'audit'}
            onClick={() => {
              setView('audit');
              setCreating(false);
              setSelectedId(null);
            }}
          >
            CRM audit
          </button>
        )}

        <button
          type="button"
          className="secondary"
          onClick={() => {
            setView('customers');
            setSelectedId(null);
            setCreating(false);

            setFilters({
              ...initialFilters,
              follow_up: 'true',
            });

            setOffset(0);
            setFilterVersion((value) => value + 1);
            reloadAll();
          }}
        >
          Customers needing follow-up
        </button>
      </nav>

      {view === 'audit' && (
        canAudit ? (
          <CrmAudit businessId={businessId} />
        ) : (
          <p className="crm-notice">
            You do not have permission to view CRM audit.
          </p>
        )
      )}

      {view === 'customers' && selectedId !== null && (
        <CustomerDetail
          key={selectedId}
          businessId={businessId}
          customerId={selectedId}
          canManage={canManage}
          onBack={backToCustomers}
          onChanged={reloadAll}
        />
      )}

      {view === 'customers' && selectedId === null && (
        <>
          {canManage && creating && (
            <CustomerForm
              businessId={businessId}
              onSaved={(customer) => {
                setCreating(false);
                setSelectedId(customer.customer_id);
                reloadAll();
              }}
              onCancel={() => {
                setCreating(false);
                reloadAll();
              }}
            />
          )}

          <form
            key={filterVersion}
            className="crm-card crm-filters"
            onSubmit={(event) => {
              event.preventDefault();

              const form = new FormData(event.currentTarget);

              setFilters({
                q: formText(form, 'q'),
                active: formText(form, 'active'),
                contract_status: formText(
                  form,
                  'contract_status',
                ),
                follow_up: formText(form, 'follow_up'),
                sort: formText(form, 'sort'),
              });

              setOffset(0);
              customers.reload();
            }}
          >
            <div className="crm-form-grid">
              <label>
                Search customers
                <input
                  name="q"
                  maxLength={200}
                  placeholder="Name, contact, email or phone"
                  defaultValue={filters.q}
                />
              </label>

              <label>
                Customer state
                <select
                  name="active"
                  defaultValue={filters.active}
                >
                  <option value="true">Active</option>
                  <option value="false">Archived</option>
                  <option value="all">All customers</option>
                </select>
              </label>

              <label>
                Contract status
                <select
                  name="contract_status"
                  defaultValue={filters.contract_status}
                >
                  <option value="">All statuses</option>

                  {contractOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Follow-up
                <select
                  name="follow_up"
                  defaultValue={filters.follow_up}
                >
                  <option value="all">All</option>
                  <option value="true">Needs follow-up</option>
                  <option value="false">
                    Not flagged for follow-up
                  </option>
                </select>
              </label>

              <label>
                Sort
                <select
                  name="sort"
                  defaultValue={filters.sort}
                >
                  <option value="name">Customer name</option>
                  <option value="newest">Newest first</option>
                  <option value="last_contact">
                    Most recent contact
                  </option>
                </select>
              </label>
            </div>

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
                  setFilterVersion((value) => value + 1);
                  customers.reload();
                }}
              >
                Clear
              </button>

              <button
                type="button"
                className="secondary"
                onClick={reloadAll}
              >
                Refresh customers
              </button>
            </div>
          </form>

          <CrmQueryNotice query={customers} />

          {customers.data && (
            <>
              {customers.data.customers.length === 0 ? (
                <p className="crm-notice">
                  No customers match these filters.
                  Clear the filters or create a customer.
                </p>
              ) : (
                <div className="crm-table-scroll">
                  <table className="crm-table">
                    <caption className="crm-sr-only">
                      Business customers
                    </caption>

                    <thead>
                      <tr>
                        <th scope="col">Customer</th>
                        <th scope="col">Contact</th>
                        <th scope="col">Contract</th>
                        <th scope="col">State</th>
                        <th scope="col">Last contact</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>

                    <tbody>
                      {customers.data.customers.map(
                        (customer) => (
                          <tr key={customer.customer_id}>
                            <td>
                              <strong>
                                {customer.customer_name}
                              </strong>

                              {customer.needs_follow_up && (
                                <div>
                                  <span className="crm-badge crm-badge-warning">
                                    Needs follow-up
                                  </span>
                                </div>
                              )}
                            </td>

                            <td>
                              <div>
                                {customer.contact_person ?? '—'}
                              </div>

                              <div className="muted">
                                {customer.email ?? customer.phone ?? '—'}
                              </div>
                            </td>

                            <td>{customer.contract_status}</td>

                            <td>
                              {customer.is_active
                                ? 'Active'
                                : 'Archived'}
                            </td>

                            <td>
                              {crmDate(
                                customer.last_interaction_at,
                              )}
                            </td>

                            <td>
                              <button
                                type="button"
                                className="secondary"
                                aria-label={
                                  `Open ${customer.customer_name}`
                                }
                                onClick={() => {
                                  setCreating(false);
                                  setSelectedId(
                                    customer.customer_id,
                                  );
                                }}
                              >
                                Open
                              </button>
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <CrmPagination
                pagination={customers.data.pagination}
                onOffset={setOffset}
                onLimit={(value) => {
                  setLimit(value);
                  setOffset(0);
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function CrmPage(props: Props) {
  if (!props.permissions.includes('crm.read')) {
    return (
      <section className="panel">
        <h1>CRM access unavailable</h1>
        <p>You do not have permission to view customers.</p>
      </section>
    );
  }

  return <CrmWorkspace {...props} />;
}