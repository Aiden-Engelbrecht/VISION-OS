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
  | {
      kind: 'edit';
      interaction: Interaction;
    }
  | {
      kind: 'void';
      interaction: Interaction;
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
  const [validation, setValidation] =
    useState('');

  const interaction =
    editor.kind === 'create'
      ? undefined
      : editor.interaction;

  const initialDate = localDateInput(
    interaction?.interaction_date ?? null,
  );

  const isVoid = editor.kind === 'void';

  return (
    <section className="crm-editor">
      <header className="crm-editor__header">
        <h4 className="crm-editor__title">
          {isVoid
            ? 'Void interaction'
            : interaction
              ? 'Edit interaction'
              : 'Record interaction'}
        </h4>

        <p className="crm-editor__subtitle">
          {isVoid
            ? 'The interaction will remain in the audit history.'
            : 'Record a conversation, meeting, email or note.'}
        </p>
      </header>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setValidation('');

          const form = new FormData(
            event.currentTarget,
          );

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
              void_reason: formText(
                form,
                'void_reason',
              ),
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
              (editor.kind === 'create' ||
                dateValue !== initialDate)
            ) {
              const date = new Date(dateValue);

              if (
                !Number.isFinite(date.getTime())
              ) {
                setValidation(
                  'Enter a valid interaction time.',
                );
                return;
              }

              if (date.getTime() > Date.now()) {
                setValidation(
                  'Interaction time cannot be in the future.',
                );
                return;
              }

              body.interaction_date =
                date.toISOString();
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
                {
                  method,
                  body,
                },
              ),
            onSaved,
          );
        }}
      >
        <fieldset
          disabled={
            mutation.busy || mutation.blocked
          }
        >
          {isVoid ? (
            <label>
              Reason{' '}
              <span
                className="crm-required"
                aria-hidden="true"
              >
                *
              </span>
              <span className="crm-sr-only">
                {' '}
                required
              </span>

              <textarea
                name="void_reason"
                required
                maxLength={500}
                rows={3}
                placeholder="Explain why this interaction should be voided"
              />
            </label>
          ) : (
            <>
              <div className="crm-form-grid">
                <label>
                  Type{' '}
                  <span
                    className="crm-required"
                    aria-hidden="true"
                  >
                    *
                  </span>
                  <span className="crm-sr-only">
                    {' '}
                    required
                  </span>

                  <select
                    name="interaction_type"
                    required
                    defaultValue={
                      interaction?.interaction_type ??
                      'call'
                    }
                  >
                    {interactionOptions.map(
                      (type) => (
                        <option
                          key={type}
                          value={type}
                        >
                          {formatInteractionType(
                            type,
                          )}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                <label>
                  When{' '}
                  <span className="crm-optional">
                    (optional)
                  </span>

                  <input
                    name="interaction_date"
                    type="datetime-local"
                    defaultValue={initialDate}
                    required={
                      editor.kind === 'edit'
                    }
                  />
                </label>
              </div>

              <p className="crm-form-help">
                Leave the date and time empty when
                recording a new interaction to use the
                current time.
              </p>

              <label>
                Notes{' '}
                <span
                  className="crm-required"
                  aria-hidden="true"
                >
                  *
                </span>
                <span className="crm-sr-only">
                  {' '}
                  required
                </span>

                <textarea
                  name="notes"
                  required
                  maxLength={10000}
                  rows={4}
                  placeholder="What was discussed?"
                  defaultValue={
                    interaction?.notes ?? ''
                  }
                />
              </label>
            </>
          )}

          {validation && (
            <p
              className="crm-error crm-error--inline"
              role="alert"
            >
              {validation}
            </p>
          )}

          <CrmMutationNotice
            error={mutation.error}
            blocked={mutation.blocked}
          />

          <div className="crm-editor__actions">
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

            <button
              type="submit"
              className={
                isVoid
                  ? 'crm-danger'
                  : 'primary'
              }
              disabled={
                mutation.busy ||
                mutation.blocked
              }
            >
              {mutation.busy
                ? 'Saving…'
                : isVoid
                  ? 'Confirm void'
                  : interaction
                    ? 'Save changes'
                    : 'Save interaction'}
            </button>
          </div>
        </fieldset>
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
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(20);

  const [editor, setEditor] =
    useState<Editor | null>(null);

  const query = useCrmQuery(
    businessId,
    crmPath(
      `/customers/${customer.customer_id}/interactions`,
      {
        state: 'valid',
        limit,
        offset,
      },
    ),
    interactionsResultSchema,
  );

  function savedEditor() {
    setEditor(null);
    setOffset(0);
    query.reload();
    onChanged();
  }

  function cancelEditor() {
    setEditor(null);
  }

  return (
    <section className="crm-card">
      <header className="crm-card__heading">
        <div>
          <h3 className="crm-card__title">
            Interactions
          </h3>

          <p className="crm-card__subtitle">
            Conversations, meetings, emails and notes.
          </p>
        </div>

        {canManage &&
          customer.is_active &&
          editor === null && (
            <button
              type="button"
              className="primary"
              onClick={() =>
                setEditor({
                  kind: 'create',
                })
              }
            >
              + Record
            </button>
          )}
      </header>

      {!customer.is_active && (
        <p className="crm-note">
          This customer is archived. Reactivate the
          customer to record or edit interactions.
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
          onSaved={savedEditor}
          onCancel={cancelEditor}
        />
      )}

      <CrmQueryNotice query={query} />

      {query.data && (
        <>
          {query.data.interactions.length ===
          0 ? (
            <div className="crm-interactions-empty">
              <p>No interactions yet.</p>

              {canManage &&
                customer.is_active &&
                editor === null && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setEditor({
                        kind: 'create',
                      })
                    }
                  >
                    Record the first interaction
                  </button>
                )}
            </div>
          ) : (
            <ol className="crm-timeline">
              {query.data.interactions.map(
                (interaction) => (
                  <li
                    key={
                      interaction.interaction_id
                    }
                    className="crm-timeline__item"
                  >
                    <div className="crm-timeline__head">
                      <span className="crm-badge">
                        {formatInteractionType(
                          interaction.interaction_type,
                        )}
                      </span>

                      <time
                        className="crm-timeline__time"
                        dateTime={
                          interaction.interaction_date
                        }
                      >
                        {crmDate(
                          interaction.interaction_date,
                        )}
                      </time>
                    </div>

                    <p className="crm-notes">
                      {interaction.notes}
                    </p>

                    <p className="crm-timeline__meta">
                      Recorded by{' '}
                      {interaction.recorded_by_name ??
                        `User #${interaction.user_id}`}
                    </p>

                    {canManage &&
                      editor === null && (
                        <div className="crm-timeline__actions">
                          {customer.is_active && (
                            <button
                              type="button"
                              className="crm-timeline__action"
                              onClick={() =>
                                setEditor({
                                  kind: 'edit',
                                  interaction,
                                })
                              }
                            >
                              Edit
                            </button>
                          )}

                          <button
                            type="button"
                            className="crm-timeline__action crm-timeline__action--danger"
                            onClick={() =>
                              setEditor({
                                kind: 'void',
                                interaction,
                              })
                            }
                          >
                            Void
                          </button>
                        </div>
                      )}
                  </li>
                ),
              )}
            </ol>
          )}

          <CrmPagination
            pagination={query.data.pagination}
            onOffset={setOffset}
            onLimit={(nextLimit) => {
              setLimit(nextLimit);
              setOffset(0);
            }}
          />
        </>
      )}

      <p className="crm-history-note">
        Voided interactions remain available in the
        CRM audit log.
      </p>
    </section>
  );
}

function formatInteractionType(
  value: Interaction['interaction_type'],
) {
  switch (value) {
    case 'call':
      return 'Call';

    case 'email':
      return 'Email';

    case 'meeting':
      return 'Meeting';

    case 'note':
      return 'Note';

    case 'other':
      return 'Other';

    default:
      return value;
  }
}