import {
  useEffect,
  useRef,
  useState,
  type SubmitEventHandler,
} from 'react';
import {
  actionErrorMessage,
  changeActionStatus,
  listCorrectiveActions,
  type ActionList,
  type ActionStatus,
  type ListedAction,
} from '../../lib/correctiveActionsApi';
import './compliance.css';

const labels: Record<ActionStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Completed',
};

function formatDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function isOverdue(action: ListedAction) {
  if (action.status === 'completed') return false;

  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');

  return action.due_date < today;
}

function ActionCard({
  action,
  canManage,
  canUpdateAssigned,
  currentUserId,
  onSaved,
}: {
  action: ListedAction;
  canManage: boolean;
  canUpdateAssigned: boolean;
  currentUserId: number;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  const canUpdate =
    action.framework_active &&
    (
      canManage ||
      (
        canUpdateAssigned &&
        action.assigned_user_id === currentUserId &&
        action.status !== 'completed'
      )
    );

  const choices: ActionStatus[] =
    action.status === 'completed'
      ? ['open']
      : action.status === 'open'
        ? ['in_progress', 'completed']
        : ['open', 'completed'];

  const submit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    if (submitting.current || blocked) return;

    const form = new FormData(event.currentTarget);
    const nextStatus = String(form.get('status') ?? '');

    if (!choices.includes(nextStatus as ActionStatus)) {
      setError('Choose an available status.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      await changeActionStatus(
        action.action_id,
        nextStatus as ActionStatus,
        action.status,
      );

      onSaved();
    } catch (error) {
      setError(
        `${actionErrorMessage(error)} Refresh the action list before another update.`,
      );
      setBlocked(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <article className="co-panel ca-action">
      <div className="co-card-top">
        <span className="co-eyebrow">
          Action #{action.action_id}
        </span>

        <div className="co-actions">
          <span className="co-badge">{labels[action.status]}</span>
          {isOverdue(action) && (
            <span className="co-badge co-priority-critical">
              Overdue
            </span>
          )}
        </div>
      </div>

      <h2>{action.action_title}</h2>

      <p className="co-authority">
        {action.framework_name} · {action.requirement_title}
      </p>

      <p className="co-full-description">
        {action.description || 'No description provided.'}
      </p>

      <dl className="ca-details">
        <div>
          <dt>Due date</dt>
          <dd>{formatDate(action.due_date)}</dd>
        </div>

        <div>
          <dt>Assigned to</dt>
          <dd>
            {action.assigned_user_id === currentUserId
              ? 'You'
              : `User #${action.assigned_user_id}`}
          </dd>
        </div>

        <div>
          <dt>Source assessment</dt>
          <dd>#{action.check_id}</dd>
        </div>

        {action.completed_at && (
          <div>
            <dt>Completed at</dt>
            <dd>
              {new Date(action.completed_at).toLocaleString()}
            </dd>
          </div>
        )}
      </dl>

      {!action.framework_active && (
        <p className="co-notice">
          This framework is inactive. Action updates are unavailable.
        </p>
      )}

      {canUpdate && (
        <form className="ca-status-form" onSubmit={submit}>
          <fieldset className="co-fields" disabled={busy || blocked}>
            <label>
              {action.status === 'completed'
                ? 'Reopen action'
                : 'Change status'}
              <select name="status" defaultValue="" required>
                <option value="" disabled>
                  Select a status
                </option>
                {choices.map((value) => (
                  <option key={value} value={value}>
                    {labels[value]}
                  </option>
                ))}
              </select>
            </label>

            <button type="submit" className="co-primary">
              {busy ? 'Saving…' : 'Save status'}
            </button>
          </fieldset>
        </form>
      )}

      {error && (
        <p className="co-error" role="alert">{error}</p>
      )}
    </article>
  );
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: ActionList };

function ActionResults({
  offset,
  currentUserId,
  canManage,
  canUpdateAssigned,
  onRefresh,
  onPage,
  onSaved,
}: {
  offset: number;
  currentUserId: number;
  canManage: boolean;
  canUpdateAssigned: boolean;
  onRefresh: () => void;
  onPage: (offset: number) => void;
  onSaved: () => void;
}) {
  const [state, setState] = useState<LoadState>({
    kind: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    listCorrectiveActions(offset, controller.signal)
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
    return (
      <div className="co-panel" role="status">
        Loading corrective actions…
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <section className="co-panel">
        <p className="co-error" role="alert">{state.message}</p>
        <button type="button" onClick={onRefresh}>
          Try again
        </button>
      </section>
    );
  }

  const { actions, pagination } = state.data;
  const total = pagination.total;

  return (
    <>
      {actions.length === 0 ? (
        <section className="co-panel">
          <h2>
            {offset > 0
              ? 'No actions on this page'
              : canManage
                ? 'No corrective actions yet'
                : 'No actions assigned to you'}
          </h2>
          <p>
            {offset > 0
              ? 'Return to the previous page or refresh the list.'
              : canManage
                ? 'Create an action from a partial or non-compliant assessment in Compliance.'
                : 'Assigned corrective actions will appear here.'}
          </p>
        </section>
      ) : (
        <div className="ca-action-list">
          {actions.map((action) => (
            <ActionCard
              key={action.action_id}
              action={action}
              canManage={canManage}
              canUpdateAssigned={canUpdateAssigned}
              currentUserId={currentUserId}
              onSaved={onSaved}
            />
          ))}
        </div>
      )}

      <div className="co-pagination">
        <span>
          {total === 0 || offset >= total ? 0 : offset + 1}
          –{Math.min(offset + 10, total)} of {total}
        </span>

        <div className="co-actions">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => onPage(Math.max(0, offset - 10))}
          >
            Previous
          </button>

          <button
            type="button"
            disabled={offset + 10 >= total}
            onClick={() => onPage(offset + 10)}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}

export default function CorrectiveActionsPage({
  businessId,
  currentUserId,
  permissions,
}: {
  businessId: number;
  currentUserId: number;
  permissions: string[];
}) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  const canRead = permissions.includes('corrective_actions.read');
  const canManage = permissions.includes('corrective_actions.manage');
  const canUpdateAssigned = permissions.includes(
    'corrective_actions.update_assigned',
  );

  function refresh() {
    setNotice('');
    setOffset(0);
    setRevision((value) => value + 1);
  }

  if (!canRead) {
    return (
      <section className="co-page">
        <p className="co-error" role="alert">
          You do not have permission to view corrective actions.
        </p>
      </section>
    );
  }

  return (
    <section className="co-page" aria-label="Corrective actions">
      <header className="co-header">
        <div>
          <span className="co-eyebrow">THE NERVE / ACTIONS</span>
          <h1>{canManage ? 'Corrective actions' : 'My corrective actions'}</h1>
          <p>
            Track the work needed to address assessment findings.
          </p>
        </div>

        <button type="button" onClick={refresh}>
          Refresh actions
        </button>
      </header>

      <p className="co-notice">
        Completing an action records that work is done. A new compliance
        assessment is needed to confirm the requirement is met.
      </p>

      {notice && (
        <p className="co-success" role="status">{notice}</p>
      )}

      <ActionResults
        key={`${businessId}:${currentUserId}:${offset}:${revision}`}
        offset={offset}
        currentUserId={currentUserId}
        canManage={canManage}
        canUpdateAssigned={canUpdateAssigned}
        onRefresh={refresh}
        onPage={(nextOffset) => {
          setNotice('');
          setOffset(nextOffset);
        }}
        onSaved={() => {
          setNotice('Action status updated successfully.');
          setRevision((value) => value + 1);
        }}
      />
    </section>
  );
}