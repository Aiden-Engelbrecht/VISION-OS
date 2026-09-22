import { useState } from 'react';

import {
  crmDate,
  crmRequest,
  customerResultSchema,
} from '../../lib/crmApi';

import type { Customer } from '../../lib/crmApi';

import CustomerForm from './CustomerForm';
import InteractionPanel from './InteractionPanel';

import {
  CrmMutationNotice,
  CrmQueryNotice,
} from './CrmShared';

import {
  useCrmMutation,
  useCrmQuery,
} from './useCrm';

function CustomerStateButton({
  businessId,
  customer,
  onChanged,
}: {
  businessId: number;
  customer: Customer;
  onChanged: () => void;
}) {
  const mutation = useCrmMutation();

  return (
    <div>
      <button
        type="button"
        className={
          customer.is_active ? 'crm-danger' : 'primary'
        }
        disabled={mutation.busy || mutation.blocked}
        onClick={() => {
          const confirmed = window.confirm(
            customer.is_active
              ? `Archive "${customer.customer_name}"? Its history will remain available.`
              : `Reactivate "${customer.customer_name}"?`,
          );

          if (!confirmed) return;

          void mutation.run(
            () =>
              crmRequest(
                businessId,
                `/customers/${customer.customer_id}`,
                customerResultSchema,
                {
                  method: 'PATCH',

                  body: {
                    expected_revision: customer.revision,
                    is_active: !customer.is_active,
                  },
                },
              ),

            () => onChanged(),
          );
        }}
      >
        {mutation.busy
          ? 'Saving…'
          : customer.is_active
            ? 'Archive customer'
            : 'Reactivate customer'}
      </button>

      <CrmMutationNotice
        error={mutation.error}
        blocked={mutation.blocked}
      />

      {mutation.blocked && (
        <button
          type="button"
          className="secondary"
          onClick={onChanged}
        >
          Reload customer
        </button>
      )}
    </div>
  );
}

export default function CustomerDetail({
  businessId,
  customerId,
  canManage,
  onBack,
  onChanged,
}: {
  businessId: number;
  customerId: number;
  canManage: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);

  const query = useCrmQuery(
    businessId,
    `/customers/${customerId}`,
    customerResultSchema,
  );

  function refresh() {
    setEditing(false);
    query.reload();
    onChanged();
  }

  const customer = query.data?.customer;

  return (
    <section>
      <div className="crm-actions crm-section">
        <button
          type="button"
          className="secondary"
          onClick={onBack}
        >
          Back to customers
        </button>

        <button
          type="button"
          className="secondary"
          onClick={refresh}
        >
          Refresh customer
        </button>
      </div>

      <CrmQueryNotice query={query} />

      {customer && (
        <>
          <section className="crm-card">
            <div className="crm-heading">
              <div>
                <span className="crm-badge">
                  {customer.is_active ? 'Active' : 'Archived'}
                </span>

                {customer.needs_follow_up && (
                  <span className="crm-badge crm-badge-warning">
                    Needs follow-up
                  </span>
                )}

                <h2>{customer.customer_name}</h2>

                <p className="muted">
                  Customer #{customer.customer_id}
                </p>
              </div>

              {canManage && !editing && (
                <div className="crm-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setEditing(true)}
                  >
                    Edit customer
                  </button>

                  <CustomerStateButton
                    key={customer.revision}
                    businessId={businessId}
                    customer={customer}
                    onChanged={refresh}
                  />
                </div>
              )}
            </div>

            <dl className="crm-details">
              <div>
                <dt>Contact person</dt>
                <dd>{customer.contact_person ?? '—'}</dd>
              </div>

              <div>
                <dt>Email</dt>
                <dd>{customer.email ?? '—'}</dd>
              </div>

              <div>
                <dt>Phone</dt>
                <dd>{customer.phone ?? '—'}</dd>
              </div>

              <div>
                <dt>Contract status</dt>
                <dd>{customer.contract_status}</dd>
              </div>

              <div>
                <dt>Valid interactions</dt>
                <dd>{customer.interaction_count}</dd>
              </div>

              <div>
                <dt>Last valid interaction</dt>
                <dd>{crmDate(customer.last_interaction_at)}</dd>
              </div>

              <div>
                <dt>Created</dt>
                <dd>{crmDate(customer.created_at)}</dd>
              </div>

              <div>
                <dt>Profile updated</dt>
                <dd>{crmDate(customer.updated_at)}</dd>
              </div>
            </dl>
          </section>

          {canManage && editing && (
            <CustomerForm
              key={customer.revision}
              businessId={businessId}
              customer={customer}
              onSaved={refresh}
              onCancel={refresh}
            />
          )}

          <InteractionPanel
            businessId={businessId}
            customer={customer}
            canManage={canManage}
            onChanged={refresh}
          />
        </>
      )}
    </section>
  );
}