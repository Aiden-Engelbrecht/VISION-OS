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
  getActionAssignees,
  type Assignee,
  type AssigneePage,
} from '../../lib/correctiveActionsApi';

type MemberState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: AssigneePage };

function AssigneeOptions({
  offset,
  selectedId,
  onSelect,
}: {
  offset: number;
  selectedId: number | null;
  onSelect: (member: Assignee) => void;
}) {
  const [state, setState] = useState<MemberState>({
    kind: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    getActionAssignees(offset, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: actionErrorMessage(error),
          });
        }
      });

    return () => controller.abort();
  }, [offset]);

  if (state.kind === 'loading') {
    return <p role="status">Loading business members…</p>;
  }

  if (state.kind === 'error') {
    return <p className="co-error" role="alert">{state.message}</p>;
  }

  const activeMembers = state.data.members.filter(
    (member) => member.is_active,
  );

  return (
    <>
      <p className="co-assessment-help">
        Member page {Math.floor(offset / 25) + 1}.
        {' '}
        {state.data.pagination.total} total business members;
        only active members are selectable.
      </p>

      {activeMembers.length === 0 ? (
        <p>No active members on this page.</p>
      ) : (
        <div className="ca-assignees">
          {activeMembers.map((member) => (
            <button
              key={member.user_id}
              type="button"
              aria-pressed={selectedId === member.user_id}
              className={
                selectedId === member.user_id
                  ? 'ca-assignee selected'
                  : 'ca-assignee'
              }
              onClick={() => onSelect(member)}
            >
              <strong>
                {member.first_name} {member.last_name}
              </strong>
              <span>{member.email}</span>
            </button>
          ))}
        </div>
      )}

      <p className="co-assessment-help">
        {offset + 25 < state.data.pagination.total
          ? 'More members are available on the next page.'
          : 'This is the last member page.'}
      </p>
    </>
  );
}

export default function CorrectiveActionForm({
  checkId,
  onSaved,
  onCancel,
}: {
  checkId: number;
  onSaved: (actionId: number) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<Assignee | null>(null);
  const [memberOffset, setMemberOffset] = useState(0);
  const [memberRevision, setMemberRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  const submit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    if (submitting.current || blocked) return;

    const form = new FormData(event.currentTarget);
    const actionTitle = String(form.get('action_title') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    const dueDate = String(form.get('due_date') ?? '');

    if (!actionTitle || actionTitle.length > 200) {
      setError('Enter a title containing 1 to 200 characters.');
      return;
    }

    if (!selected) {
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
        assigned_user_id: selected.user_id,
        action_title: actionTitle,
        description: description || null,
        due_date: dueDate,
      });

      onSaved(action.action_id);
    } catch (error) {
      setError(actionErrorMessage(error));

      // A validation error can be corrected in place.
      // Other errors require checking current data before retrying.
      setBlocked(
        !(error instanceof ActionApiError) || error.status !== 400,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="co-assessment-form" onSubmit={submit}>
      <h3>Create corrective action</h3>
      <p className="co-assessment-help">
        Linked to assessment #{checkId}. The action starts as Open.
      </p>

      <fieldset className="co-fields" disabled={busy || blocked}>
        <label>
          Action title *
          <input name="action_title" required maxLength={200} />
        </label>

        <label>
          Description
          <textarea name="description" rows={4} maxLength={10000} />
        </label>

        <label>
          Due date *
          <input
            name="due_date"
            type="date"
            required
            min="1900-01-01"
            max="9999-12-31"
          />
        </label>

        <div>
          <h3>Assign to an active business member *</h3>

          <p aria-live="polite">
            {selected
              ? `Selected: ${selected.first_name} ${selected.last_name} — ${selected.email}`
              : 'No assignee selected.'}
          </p>

          <AssigneeOptions
            key={`${memberOffset}:${memberRevision}`}
            offset={memberOffset}
            selectedId={selected?.user_id ?? null}
            onSelect={setSelected}
          />

          <div className="co-actions ca-member-controls">
            <button
              type="button"
              disabled={memberOffset === 0}
              onClick={() =>
                setMemberOffset((value) => Math.max(0, value - 25))
              }
            >
              Previous members
            </button>

            <button
              type="button"
              disabled={memberOffset >= 1000000}
              onClick={() =>
                setMemberOffset((value) => value + 25)
              }
            >
              Next members
            </button>

            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setMemberRevision((value) => value + 1);
              }}
            >
              Refresh members
            </button>
          </div>
        </div>

        <button className="co-primary" type="submit">
          {busy ? 'Saving action…' : 'Create corrective action'}
        </button>
      </fieldset>

      {error && (
        <p className="co-error" role="alert">{error}</p>
      )}

      <button
        className="co-assessment-cancel"
        type="button"
        disabled={busy}
        onClick={onCancel}
      >
        {blocked ? 'Close form' : 'Cancel'}
      </button>
    </form>
  );
}