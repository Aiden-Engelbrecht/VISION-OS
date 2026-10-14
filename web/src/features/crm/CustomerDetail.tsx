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
import ClientDocuments from './ClientDocuments';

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
    <div className="crm-customer-state">
      <button
        type="button"
        className={
          customer.is_active
            ? 'crm-danger'
            : 'primary'
        }
        disabled={
          mutation.busy || mutation.blocked
        }
        onClick={() => {
          const confirmed = window.confirm(
            customer.is_active
              ? `Archive "${customer.customer_name}"? Its contact and interaction history will remain available.`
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
                    expected_revision:
                      customer.revision,
                    is_active:
                      !customer.is_active,
                  },
                },
              ),
            onChanged,
          );
        }}
      >
        {mutation.busy
          ? 'Saving…'
          : customer.is_active
            ? 'Archive'
            : 'Reactivate'}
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
          Reload client
        </button>
      )}
    </div>
  );
}

export default function CustomerDetail({
  businessId,
  customerId,
  canManage,
  onChanged,
}: {
  businessId: number;
  customerId: number;
  canManage: boolean;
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
    <section className="crm-detail-pane">
      <CrmQueryNotice query={query} />

      {customer && (
        <>
          <header className="crm-detail-pane__header">
            <div className="crm-detail-pane__identity">
              <div className="crm-detail-pane__badges">
                <span
                  className={
                    customer.is_active
                      ? 'crm-badge'
                      : 'crm-badge crm-badge-muted'
                  }
                >
                  {customer.is_active
                    ? 'Active'
                    : 'Archived'}
                </span>

                {customer.needs_follow_up && (
                  <span className="crm-badge crm-badge-warning">
                    Needs follow-up
                  </span>
                )}
              </div>

              <h2 className="crm-detail-pane__name">
                {customer.customer_name}
              </h2>

              <p className="crm-detail-pane__meta">
                Client #{customer.customer_id}
              </p>
            </div>

            {canManage && !editing && (
              <div className="crm-detail-pane__actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>

                <CustomerStateButton
                  key={customer.revision}
                  businessId={businessId}
                  customer={customer}
                  onChanged={refresh}
                />
              </div>
            )}
          </header>

          {canManage && editing && (
            <CustomerForm
              key={customer.revision}
              businessId={businessId}
              customer={customer}
              onSaved={refresh}
              onCancel={refresh}
            />
          )}

          {!editing && (
            <>
              <section className="crm-card">
                <header className="crm-card__heading">
                  <div>
                    <h3 className="crm-card__title">
                      Contact details
                    </h3>

                    <p className="crm-card__subtitle">
                      Client and contract information.
                    </p>
                  </div>
                </header>

                <dl className="crm-details">
                  <div>
                    <dt>Contact person</dt>
                    <dd>
                      {customer.contact_person ?? '—'}
                    </dd>
                  </div>

                  <div>
                    <dt>Email</dt>
                    <dd>
                      {customer.email ? (
                        <a
                          className="crm-contact-link"
                          href={`mailto:${customer.email}`}
                        >
                          {customer.email}
                        </a>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Phone</dt>
                    <dd>
                      {customer.phone ? (
                        <a
                          className="crm-contact-link"
                          href={`tel:${customer.phone}`}
                        >
                          {customer.phone}
                        </a>
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Contract</dt>
                    <dd>
                      {formatContractStatus(
                        customer.contract_status,
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Interactions</dt>
                    <dd>
                      {customer.interaction_count}
                    </dd>
                  </div>

                  <div>
                    <dt>Last contact</dt>
                    <dd>
                      {crmDate(
                        customer.last_interaction_at,
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Created</dt>
                    <dd>
                      {crmDate(customer.created_at)}
                    </dd>
                  </div>

                  <div>
                    <dt>Profile updated</dt>
                    <dd>
                      {crmDate(customer.updated_at)}
                    </dd>
                  </div>
                </dl>
              </section>

              <ClientDocuments
  businessId={businessId}
  customer={customer}
  canManage={canManage}
/>

<InteractionPanel
  businessId={businessId}
  customer={customer}
  canManage={canManage}
  onChanged={refresh}
/>
            </>
          )}
        </>
      )}
    </section>
  );
}

function formatContractStatus(
  value: Customer['contract_status'],
) {
  switch (value) {
    case 'none':
      return 'No contract';

    case 'pending':
      return 'Pending';

    case 'active':
      return 'Active';

    case 'expired':
      return 'Expired';

    case 'terminated':
      return 'Terminated';

    default:
      return value;
  }
}