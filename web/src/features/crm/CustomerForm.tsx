import {
  contractOptions,
  crmRequest,
  customerResultSchema,
  formText,
} from '../../lib/crmApi';

import type { Customer } from '../../lib/crmApi';

import { CrmMutationNotice } from './CrmShared';
import { useCrmMutation } from './useCrm';

type CustomerFormProps = {
  businessId: number;
  customer?: Customer;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
};

export default function CustomerForm({
  businessId,
  customer,
  onSaved,
  onCancel,
}: CustomerFormProps) {
  const mutation = useCrmMutation();
  const editing = customer !== undefined;

  return (
    <section
      className="crm-card"
      aria-labelledby="crm-client-form-heading"
    >
      <div className="crm-card__heading">
        <div>
          <h2
            id="crm-client-form-heading"
            className="crm-card__title"
          >
            {editing ? 'Edit client' : 'Create client'}
          </h2>

          <p className="crm-card__subtitle">
            Add the client’s organisation and primary
            contact details.
          </p>
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();

          const form = new FormData(event.currentTarget);

          const body = {
            customer_name: formText(
              form,
              'customer_name',
            ),

            contact_person:
              formText(form, 'contact_person') || null,

            email:
              formText(form, 'email') || null,

            phone:
              formText(form, 'phone') || null,

            contract_status: formText(
              form,
              'contract_status',
            ),

            ...(customer
              ? {
                  expected_revision:
                    customer.revision,
                }
              : {}),
          };

          void mutation.run(
            () =>
              crmRequest(
                businessId,

                customer
                  ? `/customers/${customer.customer_id}`
                  : '/customers',

                customerResultSchema,

                {
                  method: customer
                    ? 'PATCH'
                    : 'POST',

                  body,
                },
              ),

            (result) => {
              onSaved(result.customer);
            },
          );
        }}
      >
        <fieldset
          disabled={
            mutation.busy || mutation.blocked
          }
        >
          <div className="crm-form-grid">
            <label>
              <span>
                Client name{' '}
                <span
                  className="crm-required"
                  aria-hidden="true"
                >
                  *
                </span>
              </span>

              <input
                name="customer_name"
                required
                maxLength={200}
                autoComplete="organization"
                placeholder="Enter the client or organisation name"
                defaultValue={
                  customer?.customer_name ?? ''
                }
              />
            </label>

            <label>
              <span>
                Contact person{' '}
                <span className="crm-optional">
                  (optional)
                </span>
              </span>

              <input
                name="contact_person"
                maxLength={200}
                autoComplete="name"
                placeholder="Primary contact name"
                defaultValue={
                  customer?.contact_person ?? ''
                }
              />
            </label>

            <label>
              <span>
                Email{' '}
                <span className="crm-optional">
                  (optional)
                </span>
              </span>

              <input
                name="email"
                type="email"
                maxLength={254}
                autoComplete="email"
                placeholder="client@example.com"
                defaultValue={
                  customer?.email ?? ''
                }
              />
            </label>

            <label>
              <span>
                Phone{' '}
                <span className="crm-optional">
                  (optional)
                </span>
              </span>

              <input
                name="phone"
                type="tel"
                maxLength={40}
                autoComplete="tel"
                placeholder="Contact number"
                defaultValue={
                  customer?.phone ?? ''
                }
              />
            </label>

            <label>
              <span>Contract status</span>

              <select
                name="contract_status"
                defaultValue={
                  customer?.contract_status ??
                  'none'
                }
              >
                {contractOptions.map((status) => (
                  <option
                    key={status}
                    value={status}
                  >
                    {formatContractStatus(status)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="crm-form-help">
            Fields marked with an asterisk (*) are
            required.
          </p>

          <div className="crm-actions">
            <button
              className="primary"
              type="submit"
            >
              {mutation.busy
                ? 'Saving…'
                : editing
                  ? 'Save client'
                  : 'Create client'}
            </button>

            <button
              type="button"
              className="secondary"
              disabled={mutation.busy}
              onClick={onCancel}
            >
              {mutation.blocked
                ? 'Close and reload'
                : 'Cancel'}
            </button>
          </div>
        </fieldset>

        <CrmMutationNotice
          error={mutation.error}
          blocked={mutation.blocked}
        />
      </form>
    </section>
  );
}

function formatContractStatus(
  status: (typeof contractOptions)[number],
) {
  const labels: Record<
    (typeof contractOptions)[number],
    string
  > = {
    none: 'No contract',
    pending: 'Pending',
    active: 'Active',
    expired: 'Expired',
    terminated: 'Terminated',
  };

  return labels[status];
}