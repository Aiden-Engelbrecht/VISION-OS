import { useState } from 'react';

import {
  canChangeTask,
  DependencyListSchema,
  DependencyRemoveSchema,
  DependencyResultSchema,
  label,
  PM_BASE,
  pmQuery,
  pmRequest,
  projectClosed,
  TaskDetailSchema,
  TaskListSchema,
  TaskResultSchema,
  taskStatuses,
} from '../../lib/projectsApi';

import type {
  Task,
} from '../../lib/projectsApi';

import { TaskEditor } from './ProjectEditors';

import {
  TimeEditor,
  TimePanel,
} from './ProjectTime';

import {
  Filters,
  Pager,
  Remote,
  Stamp,
  WriteFeedback,
  WriteForm,
} from './ProjectShared';

import { useProjectWrite } from './useProjectWrite';

import './projects.css';

type TaskDetailProps = {
  taskId: number;
  revision: number;
  permissions: string[];
  currentUserId: number;
  onChanged: () => void;
  onBack?: () => void;
  embedded?: boolean;
};

type TaskEditorState =
  | 'details'
  | 'status'
  | 'timer'
  | 'manual'
  | null;

function formatDate(
  value: string | null,
): string {
  if (!value) {
    return 'Not set';
  }

  const date =
    new Date(`${value}T00:00:00`);

  if (!Number.isFinite(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    },
  ).format(date);
}

