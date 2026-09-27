import { useState, type FormEvent } from 'react';

import {
  ActionMutationSchema,
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  ActionStatus,
  CorrectiveAction,
} from '../../lib/complianceCompletionApi';

import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Select } from '../../components/ui/Select';

const LABELS: Record<ActionStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Completed',
};

function availableTransitions(
  status: ActionStatus,
): ActionStatus[] {
  if (status === 'completed') return ['open'];
  if (status === 'open') return ['in_progress', 'completed'];
  return ['open', 'completed'];
}

export function ActionStatusForm({
  action,
  onSaved,
  onCancel,
}: {
  action: CorrectiveAction;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const choices = availableTransitions(action.status);
  const [next, setNext] = useState<ActionStatus>(choices[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || blocked) return;

    setBusy(true);
    setError('');

    try {
      await send(
        `/api/corrective-actions/${action.action_id}/status`,
        ActionMutationSchema,
        {
          method: 'PATCH',
          body: {
            status: next,
            expected_status: action.status,
          },
        },
      );

      onSaved();
    } catch (err) {
      setError(messageOf(err));
      setBlocked(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="actions__form-stack" onSubmit={submit}>
      <Field label="New status" htmlFor="action-status">
        <Select
          id="action-status"
          value={next}
          onChange={(event) =>
            setNext(event.target.value as ActionStatus)
          }
          disabled={busy || blocked}
        >
          {choices.map((value) => (
            <option key={value} value={value}>
              {LABELS[value]}
            </option>
          ))}
        </Select>
      </Field>

      {error && (
        <p className="actions__error" role="alert">
          {error}
        </p>
      )}

      <div className="actions__form-actions">
        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={blocked}
        >
          Save status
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
    </form>
  );
}