import {
  useEffect,
  useState,
} from 'react';

import {
  label,
  OverviewSchema,
  PM_BASE,
  pmQuery,
  ProjectListSchema,
  projectStatuses,
} from '../../lib/projectsApi';

import type {
  Project,
} from '../../lib/projectsApi';

import {
  Pager,
  Remote,
} from './ProjectShared';

import './projects.css';

type ProjectStatusFilter =
  | ''
  | (typeof projectStatuses)[number];

type ProjectsDirectoryProps = {
  revision: number;
  canManage: boolean;
  onOpen: (
    projectId: number,
  ) => void;
  onCreate: () => void;
  onMyTasks: () => void;
};

const PROJECT_LIMIT = 20;

export default function ProjectsDirectory({
  revision,
  canManage,
  onOpen,
  onCreate,
  onMyTasks,
}: ProjectsDirectoryProps) {
  const [
    searchInput,
    setSearchInput,
  ] = useState('');

  const [
    searchQuery,
    setSearchQuery,
  ] = useState('');

  const [
    status,
    setStatus,
  ] =
    useState<ProjectStatusFilter>('');

  const [
    offset,
    setOffset,
  ] = useState(0);

  useEffect(() => {
    const timeout =
      window.setTimeout(() => {
        setSearchQuery(
          searchInput.trim(),
        );

        setOffset(0);
      }, 250);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [searchInput]);

  const projectsPath =
    pmQuery(
      `${PM_BASE}/projects`,
      {
        q:
          searchQuery ||
          undefined,

        status:
          status ||
          undefined,

        limit: PROJECT_LIMIT,
        offset,
      },
    );

  return (
    <section className="pm-page pm-project-directory">
      <header className="pm-topbar">
        <div className="pm-topbar__main">
          <h1 className="pm-topbar__title">
            Projects
          </h1>

          <Remote
            key={`overview-${revision}`}
            path={`${PM_BASE}/overview`}
            schema={OverviewSchema}
          >
            {(overview) => (
              <p className="pm-topbar__summary">
                <strong>
                  {
                    overview.tasks
                      .total
                  }
                </strong>{' '}
                {overview.tasks
                  .total === 1
                  ? 'task'
                  : 'tasks'}

                {' · '}

                <strong>
                  {
                    overview.tasks
                      .in_progress
                  }
                </strong>{' '}
                in progress

                {' · '}

                <span
                  className={
                    overview.tasks
                      .overdue > 0
                      ? 'pm-text-danger'
                      : undefined
                  }
                >
                  <strong>
                    {
                      overview.tasks
                        .overdue
                    }
                  </strong>{' '}
                  overdue
                </span>
              </p>
            )}
          </Remote>
        </div>

        <div className="pm-topbar__actions">
          <button
            type="button"
            className="secondary"
            onClick={onMyTasks}
          >
            My tasks
          </button>

          {canManage ? (
            <button
              type="button"
              className="primary"
              onClick={onCreate}
            >
              + New project
            </button>
          ) : null}
        </div>
      </header>

      <div className="pm-directory-filters">
        <label className="pm-directory-filters__search">
          <span className="pm-sr-only">
            Search projects
          </span>

          <input
            type="search"
            maxLength={200}
            placeholder="Search projects…"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(
                event.target.value,
              );
            }}
          />
        </label>

        <label>
          <span className="pm-sr-only">
            Filter by project status
          </span>

          <select
            value={status}
            onChange={(event) => {
              setStatus(
                event.target
                  .value as ProjectStatusFilter,
              );

              setOffset(0);
            }}
          >
            <option value="">
              All statuses
            </option>

            {projectStatuses.map(
              (
                projectStatus,
              ) => (
                <option
                  key={projectStatus}
                  value={projectStatus}
                >
                  {label(
                    projectStatus,
                  )}
                </option>
              ),
            )}
          </select>
        </label>
      </div>

      <Remote
        key={`${revision}:${projectsPath}`}
        path={projectsPath}
        schema={ProjectListSchema}
      >
        {(data) => (
          <>
            {data.projects.length >
            0 ? (
              <div className="pm-project-list">
                {data.projects.map(
                  (project) => (
                    <ProjectRow
                      key={
                        project.project_id
                      }
                      project={project}
                      onOpen={() => {
                        onOpen(
                          project.project_id,
                        );
                      }}
                    />
                  ),
                )}
              </div>
            ) : (
              <div className="pm-empty">
                <h2 className="pm-empty__title">
                  {searchQuery ||
                  status
                    ? 'No projects match'
                    : 'No projects yet'}
                </h2>

                <p className="pm-empty__text">
                  {searchQuery ||
                  status
                    ? 'Try a different search term or project status.'
                    : canManage
                      ? 'Create a client or internal project to organise work and track delivery.'
                      : 'No projects are currently available to you.'}
                </p>

                {canManage &&
                !searchQuery &&
                !status ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={onCreate}
                  >
                    + New project
                  </button>
                ) : null}
              </div>
            )}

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

function ProjectRow({
  project,
  onOpen,
}: {
  project: Project;
  onOpen: () => void;
}) {
  const dateText =
    projectDateRange(project);

  const originText =
    project.project_type ===
    'client'
      ? project.customer_name ??
        'Client project'
      : 'Internal project';

  return (
    <button
      type="button"
      className="pm-project-row"
      onClick={onOpen}
      title={`Open ${project.project_name}`}
    >
      <span className="pm-project-row__top">
        <span className="pm-project-row__name">
          {project.project_name}
        </span>

        <span
          className={
            `pm-status ` +
            `pm-status--${project.status}`
          }
        >
          {label(project.status)}
        </span>
      </span>

      <span className="pm-project-row__meta">
        <span>
          {originText}
        </span>

        <span
          className="pm-project-row__separator"
          aria-hidden="true"
        >
          ·
        </span>

        <span>
          {dateText}
        </span>

        {project.description ? (
          <>
            <span
              className="pm-project-row__separator"
              aria-hidden="true"
            >
              ·
            </span>

            <span className="pm-project-row__description">
              {
                project.description
              }
            </span>
          </>
        ) : null}
      </span>
    </button>
  );
}

function projectDateRange(
  project: Project,
) {
  if (
    !project.start_date &&
    !project.end_date
  ) {
    return 'No dates set';
  }

  if (
    project.start_date &&
    project.end_date
  ) {
    return (
      `${formatDate(
        project.start_date,
      )} – ` +
      formatDate(
        project.end_date,
      )
    );
  }

  if (project.start_date) {
    return `Starts ${formatDate(
      project.start_date,
    )}`;
  }

  return `Due ${formatDate(
    project.end_date as string,
  )}`;
}

function formatDate(
  value: string,
) {
  const date =
    new Date(
      `${value}T00:00:00`,
    );

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return value;
  }

  return new Intl.DateTimeFormat(
    'en-ZA',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  ).format(date);
}