function formatMinutes(
  value: number | null,
): string {
  if (value === null) {
    return 'Not set';
  }

  if (value < 60) {
    return `${value} min`;
  }

  const hours = Math.floor(value / 60);
  const minutes = value % 60;

  if (minutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${minutes}m`;
}

function Dependencies({
  task,
  onChanged,
}: {
  task: Task;
  onChanged: () => void;
}) {
  const [offset, setOffset] =
    useState(0);

  const [
    candidateOffset,
    setCandidateOffset,
  ] = useState(0);

  const [search, setSearch] =
    useState('');

  const write = useProjectWrite();

  const closed =
    projectClosed(task.project_status) ||
    task.status === 'cancelled';

  async function add(
    prerequisiteId: number,
  ): Promise<void> {
    await pmRequest(
      `${PM_BASE}/dependencies`,
      DependencyResultSchema,
      {
        method: 'POST',
        body: {
          task_id: task.task_id,
          prerequisite_task_id:
            prerequisiteId,
          expected_revision:
            task.revision,
        },
      },
    );

    onChanged();
  }

  async function remove(
    dependencyId: number,
  ): Promise<void> {
    await pmRequest(
      `${PM_BASE}/dependencies/remove`,
      DependencyRemoveSchema,
      {
        method: 'POST',
        body: {
          task_id: task.task_id,
          dependency_id: dependencyId,
          expected_revision:
            task.revision,
        },
      },
    );

    onChanged();
  }

  return (
    <details className="pm-task-disclosure">
      <summary>
        <span>Prerequisites</span>

        <span className="pm-task-disclosure__hint">
          View or edit
        </span>
      </summary>

      <div className="pm-task-disclosure__body">
        <p className="pm-task-help">
          These tasks must be completed before this
          task can progress. Circular dependencies
          are rejected automatically.
        </p>

        <Remote
          path={pmQuery(
            `${PM_BASE}/dependencies`,
            {
              task_id: task.task_id,
              limit: 10,
              offset,
            },
          )}
          schema={DependencyListSchema}
        >
          {(data) => (
            <>
              {data.dependencies.length === 0 ? (
                <p className="pm-task-empty-line">
                  No prerequisites have been added.
                </p>
              ) : (
                <div className="pm-dependency-list">
                  {data.dependencies.map(
                    (dependency) => (
                      <div
                        className="pm-dependency-item"
                        key={
                          dependency.dependency_id
                        }
                      >
                        <div className="pm-dependency-item__main">
                          <strong>
                            {
                              dependency.task_title
                            }
                          </strong>

                          <span>
                            {label(
                              dependency.status,
                            )}
                          </span>
                        </div>

                        {!closed ? (
                          <button
                            type="button"
                            className="pm-link-button pm-link-button--danger"
                            disabled={
                              write.busy ||
                              write.blocked
                            }
                            onClick={() => {
                              const confirmed =
                                window.confirm(
                                  'Remove this prerequisite link?',
                                );

                              if (confirmed) {
                                void write.run(
                                  () =>
                                    remove(
                                      dependency.dependency_id,
                                    ),
                                );
                              }
                            }}
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                    ),
                  )}
                </div>
              )}

              <Pager
                pagination={data.pagination}
                onChange={setOffset}
              />
            </>
          )}
        </Remote>

        {!closed ? (
          <details className="pm-task-nested-disclosure">
            <summary>
              + Add prerequisite
            </summary>

            <div className="pm-task-nested-disclosure__body">
              <Filters
                fields={[
                  {
                    name: 'q',
                    label: 'Search project tasks',
                  },
                ]}
                onApply={(values) => {
                  setSearch(
                    values.q ?? '',
                  );
                  setCandidateOffset(0);
                }}
              />

              <Remote
                path={pmQuery(
                  `${PM_BASE}/tasks`,
                  {
                    project_id:
                      task.project_id,
                    q: search,
                    limit: 10,
                    offset:
                      candidateOffset,
                  },
                )}
                schema={TaskListSchema}
              >
                {(data) => {
                  const candidates =
                    data.tasks.filter(
                      (candidate) =>
                        candidate.task_id !==
                          task.task_id &&
                        candidate.status !==
                          'cancelled',
                    );

                  return (
                    <>
                      {candidates.length ===
                      0 ? (
                        <p className="pm-task-empty-line">
                          No available tasks match
                          this search.
                        </p>
                      ) : (
                        <div className="pm-dependency-list">
                          {candidates.map(
                            (candidate) => (
                              <div
                                className="pm-dependency-item"
                                key={
                                  candidate.task_id
                                }
                              >
                                <div className="pm-dependency-item__main">
                                  <strong>
                                    {
                                      candidate.task_title
                                    }
                                  </strong>

                                  <span>
                                    {label(
                                      candidate.status,
                                    )}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  className="pm-link-button"
                                  disabled={
                                    write.busy ||
                                    write.blocked
                                  }
                                  onClick={() => {
                                    void write.run(
                                      () =>
                                        add(
                                          candidate.task_id,
                                        ),
                                    );
                                  }}
                                >
                                  Add
                                </button>
                              </div>
                            ),
                          )}
                        </div>
                      )}

                      <Pager
                        pagination={
                          data.pagination
                        }
                        onChange={
                          setCandidateOffset
                        }
                      />
                    </>
                  );
                }}
              </Remote>
            </div>
          </details>
        ) : null}

        <WriteFeedback
          write={write}
          onReload={onChanged}
        />
      </div>
    </details>
  );
}

function TaskContent({
  task,
  revision,
  permissions,
  currentUserId,
  onChanged,
}: {
  task: Task;
  revision: number;
  permissions: string[];
  currentUserId: number;
  onChanged: () => void;
}) {
  const [editor, setEditor] =
    useState<TaskEditorState>(null);

  const manager =
    permissions.includes(
      'projects.manage',
    );

  const closed =
    projectClosed(
      task.project_status,
    );

  const finished =
    task.status === 'done' ||
    task.status === 'cancelled';

  const canEditTask =
    manager &&
    !closed &&
    !finished;

  const canChangeStatus =
    canChangeTask(
      task,
      permissions,
      currentUserId,
    );

  const canRecord =
    permissions.includes('time.write') &&
    !closed &&
    task.status !== 'cancelled' &&
    (
      manager ||
      task.assigned_user_id ===
        currentUserId
    );

  function refresh(): void {
    setEditor(null);
    onChanged();
  }

  return (
    <>
      <article className="pm-task-detail">
        <header className="pm-task-detail__header">
          <div className="pm-task-detail__identity">
            <p className="pm-eyebrow">
              {task.project_name}
            </p>

            <h1 className="pm-task-detail__title">
              {task.task_title}
            </h1>

            <div className="pm-task-detail__context">
              <span
                className={`pm-status pm-status--${task.status}`}
              >
                {label(task.status)}
              </span>

              <span
                className={`pm-priority pm-priority--${task.priority}`}
              >
                {label(task.priority)}
              </span>

              {task.blocked &&
              !finished ? (
                <span className="pm-task-chip pm-task-chip--warning">
                  Blocked
                </span>
              ) : null}

              {task.overdue ? (
                <span className="pm-task-chip pm-task-chip--danger">
                  Overdue
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="pm-link-button"
            onClick={onChanged}
          >
            Refresh
          </button>
        </header>

        {closed ? (
          <div className="pm-task-alert">
            This project is{' '}
            {label(
              task.project_status,
            ).toLowerCase()}.
            A manager must reopen it before this
            task can change.
          </div>
        ) : null}

        {task.blocked &&
        !finished ? (
          <div className="pm-task-alert pm-task-alert--warning">
            An unfinished prerequisite is blocking
            progress.
            {manager
              ? ' Open Prerequisites below to review it.'
              : ' Contact your manager for assistance.'}
          </div>
        ) : null}

        <section className="pm-task-detail__section">
          <h2>Description</h2>

          <p className="pm-task-detail__description">
            {task.description ||
              'No description has been added.'}
          </p>
        </section>

        <section className="pm-task-detail__section">
          <h2>Task information</h2>

          <dl className="pm-task-facts">
            <div>
              <dt>Assignee</dt>

              <dd>
                {task.assignee_name ||
                  'Unassigned'}
              </dd>
            </div>

            <div>
              <dt>Start</dt>

              <dd>
                {formatDate(
                  task.start_date,
                )}
              </dd>
            </div>

            <div>
              <dt>Due</dt>

              <dd
                className={
                  task.overdue
                    ? 'pm-text-danger'
                    : undefined
                }
              >
                {formatDate(
                  task.due_date,
                )}
              </dd>
            </div>

            <div>
              <dt>Estimate</dt>

              <dd>
                {formatMinutes(
                  task.estimated_minutes,
                )}
              </dd>
            </div>

            {task.completed_at ? (
              <div>
                <dt>Completed</dt>

                <dd>
                  <Stamp
                    value={
                      task.completed_at
                    }
                  />
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        {canRecord ? (
          <section className="pm-task-detail__section">
            <h2>Track time</h2>

            <div className="pm-task-action-row">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setEditor('manual');
                }}
              >
                + Log time
              </button>

              {task.status !== 'done' &&
              !task.blocked ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditor('timer');
                  }}
                >
                  Start timer
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {canEditTask ||
        canChangeStatus ? (
          <section className="pm-task-detail__section">
            <h2>Task actions</h2>

            <div className="pm-task-action-row">
              {canEditTask ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditor('details');
                  }}
                >
                  Edit task
                </button>
              ) : null}

              {canChangeStatus ? (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditor('status');
                  }}
                >
                  Change status
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {manager ? (
          <Dependencies
            task={task}
            onChanged={refresh}
          />
        ) : null}

        <details className="pm-task-disclosure">
          <summary>
            <span>Time history</span>

            <span className="pm-task-disclosure__hint">
              View entries
            </span>
          </summary>

          <div className="pm-task-disclosure__body">
            <TimePanel
              taskId={task.task_id}
              revision={revision}
              permissions={permissions}
              currentUserId={
                currentUserId
              }
              onChanged={refresh}
            />
          </div>
        </details>
      </article>

      {editor === 'details' ? (
        <TaskEditor
          task={task}
          projectId={task.project_id}
          permissions={permissions}
          onSaved={refresh}
          onClose={() => {
            setEditor(null);
          }}
          onReload={refresh}
        />
      ) : null}

      {editor === 'status' ? (
        <WriteForm
          title="Change task status"
          path={`${PM_BASE}/tasks/${task.task_id}/status`}
          method="PATCH"
          schema={TaskResultSchema}
          initial={{
            status: task.status,
            sort_order:
              task.sort_order,
          }}
          fixed={{
            expected_revision:
              task.revision,
          }}
          fields={[
            {
              name: 'status',
              label: 'Status',
              type: 'select',
              required: true,
              options: manager
                ? taskStatuses
                : taskStatuses.filter(
                    (status) =>
                      status !==
                      'cancelled',
                  ),
            },
            {
              name: 'sort_order',
              label: 'Board order',
              type: 'number',
              required: true,
              min: 0,
              max: 1000000,
            },
          ]}
          extra={
            <p className="muted">
              Board order controls the task’s
              position in the board view. Stop
              running timers before closing a
              task. Unfinished prerequisites can
              prevent a status change.
            </p>
          }
          onSaved={refresh}
          onClose={() => {
            setEditor(null);
          }}
          onReload={refresh}
        />
      ) : null}

      {editor === 'timer' ||
      editor === 'manual' ? (
        <TimeEditor
          taskId={task.task_id}
          mode={editor}
          onSaved={refresh}
          onClose={() => {
            setEditor(null);
          }}
          onReload={refresh}
        />
      ) : null}
    </>
  );
}

export default function TaskDetail({
  taskId,
  revision,
  permissions,
  currentUserId,
  onBack,
  onChanged,
  embedded = false,
}: TaskDetailProps) {
  return (
    <section
      className={
        embedded
          ? 'pm-task-detail-shell pm-task-detail-shell--embedded'
          : 'pm-task-detail-shell'
      }
    >
      {!embedded ? (
        <div className="pm-detail-toolbar">
          <button
            type="button"
            className="pm-link-button"
            onClick={onBack}
          >
            ← Back to tasks
          </button>

          <button
            type="button"
            className="secondary"
            onClick={onChanged}
          >
            Refresh
          </button>
        </div>
      ) : null}

      <Remote
        key={`${taskId}:${revision}`}
        path={`${PM_BASE}/tasks/${taskId}`}
        schema={TaskDetailSchema}
      >
        {(data) => (
          <TaskContent
            task={data.task}
            revision={revision}
            permissions={permissions}
            currentUserId={currentUserId}
            onChanged={onChanged}
          />
        )}
      </Remote>
    </section>
  );
}