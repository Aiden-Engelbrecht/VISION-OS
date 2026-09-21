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

import type { Task } from '../../lib/projectsApi';

import { TaskEditor } from './ProjectEditors';
import { TimeEditor, TimePanel } from './ProjectTime';

import {
  Filters,
  Pager,
  Remote,
  Stamp,
  WriteFeedback,
  WriteForm,
} from './ProjectShared';

import { useProjectWrite } from './useProjectWrite';

function Dependencies({
  task,
  onChanged,
}: {
  task: Task;
  onChanged: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [candidateOffset, setCandidateOffset] = useState(0);
  const [search, setSearch] = useState('');

  const write = useProjectWrite();

  const closed =
    projectClosed(task.project_status) ||
    task.status === 'cancelled';

  async function add(prerequisiteId: number) {
    await pmRequest(
      `${PM_BASE}/dependencies`,
      DependencyResultSchema,
      {
        method: 'POST',
        body: {
          task_id: task.task_id,
          prerequisite_task_id: prerequisiteId,
          expected_revision: task.revision,
        },
      },
    );

    onChanged();
  }

  async function remove(dependencyId: number) {
    await pmRequest(
      `${PM_BASE}/dependencies/remove`,
      DependencyRemoveSchema,
      {
        method: 'POST',
        body: {
          task_id: task.task_id,
          dependency_id: dependencyId,
          expected_revision: task.revision,
        },
      },
    );

    onChanged();
  }

  return (
    <section className="pm-panel">
      <h2>Prerequisites</h2>

      <p className="muted">
        These tasks must be done before this task can
        progress. Circular dependencies are rejected by
        the backend.
      </p>

      <Remote
        path={pmQuery(`${PM_BASE}/dependencies`, {
          task_id: task.task_id,
          limit: 10,
          offset,
        })}
        schema={DependencyListSchema}
      >
        {(data) => (
          <>
            {data.dependencies.length === 0 && (
              <p>No prerequisites.</p>
            )}

            {data.dependencies.map((dependency) => (
              <div
                className="pm-row"
                key={dependency.dependency_id}
              >
                <div>
                  <strong>{dependency.task_title}</strong>
                  <p className="muted">
                    {label(dependency.status)}
                  </p>
                </div>

                {!closed && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={write.busy || write.blocked}
                    onClick={() => {
                      const confirmed = window.confirm(
                        'Remove this prerequisite link?',
                      );

                      if (confirmed) {
                        void write.run(() =>
                          remove(dependency.dependency_id),
                        );
                      }
                    }}
                  >
                    Remove link
                  </button>
                )}
              </div>
            ))}

            <Pager
              pagination={data.pagination}
              onChange={setOffset}
            />
          </>
        )}
      </Remote>

      {!closed && (
        <>
          <h3>Add a prerequisite</h3>

          <Filters
            fields={[
              {
                name: 'q',
                label: 'Find a task in this project',
              },
            ]}
            onApply={(values) => {
              setSearch(values.q ?? '');
              setCandidateOffset(0);
            }}
          />

          <Remote
            path={pmQuery(`${PM_BASE}/tasks`, {
              project_id: task.project_id,
              q: search,
              limit: 10,
              offset: candidateOffset,
            })}
            schema={TaskListSchema}
          >
            {(data) => (
              <>
                {data.tasks
                  .filter(
                    (candidate) =>
                      candidate.task_id !== task.task_id &&
                      candidate.status !== 'cancelled',
                  )
                  .map((candidate) => (
                    <div
                      className="pm-row"
                      key={candidate.task_id}
                    >
                      <span>
                        {candidate.task_title}
                        {' · '}
                        {label(candidate.status)}
                      </span>

                      <button
                        type="button"
                        className="secondary"
                        disabled={write.busy || write.blocked}
                        onClick={() => {
                          void write.run(() =>
                            add(candidate.task_id),
                          );
                        }}
                      >
                        Add prerequisite
                      </button>
                    </div>
                  ))}

                <Pager
                  pagination={data.pagination}
                  onChange={setCandidateOffset}
                />
              </>
            )}
          </Remote>
        </>
      )}

      <WriteFeedback
        write={write}
        onReload={onChanged}
      />
    </section>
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
  const [editor, setEditor] = useState<
    'details' | 'status' | 'timer' | 'manual' | null
  >(null);

  const manager = permissions.includes('projects.manage');
  const closed = projectClosed(task.project_status);

  const finished =
    task.status === 'done' ||
    task.status === 'cancelled';

  const canRecord =
    permissions.includes('time.write') &&
    !closed &&
    task.status !== 'cancelled' &&
    (
      manager ||
      task.assigned_user_id === currentUserId
    );

  function refresh() {
    setEditor(null);
    onChanged();
  }

  return (
    <>
      <article className="pm-panel">
        <p className="eyebrow">{task.project_name}</p>
        <h1>{task.task_title}</h1>

        <div className="pm-actions">
          <span className="badge">
            {label(task.status)}
          </span>

          <span className="badge">
            {label(task.priority)}
          </span>

          {task.blocked && !finished && (
            <span className="pm-warning">Blocked</span>
          )}

          {task.overdue && (
            <span className="pm-warning">Overdue</span>
          )}
        </div>

        <p className="pm-description">
          {task.description || 'No description.'}
        </p>

        <dl className="pm-details">
          <div>
            <dt>Assignee</dt>
            <dd>{task.assignee_name || 'Unassigned'}</dd>
          </div>

          <div>
            <dt>Start date</dt>
            <dd>{task.start_date || 'Not set'}</dd>
          </div>

          <div>
            <dt>Due date</dt>
            <dd>{task.due_date || 'Not set'}</dd>
          </div>

          <div>
            <dt>Estimate</dt>
            <dd>
              {task.estimated_minutes === null
                ? 'Not set'
                : `${task.estimated_minutes} minutes`}
            </dd>
          </div>

          <div>
            <dt>Completed</dt>
            <dd>
              <Stamp value={task.completed_at} />
            </dd>
          </div>

          <div>
            <dt>Board order</dt>
            <dd>{task.sort_order}</dd>
          </div>
        </dl>

        {closed && (
          <p className="pm-notice">
            This project is{' '}
            {label(task.project_status).toLowerCase()}.
            A manager must reopen it before tasks can change.
          </p>
        )}

        {task.blocked && !finished && (
          <p className="pm-notice">
            An unfinished prerequisite is blocking progress.
            {manager
              ? ' Review the prerequisites below.'
              : ' Contact your manager.'}
          </p>
        )}

        <div className="pm-actions">
          {manager && !closed && !finished && (
            <button
              type="button"
              className="secondary"
              onClick={() => setEditor('details')}
            >
              Edit task
            </button>
          )}

          {canChangeTask(
            task,
            permissions,
            currentUserId,
          ) && (
            <button
              type="button"
              className="primary"
              onClick={() => setEditor('status')}
            >
              Change status / board order
            </button>
          )}

          {canRecord &&
            task.status !== 'done' &&
            !task.blocked && (
              <button
                type="button"
                className="secondary"
                onClick={() => setEditor('timer')}
              >
                Start timer
              </button>
            )}

          {canRecord && (
            <button
              type="button"
              className="secondary"
              onClick={() => setEditor('manual')}
            >
              Record manual time
            </button>
          )}
        </div>
      </article>

      {editor === 'details' && (
        <TaskEditor
          task={task}
          projectId={task.project_id}
          permissions={permissions}
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}

      {editor === 'status' && (
        <WriteForm
          title="Change task status"
          path={`${PM_BASE}/tasks/${task.task_id}/status`}
          method="PATCH"
          schema={TaskResultSchema}
          initial={{
            status: task.status,
            sort_order: task.sort_order,
          }}
          fixed={{
            expected_revision: task.revision,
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
                    (status) => status !== 'cancelled',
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
              Stop running timers before closing a task.
              Unfinished prerequisites can prevent a status change.
            </p>
          }
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}

      {(editor === 'timer' || editor === 'manual') && (
        <TimeEditor
          taskId={task.task_id}
          mode={editor}
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}

      {manager && (
        <Dependencies
          task={task}
          onChanged={refresh}
        />
      )}

      <TimePanel
        taskId={task.task_id}
        revision={revision}
        permissions={permissions}
        currentUserId={currentUserId}
        onChanged={refresh}
      />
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
}: {
  taskId: number;
  revision: number;
  permissions: string[];
  currentUserId: number;
  onBack: () => void;
  onChanged: () => void;
}) {
  return (
    <>
      <div className="pm-heading">
        <button
          type="button"
          className="secondary"
          onClick={onBack}
        >
          Back to tasks
        </button>

        <button
          type="button"
          className="secondary"
          onClick={onChanged}
        >
          Refresh
        </button>
      </div>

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
    </>
  );
}