import { useRef, useState, type FormEvent } from 'react';
import {
  complianceErrorMessage,
  createFramework,
  createRequirement,
  type Requirement,
} from '../../lib/complianceApi';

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
          authority: String(form.get('authority') ?? '').trim() || null,
          description,
        });

        props.onSaved(result.framework.framework_id);
      } else {
        await createRequirement(props.frameworkId, {
          requirement_title: title,
          description,
          frequency: String(form.get('frequency') ?? '').trim() || null,
          next_due_date: String(form.get('next_due_date') ?? '') || null,
          priority: String(
            form.get('priority') ?? 'medium',
          ) as Requirement['priority'],
        });

        props.onSaved();
      }
    } catch (error) {
      setError(complianceErrorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="co-panel">
      <h2>{isFramework ? 'Create framework' : 'Add requirement'}</h2>

      <form onSubmit={handleSubmit}>
        <fieldset className="co-fields" disabled={busy}>
          <label>
            {isFramework ? 'Framework name *' : 'Requirement title *'}
            <input name="title" required maxLength={200} />
          </label>

          {isFramework && (
            <label>
              Authority
              <input
                name="authority"
                maxLength={200}
                placeholder="For example, internal business policy"
              />
            </label>
          )}

          <label>
            Description
            <textarea name="description" rows={4} maxLength={10000} />
          </label>

          {!isFramework && (
            <>
              <label>
                Review frequency
                <input
                  name="frequency"
                  maxLength={50}
                  placeholder="For example, annual review"
                />
                <small>
                  Records the review frequency. Automatic reminders are
                  not available yet.
                </small>
              </label>

              <div className="co-form-grid">
                <label>
                  Next due date
                  <input
                    name="next_due_date"
                    type="date"
                    min="1900-01-01"
                    max="9999-12-31"
                  />
                </label>

                <label>
                  Priority *
                  <select name="priority" defaultValue="medium">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
              </div>
            </>
          )}

          <div className="co-actions">
            <button className="co-primary" type="submit">
              {busy
                ? 'Saving…'
                : isFramework
                  ? 'Create framework'
                  : 'Save requirement'}
            </button>

            <button type="button" onClick={props.onCancel}>
              Cancel
            </button>
          </div>
        </fieldset>

        {error && (
          <p className="co-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}