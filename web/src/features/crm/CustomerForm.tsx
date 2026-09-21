import {
  contractOptions,
  crmRequest,
  customerResultSchema,
  formText,
} from '../../lib/crmApi';

import type { Customer } from '../../lib/crmApi';

import { useCrmMutation } from './useCrm';
import { CrmMutationNotice } from './CrmShared';

type Props = {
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
}: Props) {
  const mutation = useCrmMutation();

  return (
    <section className="crm-card">
      <h2>
        {customer ? 'Edit customer' : 'Create customer'}
      </h2>

      <p className="muted">
        Record the customer’s business and contact details.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();

          const form = new FormData(event.currentTarget);

          const body = {
            customer_name: formText(form, 'customer_name'),
            contact_person:
              formText(form, 'contact_person') || null,
            email: formText(form, 'email') || null,
            phone: formText(form, 'phone') || null,
            contract_status: formText(
              form,
              'contract_status',
            ),

            ...(customer
              ? { expected_revision: customer.revision }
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
                  method: customer ? 'PATCH' : 'POST',
                  body,
                },
              ),

            (result) => onSaved(result.customer),
          );
        }}
      >
        <fieldset
          disabled={mutation.busy || mutation.blocked}
        >
          <div className="crm-form-grid">
            <label>
              Customer name *
              <input
                name="customer_name"
                required
                maxLength={200}
                defaultValue={customer?.customer_name ?? ''}
              />
            </label>

            <label>
              Contact person
              <input
                name="contact_person"
                maxLength={200}
                defaultValue={customer?.contact_person ?? ''}
              />
            </label>

            <label>
              Email
              <input
                name="email"
                type="email"
                maxLength={254}
                defaultValue={customer?.email ?? ''}
              />
            </label>

            <label>
              Phone
              <input
                name="phone"
                type="tel"
                maxLength={40}
                defaultValue={customer?.phone ?? ''}
              />
            </label>

            <label>
              Contract status
              <select
                name="contract_status"
                defaultValue={
                  customer?.contract_status ?? 'none'
                }
              >
                {contractOptions.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button className="primary" type="submit">
            {mutation.busy
              ? 'Saving…'
              : customer
                ? 'Save customer'
                : 'Create customer'}
          </button>
        </fieldset>

        <CrmMutationNotice
          error={mutation.error}
          blocked={mutation.blocked}
        />

        <button
          type="button"
          className="secondary"
          disabled={mutation.busy}
          onClick={onCancel}
        >
          {mutation.blocked ? 'Close and reload' : 'Cancel'}
        </button>
      </form>
    </section>
  );
}