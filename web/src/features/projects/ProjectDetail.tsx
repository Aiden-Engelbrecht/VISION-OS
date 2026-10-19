import { useState } from 'react';

import {
  label,
  PM_BASE,
  ProjectDetailSchema,
  projectClosed,
} from '../../lib/projectsApi';

import type {
  Project,
} from '../../lib/projectsApi';

import {
  ProjectEditor,
  TaskEditor,
} from './ProjectEditors';

import {
  Remote,
} from './ProjectShared';

import TaskCollection from './TaskViews';

import './projects.css';

type ProjectDetailProps = {
  projectId: number;
  revision: number;
  permissions: string[];
  currentUserId: number;
  onBack: () => void;
  onOpenTask: (
    taskId: number,
  ) => void;
  onOpenAudit: () => void;
  onChanged: () => void;
};

type ProjectSummary = {
  total: number;
  done: number;
  cancelled: number;
  open: number;
  blocked: number;
  overdue: number;
};

type EditorState =
  | 'project'
  | 'task'
  | null;

function formatDate(
  value: string | null,
): string {
  if (!value) {
    return 'Not set';
  }

  const parsed =
    new Date(
      `${value}T00:00:00`,
    );

  if (
    !Number.isFinite(
      parsed.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    },
  ).format(parsed);
}

