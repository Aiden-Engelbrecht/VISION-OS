import { useState } from 'react';

import {
  MemberListSchema,
  PM_BASE,
  priorities,
  ProjectResultSchema,
  projectStatuses,
  TaskResultSchema,
  pmQuery,
} from '../../lib/projectsApi';
import type { Project, Task } from '../../lib/projectsApi';

import {
  Pager,
  Remote,
  WriteForm,
} from './ProjectShared';
import type { Field } from './ProjectShared';

const projectFields: Field[] = [
  {
    name: 'project_name',
    label: 'Project name',
    required: true,
    maxLength: 200,
  },
  {
    name: 'description',
    label: 'Description',
    type: 'textarea',
  },
  { name: 'start_date', label: 'Start date', type: 'date' },
  { name: 'end_date', label: 'End date', type: 'date' },
  {
    name: 'budget',
    label: 'Budget',
    type: 'number',
    min: 0,
    max: 999999999999.99,
    step: 0.01,
  },
];

type EditorCallbacks = {
  onSaved: () => void;
  onClose: () => void;
  onReload: () => void;
};

export function ProjectEditor({
  project,
  onSaved,
  onClose,
  onReload,
}: EditorCallbacks & { project?: Project }) {
  return (
    <WriteForm
      title={project ? 'Edit project' : 'Create project'}
      path={
        project
          ? `${PM_BASE}/projects/${project.project_id}`
          : `${PM_BASE}/projects`
      }
      method={project ? 'PATCH' : 'POST'}
      schema={ProjectResultSchema}
      initial={project}
      fixed={project ? { expected_revision: project.revision } : {}}
      fields={
        project
          ? [
              ...projectFields,
              {
                name: 'status',
                label: 'Project status',
                type: 'select',
                required: true,
                options: projectStatuses,
              },
            ]
          : projectFields
      }
      extra={
        <p className="muted">
          New projects start as Planned. Completed and archived projects
          must be reopened before their tasks can change.
        </p>
      }
      onSaved={onSaved}
      onClose={onClose}
      onReload={onReload}
    />
  );
}

function AssigneePicker({
  selected,
  onChange,
}: {
  selected: number | null;
  onChange: (id: number | null) => void;
}) {
  const [offset, setOffset] = useState(0);

  return (
    <div className="pm-picker">
      <h3>Assignee</h3>

      <p className="muted">
        {selected === null ? 'Unassigned' : `Selected member #${selected}`}
      </p>

      <button
        type="button"
        className="secondary"
        onClick={() => onChange(null)}
      >
        Leave unassigned
      </button>

      <Remote
        path={pmQuery('/api/businesses/members', {
          limit: 10,
          offset,
        })}
        schema={MemberListSchema}
      >
        {(data) => (
          <>
            <div className="pm-picker-list">
              {data.members.filter((member) => member.is_active).map((member) => (
                <button
                  key={member.user_id}
                  type="button"
                  className={
                    selected === member.user_id ? 'primary' : 'secondary'
                  }
                  aria-pressed={selected === member.user_id}
                  onClick={() => onChange(member.user_id)}
                >
                  {member.first_name} {member.last_name}
                  {' '}— {member.email}
                </button>
              ))}
            </div>

            <Pager pagination={data.pagination} onChange={setOffset} />
          </>
        )}
      </Remote>
    </div>
  );
}

const taskFields: Field[] = [
  {
    name: 'task_title',
    label: 'Task title',
    required: true,
    maxLength: 200,
  },
  {
    name: 'description',
    label: 'Description',
    type: 'textarea',
  },
  {
    name: 'priority',
    label: 'Priority',
    type: 'select',
    required: true,
    options: priorities,
  },
  { name: 'start_date', label: 'Start date', type: 'date' },
  { name: 'due_date', label: 'Due date', type: 'date' },
  {
    name: 'estimated_minutes',
    label: 'Estimated minutes',
    type: 'number',
    min: 1,
    max: 1000000,
  },
  {
    name: 'sort_order',
    label: 'Board order',
    type: 'number',
    required: true,
    min: 0,
    max: 1000000,
  },
];

export function TaskEditor({
  task,
  projectId,
  permissions,
  onSaved,
  onClose,
  onReload,
}: EditorCallbacks & {
  task?: Task;
  projectId: number;
  permissions: string[];
}) {
  const [assignedId, setAssignedId] = useState<number | null>(
    task?.assigned_user_id ?? null,
  );

  return (
    <WriteForm
      title={task ? 'Edit task' : 'Create task'}
      path={
        task
          ? `${PM_BASE}/tasks/${task.task_id}`
          : `${PM_BASE}/tasks`
      }
      method={task ? 'PATCH' : 'POST'}
      schema={TaskResultSchema}
      initial={task ?? { priority: 'medium', sort_order: 1000 }}
      fixed={{
        assigned_user_id: assignedId,
        ...(task
          ? { expected_revision: task.revision }
          : { project_id: projectId }),
      }}
      fields={taskFields}
      extra={
        <>
          <p className="muted">
            Lower board-order numbers appear first. New tasks start in To do.
          </p>

          {permissions.includes('users.read') ? (
            <AssigneePicker selected={assignedId} onChange={setAssignedId} />
          ) : (
            <p className="muted">
              Member-list permission is required to choose an assignee.
              The current assignment will be retained.
            </p>
          )}
        </>
      }
      onSaved={onSaved}
      onClose={onClose}
      onReload={onReload}
    />
  );
}