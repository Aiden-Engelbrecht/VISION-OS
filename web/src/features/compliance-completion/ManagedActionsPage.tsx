import { useState } from 'react';

import {
  BASE,
  ActionListSchema,
  ActionMutationSchema,
  query,
} from '../../lib/complianceCompletionApi';

import type {
  ActionStatus,
  CorrectiveAction,
} from '../../lib/complianceCompletionApi';

import CompletionForm from './CompletionForm';
import AssigneePicker from './AssigneePicker';

import {
  AccessUnavailable,
  FilterBar,
  Pager,
  Remote,
  Time,
} from './CompletionShared';

import './completion.css';

function DetailsForm({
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
  const [assigneeId, setAssigneeId] =
    useState(action.assigned_user_id);

  return (
    <CompletionForm
      title={`Edit action #${action.action_id}`}
      path={`${BASE}/actions/${action.action_id}`}
      method="PATCH"
      schema={ActionMutationSchema}
      initial={{
        action_title: action.action_title,
        description: action.description,
        due_date: action.due_date,
      }}
      fixed={{
        expected_revision: action.revision,
        assigned_user_id: assigneeId,
      }}
      fields={[
        {
          name: 'action_title',
          label: 'Action title',
          required: true,
          maxLength: 200,
        },
        {
          name: 'description',
          label: 'Description',
          type: 'textarea',
          maxLength: 10000,
        },
        {
          name: 'due_date',
          label: 'Due date',
          type: 'date',
          required: true,
        },
      ]}
      extra={
        canReadUsers ? (
          <AssigneePicker
            selectedId={assigneeId}
            onPick={(member) => setAssigneeId(member.user_id)}
          />
        ) : (
          <p>Assigned user: #{assigneeId}</p>
        )
      }
      onSaved={onSaved}
      onCancel={onCancel}
      onReload={onSaved}
    />
  );
}

export default function ManagedActionsPage({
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

  const [filters, setFilters] =
    useState<Record<string, string>>({});

  const [selected, setSelected] = useState<null | {
    kind: 'details' | 'status';
    action: CorrectiveAction;
  }>(null);

  const canRead = permissions.includes(
    'corrective_actions.read',
  );

  const canManage = permissions.includes(
    'corrective_actions.manage',
  );

  const canUpdateAssigned = permissions.includes(
    'corrective_actions.update_assigned',
  );

  const canReadUsers = permissions.includes('users.read');

  function refresh() {
    setSelected(null);
    setOffset(0);
    setRevision((value) => value + 1);
  }

  if (!canRead) return <AccessUnavailable />;

  const path = query(`${BASE}/actions`, {
    ...filters,
    limit: 10,
    offset,
  });

  const statusOptions: ActionStatus[] =
    !selected
      ? []
      : selected.action.status === 'completed'
        ? ['open']
        : selected.action.status === 'open'
          ? ['in_progress', 'completed']
          : ['open', 'completed'];

  return (
    <div className="cx">
      <div className="cx-heading">
        <div>
          <p className="eyebrow">THE NERVE</p>
          <h1>Corrective actions</h1>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={refresh}
        >
          Refresh
        </button>
      </div>

      <p className="muted">
        Create corrective actions from a requirement’s
        assessment history. Completing an action does not
        automatically change its assessment score.
      </p>

      {selected?.kind === 'details' && canManage && (
        <DetailsForm
          key={`${selected.action.action_id}:${selected.action.revision}`}
          action={selected.action}
          canReadUsers={canReadUsers}
          onSaved={refresh}
          onCancel={() => setSelected(null)}
        />
      )}

      {selected?.kind === 'status' && (
        <CompletionForm
          key={`${selected.action.action_id}:${selected.action.status}`}
          title={`Change status: ${selected.action.action_title}`}
          path={`/api/corrective-actions/${selected.action.action_id}/status`}
          method="PATCH"
          schema={ActionMutationSchema}
          fixed={{
            expected_status: selected.action.status,
          }}
          fields={[
            {
              name: 'status',
              label: 'New status',
              type: 'select',
              required: true,
              options: statusOptions.map((status) => ({
                value: status,
                label: status.replaceAll('_', ' '),
              })),
            },
          ]}
          onSaved={refresh}
          onCancel={() => setSelected(null)}
          onReload={refresh}
        />
      )}

      <FilterBar
        fields={[
          { name: 'q', label: 'Search action title' },
          {
            name: 'status',
            label: 'Status',
            options: [
              { value: 'open', label: 'Open' },
              { value: 'in_progress', label: 'In progress' },
              { value: 'completed', label: 'Completed' },
            ],
          },
          {
            name: 'due',
            label: 'Due date',
            options: [
              { value: 'overdue', label: 'Overdue' },
              { value: 'upcoming', label: 'Next 7 days' },
            ],
          },
          ...(canManage
            ? [{
                name: 'assigned_user_id',
                label: 'Assigned user ID',
                type: 'number' as const,
              }]
            : []),
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
          setSelected(null);
        }}
      />

      <Remote
        key={`${businessId}:${revision}`}
        path={path}
        schema={ActionListSchema}
      >
        {(data) => (
          <>
            {!data.actions.length && (
              <section className="cx-panel">
                No corrective actions match these filters.
              </section>
            )}

            {data.actions.map((action) => {
              const canChangeStatus =
                action.framework_active &&
                (
                  canManage ||
                  (
                    canUpdateAssigned &&
                    action.assigned_user_id === currentUserId &&
                    action.status !== 'completed'
                  )
                );

              return (
                <article
                  key={action.action_id}
                  className="cx-card"
                >
                  <div className="cx-heading">
                    <h2>{action.action_title}</h2>

                    <span className="badge">
                      {action.status.replaceAll('_', ' ')}
                    </span>
                  </div>

                  <p>{action.description}</p>

                  <p className="muted">
                    Action #{action.action_id}
                    {' '}· {action.framework_name}
                    {' '}· {action.requirement_title}
                  </p>

                  <p>
                    Assigned to {action.assignee_name}
                    {' '}#{action.assigned_user_id}
                  </p>

                  <p>Due: {action.due_date}</p>

                  {action.completed_at && (
                    <p>
                      Completed:{' '}
                      <Time value={action.completed_at} />
                    </p>
                  )}

                  {!action.framework_active && (
                    <p className="muted">
                      Framework inactive. Changes are blocked.
                    </p>
                  )}

                  <div className="cx-buttons">
                    {canManage &&
                      action.framework_active &&
                      action.status !== 'completed' && (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() =>
                            setSelected({
                              kind: 'details',
                              action,
                            })
                          }
                        >
                          Edit / reassign
                        </button>
                      )}

                    {canChangeStatus && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setSelected({
                            kind: 'status',
                            action,
                          })
                        }
                      >
                        {action.status === 'completed'
                          ? 'Reopen'
                          : 'Change status'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            <Pager
              pagination={data.pagination}
              onPage={(next) => {
                setSelected(null);
                setOffset(next);
              }}
            />
          </>
        )}
      </Remote>
    </div>
  );
}