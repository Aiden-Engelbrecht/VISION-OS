import {
  useEffect,
  useState,
} from 'react';

import * as z from 'zod';

import {
  canChangeTask,
  errorMessage,
  label,
  PM_BASE,
  pmQuery,
  pmRequest,
  priorities,
  ProjectApiError,
  TaskListSchema,
  TaskResultSchema,
  taskStatuses,
} from '../../lib/projectsApi';

import type {
  Task,
} from '../../lib/projectsApi';

import {
  Filters,
  Pager,
  Remote,
  WriteFeedback,
} from './ProjectShared';

import { useProjectWrite } from './useProjectWrite';

type View =
  | 'list'
  | 'board'
  | 'calendar';

const VIEW_STORAGE_KEY =
  'vision-os.projects.task-view';

function isTaskView(
  value: string | null,
): value is View {
  return (
    value === 'list' ||
    value === 'board' ||
    value === 'calendar'
  );
}

function readStoredTaskView(): View {
  if (typeof window === 'undefined') {
    return 'list';
  }

  try {
    const stored =
      window.sessionStorage.getItem(
        VIEW_STORAGE_KEY,
      );

    return isTaskView(stored)
      ? stored
      : 'list';
  } catch {
    return 'list';
  }
}

function useTaskView(): [
  View,
  (nextView: View) => void,
] {
  const [view, setViewState] =
    useState<View>(readStoredTaskView);

  function setView(
    nextView: View,
  ): void {
    setViewState(nextView);

    if (typeof window === 'undefined') {
      return;
    }

    try {
      window.sessionStorage.setItem(
        VIEW_STORAGE_KEY,
        nextView,
      );
    } catch {
      /*
       * The view still changes in React even when
       * storage is unavailable or disabled.
       */
    }
  }

  return [view, setView];
}

type TaskAccess = {
  permissions: string[];
  currentUserId: number;
  onOpen: (id: number) => void;
};

function TaskCard({
  task,
  permissions,
  currentUserId,
  onOpen,
  draggable = false,
}: TaskAccess & {
  task: Task;
  draggable?: boolean;
}) {
  const canDrag =
    draggable &&
    canChangeTask(
      task,
      permissions,
      currentUserId,
    );

  const finished =
    task.status === 'done' ||
    task.status === 'cancelled';

  return (
    <article
      className="pm-task-card"
      draggable={canDrag}
      onDragStart={(event) => {
        if (!canDrag) {
          event.preventDefault();
          return;
        }

        event.dataTransfer.effectAllowed =
          'move';

        event.dataTransfer.setData(
          'application/x-vision-task',
          JSON.stringify({
            task_id: task.task_id,
            revision: task.revision,
            sort_order: task.sort_order,
          }),
        );
      }}
    >
      <button
        type="button"
        className="pm-link"
        onClick={() => {
          onOpen(task.task_id);
        }}
      >
        {task.task_title}
      </button>

      <p className="muted">
        {task.project_name}
      </p>

      <div className="pm-actions">
        <span className="badge">
          {label(task.priority)}
        </span>

        {task.blocked &&
        !finished ? (
          <span className="pm-warning">
            Blocked
          </span>
        ) : null}

        {task.overdue ? (
          <span className="pm-warning">
            Overdue
          </span>
        ) : null}
      </div>

      <p className="muted">
        {task.assignee_name ||
          'Unassigned'}

        <br />

        Due:{' '}
        {task.due_date ||
          'Not set'}
      </p>

      <button
        type="button"
        className="secondary"
        onClick={() => {
          onOpen(task.task_id);
        }}
      >
        Open / update
      </button>
    </article>
  );
}