function formatMoney(
  value: number,
): string {
  return new Intl.NumberFormat(
    'en-ZA',
    {
      style: 'currency',
      currency: 'ZAR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
  ).format(value);
}

function completionPercentage(
  summary: ProjectSummary,
): number | null {
  const measurableTasks =
    summary.total -
    summary.cancelled;

  if (measurableTasks <= 0) {
    return null;
  }

  return Math.round(
    (
      summary.done /
      measurableTasks
    ) * 100,
  );
}

function ProjectHeader({
  project,
  summary,
  summaryScope,
  permissions,
  onEditProject,
  onCreateTask,
  onOpenAudit,
}: {
  project: Project;
  summary: ProjectSummary;
  summaryScope:
    | 'project'
    | 'assigned_tasks';
  permissions: string[];
  onEditProject: () => void;
  onCreateTask: () => void;
  onOpenAudit: () => void;
}) {
  const canManage =
    permissions.includes(
      'projects.manage',
    );

  const canReadAudit =
    permissions.includes(
      'audit.read',
    );

  const percentage =
    completionPercentage(summary);

  const projectOrigin =
    project.project_type ===
    'client'
      ? project.customer_name ??
        'Client project'
      : 'Internal project';

  return (
    <header className="pm-detail-header">
      <div className="pm-detail-header__top">
        <div className="pm-detail-header__identity">
          <p className="pm-eyebrow">
            {projectOrigin}
          </p>

          <h1 className="pm-detail-header__title">
            {project.project_name}
          </h1>

          <div className="pm-detail-header__facts">
            <span
              className={
                `pm-status ` +
                `pm-status--${project.status}`
              }
            >
              {label(
                project.status,
              )}
            </span>

            <span>
              <strong>
                {percentage === null
                  ? '—'
                  : `${percentage}%`}
              </strong>{' '}
              complete
            </span>

            <span>
              <strong>
                {summary.total}
              </strong>{' '}
              {summary.total === 1
                ? 'task'
                : 'tasks'}
            </span>

            <span>
              <strong>
                {summary.done}
              </strong>{' '}
              done
            </span>

            {summary.blocked >
            0 ? (
              <span className="pm-text-warning">
                <strong>
                  {
                    summary.blocked
                  }
                </strong>{' '}
                blocked
              </span>
            ) : null}

            {summary.overdue >
            0 ? (
              <span className="pm-text-danger">
                <strong>
                  {
                    summary.overdue
                  }
                </strong>{' '}
                overdue
              </span>
            ) : null}
          </div>
        </div>

        <div className="pm-detail-header__actions">
          {canReadAudit ? (
            <button
              type="button"
              className="secondary"
              onClick={
                onOpenAudit
              }
            >
              Audit history
            </button>
          ) : null}

          {canManage ? (
            <button
              type="button"
              className="secondary"
              onClick={
                onEditProject
              }
            >
              Edit project
            </button>
          ) : null}

          {canManage &&
          !projectClosed(
            project.status,
          ) ? (
            <button
              type="button"
              className="primary"
              onClick={
                onCreateTask
              }
            >
              + New task
            </button>
          ) : null}
        </div>
      </div>

      {project.description ? (
        <p className="pm-detail-header__description">
          {project.description}
        </p>
      ) : null}

      <div className="pm-detail-header__metadata">
        <span>
          Type:{' '}
          <strong>
            {project.project_type ===
            'client'
              ? 'Client project'
              : 'Internal project'}
          </strong>
        </span>

        {project.project_type ===
        'client' ? (
          <span>
            Client:{' '}
            <strong>
              {project.customer_name ??
                'Unavailable'}
            </strong>
          </span>
        ) : null}

        <span>
          Start:{' '}
          <strong>
            {formatDate(
              project.start_date,
            )}
          </strong>
        </span>

        <span>
          Due:{' '}
          <strong>
            {formatDate(
              project.end_date,
            )}
          </strong>
        </span>

        {project.budget !==
        undefined ? (
          <span>
            Budget:{' '}
            <strong>
              {project.budget ===
              null
                ? 'Not set'
                : formatMoney(
                    project.budget,
                  )}
            </strong>
          </span>
        ) : null}

        <span>
          {summaryScope ===
          'assigned_tasks'
            ? 'Showing tasks assigned to you'
            : 'Showing all project tasks'}
        </span>
      </div>
    </header>
  );
}

export default function ProjectDetail({
  projectId,
  revision,
  permissions,
  currentUserId,
  onBack,
  onOpenTask,
  onOpenAudit,
  onChanged,
}: ProjectDetailProps) {
  const [
    editor,
    setEditor,
  ] =
    useState<EditorState>(null);

  function refresh(): void {
    setEditor(null);
    onChanged();
  }

  return (
    <section className="pm-detail-shell">
      <div className="pm-detail-toolbar">
        <button
          type="button"
          className="pm-link-button"
          onClick={onBack}
        >
          ← Back to projects
        </button>

        <div className="pm-detail-toolbar__actions">
          <button
            type="button"
            className="secondary"
            onClick={onChanged}
          >
            Refresh
          </button>
        </div>
      </div>

      <Remote
        key={`${projectId}:${revision}`}
        path={
          `${PM_BASE}/projects/` +
          projectId
        }
        schema={
          ProjectDetailSchema
        }
      >
        {(data) => (
          <>
            <ProjectHeader
              project={
                data.project
              }
              summary={
                data.summary
              }
              summaryScope={
                data.summary_scope
              }
              permissions={
                permissions
              }
              onEditProject={() =>
                setEditor(
                  'project',
                )
              }
              onCreateTask={() =>
                setEditor('task')
              }
              onOpenAudit={
                onOpenAudit
              }
            />

            <div className="pm-task-workspace">
              <TaskCollection
                projectId={
                  projectId
                }
                revision={
                  revision
                }
                permissions={
                  permissions
                }
                currentUserId={
                  currentUserId
                }
                onOpen={
                  onOpenTask
                }
                onChanged={
                  onChanged
                }
              />
            </div>

            {editor ===
            'project' ? (
              <ProjectEditor
                project={
                  data.project
                }
                onSaved={
                  refresh
                }
                onClose={() =>
                  setEditor(null)
                }
                onReload={
                  refresh
                }
              />
            ) : null}

            {editor ===
            'task' ? (
              <TaskEditor
                projectId={
                  data.project
                    .project_id
                }
                permissions={
                  permissions
                }
                onSaved={
                  refresh
                }
                onClose={() =>
                  setEditor(null)
                }
                onReload={
                  refresh
                }
              />
            ) : null}
          </>
        )}
      </Remote>
    </section>
  );
}