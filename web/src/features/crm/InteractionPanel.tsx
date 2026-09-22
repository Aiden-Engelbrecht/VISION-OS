import { useState } from 'react';

import {
  crmDate,
  crmPath,
  crmRequest,
  formText,
  interactionOptions,
  interactionResultSchema,
  interactionsResultSchema,
  localDateInput,
} from '../../lib/crmApi';

import type {
  Customer,
  Interaction,
} from '../../lib/crmApi';

import {
  CrmMutationNotice,
  CrmPagination,
  CrmQueryNotice,
} from './CrmShared';

import {
  useCrmMutation,
  useCrmQuery,
} from './useCrm';

type Editor =
  | { kind: 'create' }
  | { kind: 'edit'; interaction: Interaction }
  | { kind: 'void'; interaction: Interaction };

type Filters = {
  q: string;
  interaction_type: string;
  state: string;
  from_date: string;
  to_date: string;
};

const initialFilters: Filters = {
  q: '',
  interaction_type: '',
  state: 'valid',
  from_date: '',
  to_date: '',
};

function InteractionEditor({
  businessId,
  customerId,
  editor,
  onSaved,
  onCancel,
}: {
  businessId: number;
  customerId: number;
  editor: Editor;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const mutation = useCrmMutation();
  const [validation, setValidation] = useState('');

  const interaction =
    editor.kind === 'create'
      ? undefined
      : editor.interaction;

  const initialDate = localDateInput(
    interaction?.interaction_date ?? null,
  );

  const isVoid = editor.kind === 'void';

  return (
    <section className="crm-card crm-editor">
      <h3>
        {isVoid
          ? 'Void interaction'
          : interaction
            ? 'Edit interaction'
            : 'Record interaction'}
      </h3>

      {isVoid && (
        <p>
          This marks the interaction as invalid and keeps
          it in history. It cannot be restored through CRM.
        </p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setValidation('');

          const form = new FormData(event.currentTarget);

          let path: string;
          let method: 'POST' | 'PATCH';
          let body: Record<string, unknown>;

          if (editor.kind === 'void') {
            path =
              `/interactions/${editor.interaction.interaction_id}/void`;

            method = 'POST';

            body = {
              expected_revision:
                editor.interaction.revision,
              void_reason: formText(form, 'void_reason'),
            };
          } else {
            const dateValue = formText(
              form,
              'interaction_date',
            );

            body = {
              interaction_type: formText(
                form,
                'interaction_type',
              ),
              notes: formText(form, 'notes'),
            };

            if (
              dateValue &&
              (
                editor.kind === 'create' ||
                dateValue !== initialDate
              )
            ) {
              const date = new Date(dateValue);

              if (!Number.isFinite(date.getTime())) {
                setValidation('Enter a valid interaction time.');
                return;
              }

              body.interaction_date = date.toISOString();
            }

            if (editor.kind === 'edit') {
              path =
                `/interactions/${editor.interaction.interaction_id}`;

              method = 'PATCH';

              body.expected_revision =
                editor.interaction.revision;
            } else {
              path =
                `/customers/${customerId}/interactions`;

              method = 'POST';
            }
          }

          void mutation.run(
            () =>
              crmRequest(
                businessId,
                path,
                interactionResultSchema,
                { method, body },
              ),

            () => onSaved(),
          );
        }}
      >
        <fieldset
          disabled={mutation.busy || mutation.blocked}
        >
          {isVoid ? (
            <label>
              Reason *
              <textarea
                name="void_reason"
                required
                maxLength={500}
                rows={3}
              />
            </label>
          ) : (
            <>
              <div className="crm-form-grid">
                <label>
                  Interaction type *
                  <select
                    name="interaction_type"
                    defaultValue={
                      interaction?.interaction_type ?? 'call'
                    }
                  >
                    {interactionOptions.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Interaction time — your local time
                  <input
                    name="interaction_date"
                    type="datetime-local"
                    defaultValue={initialDate}
                    required={editor.kind === 'edit'}
                  />
                </label>
              </div>

              <p className="muted">
                For a new interaction, leave the time blank
                to use the current time. Future times are
                not allowed.
              </p>

              <label>
                Notes *
                <textarea
                  name="notes"
                  required
                  maxLength={10000}
                  rows={5}
                  defaultValue={interaction?.notes ?? ''}
                />
              </label>
            </>
          )}

          <button
            type="submit"
            className={isVoid ? 'crm-danger' : 'primary'}
          >
            {mutation.busy
              ? 'Saving…'
              : isVoid
                ? 'Confirm void'
                : 'Save interaction'}
          </button>
        </fieldset>

        {validation && (
          <p className="crm-error" role="alert">
            {validation}
          </p>
        )}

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

export default function InteractionPanel({
  businessId,
  customer,
  canManage,
  onChanged,
}: {
  businessId: number;
  customer: Customer;
  canManage: boolean;
  onChanged: () => void;
}) {
  const [filters, setFilters] =
    useState<Filters>(initialFilters);

  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(20);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [filterError, setFilterError] = useState('');
  const [filterVersion, setFilterVersion] = useState(0);

  const query = useCrmQuery(
    businessId,

    crmPath(
      `/customers/${customer.customer_id}/interactions`,
      {
        ...filters,
        limit,
        offset,
      },
    ),

    interactionsResultSchema,
  );

  function closeEditor() {
    setEditor(null);
    query.reload();
    onChanged();
  }

  return (
    <section className="crm-section">
      <div className="crm-heading">
        <div>
          <h2>Interaction history</h2>
          <p className="muted">
            Record conversations and keep a history of
            customer contact.
          </p>
        </div>

        {canManage && customer.is_active && !editor && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setEditor({ kind: 'create' });
            }}
          >
            Record interaction
          </button>
        )}
      </div>

      {!customer.is_active && (
        <p className="crm-notice">
          This customer is archived. Reactivate the customer
          to record or edit interactions. Existing records
          can still be viewed or voided.
        </p>
      )}

      {canManage && editor && (
        <InteractionEditor
          key={
            editor.kind === 'create'
              ? 'create'
              : `${editor.kind}-${editor.interaction.interaction_id}-${editor.interaction.revision}`
          }
          businessId={businessId}
          customerId={customer.customer_id}
          editor={editor}
          onSaved={closeEditor}
          onCancel={closeEditor}
        />
      )}

      <form
        key={filterVersion}
        className="crm-card crm-filters"
        onSubmit={(event) => {
          event.preventDefault();

          const form = new FormData(event.currentTarget);

          const next = {
            q: formText(form, 'q'),
            interaction_type: formText(
              form,
              'interaction_type',
            ),
            state: formText(form, 'state'),
            from_date: formText(form, 'from_date'),
            to_date: formText(form, 'to_date'),
          };

          if (
            next.from_date &&
            next.to_date &&
            next.from_date > next.to_date
          ) {
            setFilterError(
              'From date must not be after to date.',
            );

            return;
          }

          setFilterError('');
          setFilters(next);
          setOffset(0);
          query.reload();
        }}
      >
        <div className="crm-form-grid">
          <label>
            Search notes
            <input
              name="q"
              maxLength={200}
              defaultValue={filters.q}
            />
          </label>

          <label>
            Type
            <select
              name="interaction_type"
              defaultValue={filters.interaction_type}
            >
              <option value="">All types</option>

              {interactionOptions.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label>
            Record state
            <select
              name="state"
              defaultValue={filters.state}
            >
              <option value="valid">Valid</option>
              <option value="voided">Voided</option>
              <option value="all">All records</option>
            </select>
          </label>

          <label>
            From date
            <input
              type="date"
              name="from_date"
              defaultValue={filters.from_date}
            />
          </label>

          <label>
            To date
            <input
              type="date"
              name="to_date"
              defaultValue={filters.to_date}
            />
          </label>
        </div>

        <p className="muted">
          Date filters and displayed history use South African
          time.
        </p>

        {filterError && (
          <p className="crm-error" role="alert">
            {filterError}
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
              setFilterError('');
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
            Refresh history
          </button>
        </div>
      </form>

      <CrmQueryNotice query={query} />

      {query.data && (
        <>
          {query.data.interactions.length === 0 ? (
            <p className="crm-notice">
              No interactions match these filters.
            </p>
          ) : (
            <div className="crm-timeline">
              {query.data.interactions.map((interaction) => (
                <article
                  className="crm-card"
                  key={interaction.interaction_id}
                >
                  <div className="crm-heading">
                    <div>
                      <span className="crm-badge">
                        {interaction.interaction_type}
                      </span>

                      {interaction.voided_at && (
                        <span className="crm-badge crm-badge-muted">
                          Voided
                        </span>
                      )}

                      <h3>
                        {crmDate(interaction.interaction_date)}
                      </h3>

                      <p className="muted">
                        Recorded by{' '}
                        {interaction.recorded_by_name ??
                          `User #${interaction.user_id}`}
                      </p>
                    </div>

                    {canManage &&
                      !editor &&
                      !interaction.voided_at && (
                        <div className="crm-actions">
                          {customer.is_active && (
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => {
                                setEditor({
                                  kind: 'edit',
                                  interaction,
                                });
                              }}
                            >
                              Edit
                            </button>
                          )}

                          <button
                            type="button"
                            className="crm-danger"
                            onClick={() => {
                              setEditor({
                                kind: 'void',
                                interaction,
                              });
                            }}
                          >
                            Void
                          </button>
                        </div>
                      )}
                  </div>

                  <p className="crm-notes">
                    {interaction.notes}
                  </p>

                  {interaction.voided_at && (
                    <div className="crm-notice">
                      <strong>Void reason:</strong>{' '}
                      {interaction.void_reason}

                      <p className="muted">
                        Voided {crmDate(interaction.voided_at)}
                        {' '}by user #{interaction.voided_by}.
                      </p>
                    </div>
                  )}
                </article>
              ))}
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