function ListView({
  filters,
  revision,
  ...access
}: TaskAccess & {
  filters:
    Record<string, string | number>;
  revision: number;
}) {
  const [offset, setOffset] =
    useState(0);

  return (
    <Remote
      key={revision}
      path={pmQuery(
        `${PM_BASE}/tasks`,
        {
          ...filters,
          sort: 'due',
          limit: 20,
          offset,
        },
      )}
      schema={TaskListSchema}
    >
      {(data) => (
        <>
          {data.tasks.length === 0 ? (
            <p className="pm-panel">
              No tasks match these filters.
            </p>
          ) : null}

          <div className="pm-table-scroll">
            <table className="pm-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Assignee</th>
                  <th>Due</th>
                </tr>
              </thead>

              <tbody>
                {data.tasks.map(
                  (task) => (
                    <tr
                      key={task.task_id}
                    >
                      <td>
                        <button
                          type="button"
                          className="pm-link"
                          onClick={() => {
                            access.onOpen(
                              task.task_id,
                            );
                          }}
                        >
                          {
                            task.task_title
                          }
                        </button>

                        {task.blocked &&
                        task.status !==
                          'done' &&
                        task.status !==
                          'cancelled' ? (
                          <span className="pm-warning">
                            {' '}
                            Blocked
                          </span>
                        ) : null}
                      </td>

                      <td>
                        {label(
                          task.status,
                        )}
                      </td>

                      <td>
                        {label(
                          task.priority,
                        )}
                      </td>

                      <td>
                        {task.assignee_name ||
                          'Unassigned'}
                      </td>

                      <td>
                        {task.due_date ||
                          '—'}

                        {task.overdue ? (
                          <span className="pm-warning">
                            {' '}
                            Overdue
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          <Pager
            pagination={
              data.pagination
            }
            onChange={setOffset}
          />
        </>
      )}
    </Remote>
  );
}

const DragSchema = z.object({
  task_id:
    z.number().int().positive(),

  revision:
    z.number().int().positive(),

  sort_order:
    z
      .number()
      .int()
      .min(0)
      .max(1000000),
});

function BoardColumn({
  status,
  filters,
  onDropTask,
  ...access
}: TaskAccess & {
  status:
    typeof taskStatuses[number];

  filters:
    Record<string, string | number>;

  onDropTask: (
    raw: string,
    status:
      typeof taskStatuses[number],
  ) => void;
}) {
  const [offset, setOffset] =
    useState(0);

  return (
    <section
      className="pm-board-column"
      aria-label={`${label(
        status,
      )} column`}
      onDragOver={(event) => {
        if (
          event.dataTransfer.types.includes(
            'application/x-vision-task',
          )
        ) {
          event.preventDefault();

          event.dataTransfer.dropEffect =
            'move';
        }
      }}
      onDrop={(event) => {
        event.preventDefault();

        const raw =
          event.dataTransfer.getData(
            'application/x-vision-task',
          );

        if (raw) {
          onDropTask(raw, status);
        }
      }}
    >
      <h3>
        {label(status)}
      </h3>

      <Remote
        path={pmQuery(
          `${PM_BASE}/tasks`,
          {
            ...filters,
            status,
            sort: 'board',
            limit: 10,
            offset,
          },
        )}
        schema={TaskListSchema}
      >
        {(data) => (
          <>
            <p className="muted">
              {data.pagination.total}{' '}
              matching tasks
            </p>

            {data.tasks.map(
              (task) => (
                <TaskCard
                  key={task.task_id}
                  task={task}
                  {...access}
                  draggable
                />
              ),
            )}

            {data.tasks.length === 0 ? (
              <p className="muted">
                No tasks.
              </p>
            ) : null}

            <Pager
              pagination={
                data.pagination
              }
              onChange={setOffset}
            />
          </>
        )}
      </Remote>
    </section>
  );
}

function BoardView({
  filters,
  onChanged,
  ...access
}: TaskAccess & {
  filters:
    Record<string, string | number>;
  onChanged: () => void;
}) {
  const write =
    useProjectWrite();

  function move(
    raw: string,
    status:
      typeof taskStatuses[number],
  ): void {
    void write.run(async () => {
      let input: unknown;

      try {
        input =
          JSON.parse(raw);
      } catch (caught) {
        throw new ProjectApiError(
          400,
          'Invalid dragged task.',
          {
            cause: caught,
          },
        );
      }

      const parsed =
        DragSchema.safeParse(input);

      if (!parsed.success) {
        throw new ProjectApiError(
          400,
          'Invalid dragged task.',
          {
            cause: parsed.error,
          },
        );
      }

      await pmRequest(
        `${PM_BASE}/tasks/${parsed.data.task_id}/status`,
        TaskResultSchema,
        {
          method: 'PATCH',
          body: {
            expected_revision:
              parsed.data.revision,

            status,

            sort_order:
              parsed.data.sort_order,
          },
        },
      );

      onChanged();
    });
  }

  const columns =
    filters.status
      ? taskStatuses.filter(
          (status) =>
            status ===
            filters.status,
        )
      : taskStatuses;

  return (
    <>
      <p className="muted">
        Drag a permitted task between
        columns, or open it to change
        status using the keyboard or a
        touch device. Each column has
        its own pages.
      </p>

      {write.busy ? (
        <p role="status">
          Moving task…
        </p>
      ) : null}

      <WriteFeedback
        write={write}
        onReload={onChanged}
      />

      <div className="pm-board">
        {columns.map(
          (status) => (
            <BoardColumn
              key={status}
              status={status}
              filters={filters}
              onDropTask={move}
              {...access}
            />
          ),
        )}
      </div>
    </>
  );
}

type CalendarState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      tasks: Task[];
    }
  | {
      kind: 'error';
      message: string;
    };

function CalendarView({
  path,
  onOpen,
  onRetry,
}: {
  path: string;
  onOpen: (id: number) => void;
  onRetry: () => void;
}) {
  const [state, setState] =
    useState<CalendarState>({
      kind: 'loading',
    });

  const [month, setMonth] =
    useState(() => {
      const now = new Date();

      return [
        now.getFullYear(),

        String(
          now.getMonth() + 1,
        ).padStart(2, '0'),
      ].join('-');
    });

  useEffect(() => {
    const controller =
      new AbortController();

    async function load(): Promise<void> {
      const records =
        new Map<number, Task>();

      let offset = 0;

      while (
        !controller.signal.aborted
      ) {
        if (offset > 1000000) {
          throw new Error(
            'Too many results. Narrow the calendar filters.',
          );
        }

        const separator =
          path.includes('?')
            ? '&'
            : '?';

        const page =
          await pmRequest(
            `${path}${separator}limit=100&offset=${offset}&sort=due`,
            TaskListSchema,
            {
              signal:
                controller.signal,
            },
          );

        for (
          const task of page.tasks
        ) {
          records.set(
            task.task_id,
            task,
          );
        }

        offset +=
          page.pagination.limit;

        if (
          offset >=
            page.pagination.total ||
          page.tasks.length === 0
        ) {
          break;
        }
      }

      if (
        !controller.signal.aborted
      ) {
        setState({
          kind: 'ready',
          tasks: [
            ...records.values(),
          ],
        });
      }
    }

    void load().catch(
      (error: unknown) => {
        if (
          !controller.signal.aborted
        ) {
          setState({
            kind: 'error',
            message:
              errorMessage(error),
          });
        }
      },
    );

    return () => {
      controller.abort();
    };
  }, [path]);

  if (state.kind === 'loading') {
    return (
      <p role="status">
        Loading all matching task pages
        for the calendar…
      </p>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="pm-panel">
        <p
          className="error"
          role="alert"
        >
          {state.message}
        </p>

        <button
          type="button"
          className="secondary"
          onClick={onRetry}
        >
          Retry calendar
        </button>
      </div>
    );
  }

  const first =
    new Date(
      `${month}-01T00:00:00Z`,
    );

  const year =
    first.getUTCFullYear();

  const monthIndex =
    first.getUTCMonth();

  const days =
    new Date(
      Date.UTC(
        year,
        monthIndex + 1,
        0,
      ),
    ).getUTCDate();

  const blanks =
    (first.getUTCDay() + 6) %
    7;

  const undated =
    state.tasks.filter(
      (task) =>
        task.due_date === null,
    );

  const inMonth =
    state.tasks.filter(
      (task) =>
        task.due_date?.startsWith(
          month,
        ),
    );

  return (
    <section className="pm-panel">
      <div className="pm-heading">
        <h2>
          Due-date calendar
        </h2>

        <label>
          Month

          <input
            type="month"
            min="1900-01"
            max="9999-12"
            value={month}
            onChange={(event) => {
              if (
                event.target.value
              ) {
                setMonth(
                  event.target.value,
                );
              }
            }}
          />
        </label>
      </div>

      <p className="muted">
        {inMonth.length} matching
        tasks due this month. All
        result pages were loaded.
        Dates are shown as saved,
        without shifting them into
        another time zone.
      </p>

      <div className="pm-calendar-scroll">
        <div className="pm-calendar">
          {[
            'Mon',
            'Tue',
            'Wed',
            'Thu',
            'Fri',
            'Sat',
            'Sun',
          ].map((day) => (
            <strong
              className="pm-calendar-heading"
              key={day}
            >
              {day}
            </strong>
          ))}

          {Array.from(
            {
              length: blanks,
            },
            (_, index) => (
              <div
                key={`blank-${index}`}
                className="pm-calendar-empty"
              />
            ),
          )}

          {Array.from(
            {
              length: days,
            },
            (_, index) => {
              const day =
                index + 1;

              const date =
                `${month}-${String(
                  day,
                ).padStart(2, '0')}`;

              const tasks =
                inMonth.filter(
                  (task) =>
                    task.due_date ===
                    date,
                );

              return (
                <div
                  key={date}
                  className="pm-calendar-day"
                >
                  <strong>
                    {day}
                  </strong>

                  {tasks.map(
                    (task) => (
                      <button
                        type="button"
                        className="pm-calendar-task"
                        key={
                          task.task_id
                        }
                        onClick={() => {
                          onOpen(
                            task.task_id,
                          );
                        }}
                      >
                        {
                          task.task_title
                        }

                        <small>
                          {label(
                            task.status,
                          )}
                        </small>
                      </button>
                    ),
                  )}
                </div>
              );
            },
          )}
        </div>
      </div>

      <details>
        <summary>
          Tasks without a due date
          {' '}
          ({undated.length})
        </summary>

        <div className="pm-picker-list">
          {undated.map(
            (task) => (
              <button
                type="button"
                className="secondary"
                key={task.task_id}
                onClick={() => {
                  onOpen(
                    task.task_id,
                  );
                }}
              >
                {
                  task.task_title
                }
              </button>
            ),
          )}
        </div>
      </details>
    </section>
  );
}

export default function TaskCollection({
  projectId,
  assignedUserId,
  revision,
  permissions,
  currentUserId,
  onOpen,
  onChanged,
}: TaskAccess & {
  projectId?: number;
  assignedUserId?: number;
  revision: number;
  onChanged: () => void;
}) {
  const [view, setView] =
    useTaskView();

  const [filters, setFilters] =
    useState<
      Record<string, string>
    >({});

  const queryFilters:
    Record<string, string | number> = {
      ...filters,

      ...(projectId === undefined
        ? {}
        : {
            project_id:
              projectId,
          }),

      ...(assignedUserId ===
      undefined
        ? {}
        : {
            assigned_user_id:
              assignedUserId,
          }),

      /*
       * Archived project details must
       * still show historical tasks.
       */
      ...(projectId === undefined
        ? {}
        : {
            include_archived:
              'true',
          }),
    };

  const path = pmQuery(
    `${PM_BASE}/tasks`,
    queryFilters,
  );

  const access = {
    permissions,
    currentUserId,
    onOpen,
  };

  return (
    <section>
      <div className="pm-heading">
        <h2>
          Tasks
        </h2>

        <button
          type="button"
          className="secondary"
          onClick={onChanged}
        >
          Refresh
        </button>
      </div>

      <nav
        className="pm-tabs"
        aria-label="Task view"
      >
        {(
          [
            'list',
            'board',
            'calendar',
          ] as const
        ).map((option) => (
          <button
            key={option}
            type="button"
            className={
              view === option
                ? 'primary'
                : 'secondary'
            }
            aria-pressed={
              view === option
            }
            onClick={() => {
              setView(option);
            }}
          >
            {label(option)}
          </button>
        ))}
      </nav>

      <Filters
        fields={[
          {
            name: 'q',
            label:
              'Search tasks',
          },
          {
            name: 'status',
            label: 'Status',
            options:
              taskStatuses,
          },
          {
            name: 'priority',
            label: 'Priority',
            options:
              priorities,
          },
          {
            name: 'due',
            label: 'Deadline',
            options: [
              'overdue',
              'today',
              'upcoming',
              'undated',
            ],
          },
          ...(
            permissions.includes(
              'projects.manage',
            ) &&
            assignedUserId ===
              undefined
              ? [
                  {
                    name:
                      'assigned_user_id',

                    label:
                      'Assignee ID',

                    type:
                      'number' as const,
                  },
                ]
              : []
          ),
        ]}
        onApply={setFilters}
      />

      {view === 'list' ? (
        <ListView
          key={path}
          filters={queryFilters}
          revision={revision}
          {...access}
        />
      ) : null}

      {view === 'board' ? (
        <BoardView
          key={`${path}:${revision}`}
          filters={queryFilters}
          onChanged={onChanged}
          {...access}
        />
      ) : null}

      {view === 'calendar' ? (
        <CalendarView
          key={`${path}:${revision}`}
          path={path}
          onOpen={onOpen}
          onRetry={onChanged}
        />
      ) : null}
    </section>
  );
}