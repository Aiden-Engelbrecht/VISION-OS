import {
  useEffect,
  useRef,
  useState,
  type SubmitEventHandler,
} from 'react';

import {
  ActionApiError,
  actionErrorMessage,
  createCorrectiveAction,
  getAllActionAssignees,
  type Assignee,
} from '../../lib/correctiveActionsApi';

import './CorrectiveActionForm.css';

export default function CorrectiveActionForm({
  checkId,
  onSaved,
  onCancel,
}: {
  checkId: number;
  onSaved: (actionId: number) => void;
  onCancel: () => void;
}) {
  const [members, setMembers] = useState<Assignee[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    getAllActionAssignees(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setMembers(
            data.filter((member) => member.is_active),
          );
          setMembersLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(actionErrorMessage(cause));
          setMembersLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const submit: SubmitEventHandler<HTMLFormElement> = async (
    event,
  ) => {
    event.preventDefault();

    if (submitting.current || blocked) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const actionTitle = String(
      form.get('action_title') ?? '',
    ).trim();
    const description = String(
      form.get('description') ?? '',
    ).trim();
    const dueDate = String(form.get('due_date') ?? '');

    if (!actionTitle || actionTitle.length > 200) {
      setError('Enter a title containing 1 to 200 characters.');
      return;
    }

    if (selectedUserId === null) {
      setError('Select an active assignee.');
      return;
    }

    if (!dueDate) {
      setError('Choose a due date.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      const action = await createCorrectiveAction({
        check_id: checkId,
        assigned_user_id: selectedUserId,
        action_title: actionTitle,
        description: description || null,
        due_date: dueDate,
      });

      onSaved(action.action_id);
    } catch (cause) {
      setError(actionErrorMessage(cause));

      setBlocked(
        !(cause instanceof ActionApiError) || cause.status !== 400,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="ca-form" onSubmit={submit}>
      <header className="ca-form__header">
        <h3 className="ca-form__title">New corrective action</h3>

        <p className="ca-form__subtitle">
          Linked to assessment #{checkId}. The action starts as Open.
        </p>
      </header>

      <fieldset
        className="ca-form__fields"
        disabled={busy || blocked}
      >
        <label className="ca-field">
          <span className="ca-field__label">Action title *</span>

          <input
            name="action_title"
            required
            maxLength={200}
            placeholder="Follow up with auditor"
          />
        </label>

        <label className="ca-field">
          <span className="ca-field__label">Description</span>

          <textarea
            name="description"
            rows={3}
            maxLength={10000}
            placeholder="Optional details"
          />
        </label>

        <label className="ca-field">
          <span className="ca-field__label">Due date *</span>

          <input
            name="due_date"
            type="date"
            required
            min="1900-01-01"
            max="9999-12-31"
          />
        </label>

        <label className="ca-field">
          <span className="ca-field__label">
            Assign to an active business member *
          </span>

          <select
            value={selectedUserId ?? ''}
            required
            disabled={busy || membersLoading}
            onChange={(event) => {
              const value = Number(event.target.value);

              setSelectedUserId(
                Number.isInteger(value) && value > 0
                  ? value
                  : null,
              );
            }}
          >
            <option value="">
              {membersLoading
                ? 'Loading members…'
                : 'Select an assignee'}
            </option>

            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.first_name} {member.last_name} — {member.email}
              </option>
            ))}
          </select>

          {!membersLoading && members.length === 0 && (
            <span className="ca-field__hint">
              No active business members are available.
            </span>
          )}
        </label>
      </fieldset>

      {error && (
        <p className="ca-form__error" role="alert">
          {error}
        </p>
      )}

      <footer className="ca-form__footer">
        <button
          type="button"
          className="ca-btn ca-btn--secondary"
          disabled={busy}
          onClick={onCancel}
        >
          {blocked ? 'Close form' : 'Cancel'}
        </button>

        <button
          type="submit"
          className="ca-btn ca-btn--primary"
          disabled={
            busy ||
            blocked ||
            membersLoading ||
            selectedUserId === null
          }
        >
          {busy ? 'Saving…' : 'Create corrective action'}
        </button>
      </footer>
    </form>
  );
}