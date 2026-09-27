import { useState } from 'react';

import type {
  ActionStatus,
  CorrectiveAction,
} from '../../lib/complianceCompletionApi';

import { Drawer } from '../../components/ui/Drawer';
import { Button } from '../../components/ui/Button';
import { StatusDot } from '../../components/ui/StatusDot';

import { ActionStatusForm } from './ActionStatusForm';
import { ActionEditForm } from './ActionEditForm';

const STATUS_TONE: Record<
  ActionStatus,
  'neutral' | 'info' | 'success'
> = {
  open: 'neutral',
  in_progress: 'info',
  completed: 'success',
};

const STATUS_LABEL: Record<ActionStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Completed',
};

type Mode = 'view' | 'edit' | 'status';

export function ActionDrawer({
  action,
  canManage,
  canUpdateAssigned,
  canReadUsers,
  currentUserId,
  onClose,
  onChanged,
}: {
  action: CorrectiveAction;
  canManage: boolean;
  canUpdateAssigned: boolean;
  canReadUsers: boolean;
  currentUserId: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<Mode>('view');

  const isCompleted = action.status === 'completed';
  const isAssignedToMe =
    action.assigned_user_id === currentUserId;

  const canEdit =
    canManage && action.framework_active && !isCompleted;

  const canChangeStatus =
    action.framework_active &&
    (canManage ||
      (canUpdateAssigned && isAssignedToMe && !isCompleted));

  const overdue =
    !isCompleted && action.due_date < todayIso();

  function handleSaved() {
    setMode('view');
    onChanged();
  }

  return (
    <Drawer
      open
      title={action.action_title}
      subtitle={`${action.framework_name} · ${action.requirement_title}`}
      onClose={onClose}
    >
      <div className="actions__drawer-body">
        {mode === 'view' && (
          <>
            <section className="actions__drawer-meta">
              <div className="actions__meta-row">
                <span className="kicker">Status</span>
                <div className="actions__meta-value">
                  <StatusDot tone={STATUS_TONE[action.status]}>
                    {STATUS_LABEL[action.status]}
                  </StatusDot>
                </div>
              </div>

              <div className="actions__meta-row">
                <span className="kicker">Assigned to</span>
                <div className="actions__meta-value">
                  {action.assignee_name}
                  {isAssignedToMe && ' (you)'}
                </div>
              </div>

              <div className="actions__meta-row">
                <span className="kicker">Due date</span>
                <div className="actions__meta-value">
                  {formatDate(action.due_date)}
                  {overdue && (
                    <>
                      {' · '}
                      <StatusDot tone="danger">Overdue</StatusDot>
                    </>
                  )}
                </div>
              </div>

              <div className="actions__meta-row">
                <span className="kicker">Source assessment</span>
                <div className="actions__meta-value">
                  #{action.check_id}
                </div>
              </div>

              {action.completed_at && (
                <div className="actions__meta-row">
                  <span className="kicker">Completed</span>
                  <div className="actions__meta-value">
                    {new Date(action.completed_at).toLocaleString()}
                  </div>
                </div>
              )}
            </section>

            {action.description && (
              <section className="actions__drawer-description">
                <span className="kicker">Description</span>
                <p>{action.description}</p>
              </section>
            )}

            {!action.framework_active && (
              <p className="actions__error" role="status">
                This framework is inactive. Action changes are
                blocked until the framework is reactivated.
              </p>
            )}

            {(canEdit || canChangeStatus) && (
              <div className="actions__drawer-actions">
                {canEdit && (
                  <Button
                    variant="secondary"
                    onClick={() => setMode('edit')}
                  >
                    Edit details
                  </Button>
                )}

                {canChangeStatus && (
                  <Button
                    variant="primary"
                    onClick={() => setMode('status')}
                  >
                    {isCompleted ? 'Reopen' : 'Change status'}
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        {mode === 'edit' && canEdit && (
          <ActionEditForm
            action={action}
            canReadUsers={canReadUsers}
            onSaved={handleSaved}
            onCancel={() => setMode('view')}
          />
        )}

        {mode === 'status' && canChangeStatus && (
          <ActionStatusForm
            action={action}
            onSaved={handleSaved}
            onCancel={() => setMode('view')}
          />
        )}
      </div>
    </Drawer>
  );
}

function todayIso() {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function formatDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}