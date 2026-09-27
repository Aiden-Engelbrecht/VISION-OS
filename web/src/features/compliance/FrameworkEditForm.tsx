import { useState, type FormEvent } from 'react';

import {
  BASE,
  FrameworkMutationSchema,
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type { Framework } from '../../lib/complianceCompletionApi';

import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';

export function FrameworkEditForm({
  framework,
  onSaved,
  onCancel,
}: {
  framework: Framework;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(framework.framework_name);
  const [authority, setAuthority] = useState(
    framework.authority ?? '',
  );
  const [description, setDescription] = useState(
    framework.description ?? '',
  );
  const [active, setActive] = useState(framework.is_active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    if (!name.trim()) {
      setError('Framework name is required.');
      return;
    }

    if (!active && framework.is_active && !confirmArchive) {
      setConfirmArchive(true);
      return;
    }

    setBusy(true);
    setError('');

    try {
      await send(
        `${BASE}/frameworks/${framework.framework_id}`,
        FrameworkMutationSchema,
        {
          method: 'PATCH',
          body: {
            expected_revision: framework.revision,
            framework_name: name.trim(),
            authority: authority.trim() || null,
            description: description.trim() || null,
            is_active: active,
          },
        },
      );

      onSaved();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Edit framework"
      subtitle="Changes affect all requirements in this framework."
    >
      <form onSubmit={submit}>
        <fieldset
          disabled={busy}
          style={{ border: 0, padding: 0, margin: 0 }}
        >
          <div className="compliance__form-grid">
            <Field
              label="Framework name"
              htmlFor="edit-framework-name"
            >
              <Input
                id="edit-framework-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                autoFocus
                required
              />
            </Field>

            <Field
              label="Authority"
              htmlFor="edit-framework-authority"
              hint="Optional. Who issues or oversees this framework."
            >
              <Input
                id="edit-framework-authority"
                value={authority}
                onChange={(event) =>
                  setAuthority(event.target.value)
                }
                maxLength={200}
              />
            </Field>
          </div>

          <div className="compliance__form-block">
            <Field
              label="Description"
              htmlFor="edit-framework-description"
              hint="Optional. Up to 10,000 characters."
            >
              <Textarea
                id="edit-framework-description"
                value={description}
                onChange={(event) =>
                  setDescription(event.target.value)
                }
                rows={4}
                maxLength={10000}
              />
            </Field>
          </div>

          <div className="compliance__form-block">
            <label className="compliance__checkbox">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => {
                  setActive(event.target.checked);
                  setConfirmArchive(false);
                }}
              />
              <span>
                Framework is active
                <span className="compliance__checkbox-hint">
                  {active
                    ? 'Requirements can be created and assessed.'
                    : 'Requirements become read-only. Existing assessments remain.'}
                </span>
              </span>
            </label>
          </div>

          {confirmArchive && (
            <div className="compliance__confirm">
              <p>
                Archive this framework? Its requirements will remain
                readable but cannot be assessed or edited. You can
                reactivate it later.
              </p>

              <div className="compliance__form-actions">
                <Button
                  type="submit"
                  variant="danger"
                  loading={busy}
                >
                  Archive framework
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setActive(true);
                    setConfirmArchive(false);
                  }}
                  disabled={busy}
                >
                  Keep active
                </Button>
              </div>
            </div>
          )}

          {error && (
            <p className="compliance__error" role="alert">
              {error}
            </p>
          )}

          {!confirmArchive && (
            <div className="compliance__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={busy}
              >
                Save changes
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={onCancel}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          )}
        </fieldset>
      </form>
    </Panel>
  );
}