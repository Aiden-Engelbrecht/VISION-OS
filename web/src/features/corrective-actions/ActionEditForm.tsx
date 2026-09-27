import { useState, type FormEvent } from 'react';

import {
  BASE,
  ActionMutationSchema,
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  CorrectiveAction,
} from '../../lib/complianceCompletionApi';

import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';

import { AssigneePicker } from './AssigneePicker';

export function ActionEditForm({
  action,
  canReadUsers,
  onSaved,
  onCancel,
}: {
  action: CorrectiveAction;
  canReadUsers: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(action.action_title);
  const [description, setDescription] = useState(
    action.description ?? '',
  );
  const [dueDate, setDueDate] = useState(action.due_date);
  const [assigneeId, setAssigneeId] = useState(
    action.assigned_user_id,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      await send(
        `${BASE}/actions/${action.action_id}`,
        ActionMutationSchema,
        {
          method: 'PATCH',
          body: {
            expected_revision: action.revision,
            action_title: title.trim(),
            description: description.trim() || null,
            due_date: dueDate,
            assigned_user_id: assigneeId,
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
    <form className="actions__form-stack" onSubmit={submit}>
      <Field label="Action title" htmlFor="action-title">
        <Input
          id="action-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          required
        />
      </Field>

      <Field
        label="Description"
        htmlFor="action-description"
        hint="Optional. Up to 10,000 characters."
      >
        <Textarea
          id="action-description"
          value={description}
          onChange={(event) =>
            setDescription(event.target.value)
          }
          rows={4}
          maxLength={10000}
        />
      </Field>

      <Field label="Due date" htmlFor="action-due">
        <Input
          id="action-due"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          min="1900-01-01"
          max="9999-12-31"
          required
        />
      </Field>

      {canReadUsers ? (
        <AssigneePicker
          selectedId={assigneeId}
          onPick={(member) => setAssigneeId(member.user_id)}
        />
      ) : (
        <p className="text-small text-tertiary">
          Assigned user #{assigneeId}. You do not have permission
          to change assignees.
        </p>
      )}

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
    </form>
  );
}