import { useRef, useState, type FormEvent } from 'react';

import {
  complianceErrorMessage,
  createFramework,
  createRequirement,
} from '../../lib/complianceApi';

import type { Requirement } from '../../lib/complianceApi';

import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { Select } from '../../components/ui/Select';

type Props =
  | {
      kind: 'framework';
      onSaved: (frameworkId: number) => void;
      onCancel: () => void;
    }
  | {
      kind: 'requirement';
      frameworkId: number;
      onSaved: () => void;
      onCancel: () => void;
    };

export default function ComplianceForm(props: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  const isFramework = props.kind === 'framework';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current) return;

    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const description =
      String(form.get('description') ?? '').trim() || null;

    if (!title) {
      setError('Enter a name or title containing more than spaces.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      if (props.kind === 'framework') {
        const result = await createFramework({
          framework_name: title,
          authority:
            String(form.get('authority') ?? '').trim() || null,
          description,
        });

        props.onSaved(result.framework.framework_id);
      } else {
        await createRequirement(props.frameworkId, {
          requirement_title: title,
          description,
          frequency:
            String(form.get('frequency') ?? '').trim() || null,
          next_due_date:
            String(form.get('next_due_date') ?? '') || null,
          priority: String(
            form.get('priority') ?? 'medium',
          ) as Requirement['priority'],
        });

        props.onSaved();
      }
    } catch (err) {
      setError(complianceErrorMessage(err));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Panel
      title={isFramework ? 'Create framework' : 'Add requirement'}
      subtitle={
        isFramework
          ? 'A framework organises a set of obligations and review cycles.'
          : 'Each requirement tracks its own assessments and evidence.'
      }
    >
      <form onSubmit={handleSubmit}>
        <fieldset
          disabled={busy}
          style={{ border: 0, padding: 0, margin: 0 }}
        >
          <div className="compliance__form-grid">
            <Field
              label={
                isFramework
                  ? 'Framework name'
                  : 'Requirement title'
              }
              htmlFor="compliance-title"
            >
              <Input
                id="compliance-title"
                name="title"
                required
                maxLength={200}
                autoFocus
              />
            </Field>

            {isFramework && (
              <Field
                label="Authority"
                htmlFor="compliance-authority"
                hint="Optional. For example: internal policy, Information Regulator."
              >
                <Input
                  id="compliance-authority"
                  name="authority"
                  maxLength={200}
                />
              </Field>
            )}
          </div>

          <div className="compliance__form-block">
            <Field
              label="Description"
              htmlFor="compliance-description"
              hint={
                isFramework
                  ? 'Optional. Describe what this framework covers.'
                  : 'Optional. Explain what the requirement expects.'
              }
            >
              <Textarea
                id="compliance-description"
                name="description"
                rows={4}
                maxLength={10000}
              />
            </Field>
          </div>

          {!isFramework && (
            <div className="compliance__form-grid">
              <Field
                label="Review frequency"
                htmlFor="compliance-frequency"
                hint="Descriptive. Automatic reminders are configured separately."
              >
                <Input
                  id="compliance-frequency"
                  name="frequency"
                  maxLength={50}
                  placeholder="Annual review"
                />
              </Field>

              <Field
                label="Next due date"
                htmlFor="compliance-due"
              >
                <Input
                  id="compliance-due"
                  name="next_due_date"
                  type="date"
                  min="1900-01-01"
                  max="9999-12-31"
                />
              </Field>
            </div>
          )}

          {!isFramework && (
            <div className="compliance__form-block">
              <Field
                label="Priority"
                htmlFor="compliance-priority"
              >
                <Select
                  id="compliance-priority"
                  name="priority"
                  defaultValue="medium"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </Select>
              </Field>
            </div>
          )}

          {error && (
            <p className="compliance__error" role="alert">
              {error}
            </p>
          )}

          <div className="compliance__form-actions">
            <Button
              type="submit"
              variant="primary"
              loading={busy}
            >
              {busy
                ? 'Saving…'
                : isFramework
                  ? 'Create framework'
                  : 'Save requirement'}
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={props.onCancel}
              disabled={busy}
            >
              Cancel
            </Button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}