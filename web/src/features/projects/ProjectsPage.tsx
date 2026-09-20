import { useState } from 'react';

import {
  duration,
  OverviewSchema,
  PM_BASE,
  pmQuery,
  ProjectDetailSchema,
  ProjectListSchema,
  projectClosed,
  projectStatuses,
  label,
} from '../../lib/projectsApi';
import type { Project } from '../../lib/projectsApi';

import { ProjectEditor, TaskEditor } from './ProjectEditors';
import ProjectAudit from './ProjectAudit';
import { RunningTimer, TimePanel } from './ProjectTime';
import TaskCollection from './TaskViews';
import TaskDetail from './TaskDetail';
import {
  Filters,
  Pager,
  Remote,
  Stats,
} from './ProjectShared';

import './projects.css';

type CommonProps = {
  revision: number;
  permissions: string[];
  currentUserId: number;
  onChanged: () => void;
};

function Overview({
  revision,
}: {
  revision: number;
}) {
  return (
    <Remote
      key={revision}
      path={`${PM_BASE}/overview`}
      schema={OverviewSchema}
    >
      {(data) => (
        <section>
          <div className="pm-hero">
            <p className="eyebrow">VISION-OS · PROJECTS</p>
            <h1>Your work, clearly organised.</h1>
            <p>
              {data.task_scope === 'business'
                ? 'Business task overview'
                : 'Your assigned task overview'}
              {' '}· {data.as_of_date}
            </p>
          </div>

          <Stats values={data.tasks} />

          <div className="pm-panel">
            <h2>Recorded time</h2>
            <p className="pm-large">
              {duration(data.finished_time_seconds)}
            </p>
            <p className="muted">
              {data.time_scope === 'business_history'
                ? 'Finished business time entries'
                : 'Your finished time entries'}
              , excluding voided entries. This historical total includes
              archived projects.
            </p>
          </div>

          <p className="muted">
            Task counts exclude archived projects. Deadline calculations use
            {' '}{data.timezone}.
          </p>
        </section>
      )}
    </Remote>
  );
}

function ProjectDirectory({
  revision,
  permissions,
  onChanged,
  onOpen,
}: CommonProps & {
  onOpen: (id: number) => void;
}) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<{ project?: Project } | null>(null);

  const manager = permissions.includes('projects.manage');

  function refresh() {
    setEditor(null);
    onChanged();
  }

  return (
    <section>
      <div className="pm-heading">
        <div>
          <h1>Projects</h1>
          <p className="muted">
            {manager
              ? 'Plan projects, assign work and track delivery.'
              : 'Projects containing your assigned tasks.'}
          </p>
        </div>

        {manager && (
          <button type="button" className="primary" onClick={() => setEditor({})}>
            Create project
          </button>
        )}
      </div>

      <Filters
        fields={[
          { name: 'q', label: 'Search projects' },
          { name: 'status', label: 'Project status', options: projectStatuses },
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
        }}
      />

      <p className="muted">
        The default list excludes archived projects.
        Select Archived to find them.
      </p>

      <Remote
        key={revision}
        path={pmQuery(`${PM_BASE}/projects`, {
          ...filters,
          limit: 12,
          offset,
        })}
        schema={ProjectListSchema}
      >
        {(data) => (
          <>
            {data.projects.length === 0 && (
              <p className="pm-panel">No projects match these filters.</p>
            )}

            <div className="pm-grid">
              {data.projects.map((project) => (
                <article className="pm-card" key={project.project_id}>
                  <span className="badge">{label(project.status)}</span>
                  <h2>{project.project_name}</h2>
                  <p>{project.description || 'No description.'}</p>
                  <p className="muted">
                    {project.start_date || 'No start date'}
                    {' → '}
                    {project.end_date || 'No end date'}
                  </p>

                  <div className="pm-actions">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => onOpen(project.project_id)}
                    >
                      Open project
                    </button>

                    {manager && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setEditor({ project })}
                      >
                        Edit / archive
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            <Pager pagination={data.pagination} onChange={setOffset} />
          </>
        )}
      </Remote>

      {editor && (
        <ProjectEditor
          project={editor.project}
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}
    </section>
  );
}

function ProjectHeader({
  project,
  summary,
  summaryScope,
  permissions,
  onChanged,
}: {
  project: Project;
  summary: {
    total: number;
    done: number;
    cancelled: number;
    open: number;
    blocked: number;
    overdue: number;
  };
  summaryScope: string;
  permissions: string[];
  onChanged: () => void;
}) {
  const [editor, setEditor] = useState<'project' | 'task' | null>(null);

  const manager = permissions.includes('projects.manage');
  const denominator = summary.total - summary.cancelled;
  const percent = denominator > 0
    ? Math.round((summary.done / denominator) * 100)
    : null;

  function refresh() {
    setEditor(null);
    onChanged();
  }

  return (
    <>
      <section className="pm-panel">
        <div className="pm-heading">
          <div>
            <span className="badge">{label(project.status)}</span>
            <h1>{project.project_name}</h1>
          </div>

          <div className="pm-actions">
            {manager && (
              <button type="button" className="secondary" onClick={() => setEditor('project')}>
                Edit project
              </button>
            )}

            {manager && !projectClosed(project.status) && (
              <button type="button" className="primary" onClick={() => setEditor('task')}>
                Create task
              </button>
            )}
          </div>
        </div>

        <p className="pm-description">{project.description || 'No description.'}</p>

        <p className="muted">
          {project.start_date || 'No start date'}
          {' → '}
          {project.end_date || 'No end date'}
        </p>

        {manager && project.budget !== undefined && (
          <p>
            Budget: {project.budget === null
              ? 'Not set'
              : project.budget.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
          </p>
        )}

        <p>
          <strong>{percent === null ? 'No measurable progress yet' : `${percent}% complete`}</strong>
          {' '}— done tasks divided by non-cancelled tasks.
        </p>

        {percent !== null && (
          <progress value={percent} max={100} aria-label="Project task completion" />
        )}

        <p className="muted">
          {summaryScope === 'assigned_tasks'
            ? 'These counts include only your assigned tasks.'
            : 'These counts include all tasks in this project.'}
        </p>

        <Stats values={summary} />
      </section>

      {editor === 'project' && (
        <ProjectEditor
          project={project}
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}

      {editor === 'task' && (
        <TaskEditor
          projectId={project.project_id}
          permissions={permissions}
          onSaved={refresh}
          onClose={() => setEditor(null)}
          onReload={refresh}
        />
      )}
    </>
  );
}

function ProjectScreen({
  projectId,
  revision,
  permissions,
  currentUserId,
  onChanged,
  onBack,
  onTask,
}: CommonProps & {
  projectId: number;
  onBack: () => void;
  onTask: (id: number) => void;
}) {
  return (
    <>
      <div className="pm-heading">
        <button type="button" className="secondary" onClick={onBack}>
          Back to projects
        </button>
      </div>

      <Remote
        key={revision}
        path={`${PM_BASE}/projects/${projectId}`}
        schema={ProjectDetailSchema}
      >
        {(data) => (
          <ProjectHeader
            project={data.project}
            summary={data.summary}
            summaryScope={data.summary_scope}
            permissions={permissions}
            onChanged={onChanged}
          />
        )}
      </Remote>

      <TaskCollection
        projectId={projectId}
        revision={revision}
        permissions={permissions}
        currentUserId={currentUserId}
        onChanged={onChanged}
        onOpen={onTask}
      />
    </>
  );
}

type Tab = 'overview' | 'projects' | 'my_tasks' | 'time' | 'audit';

export default function ProjectsPage({
  businessId,
  currentUserId,
  permissions,
}: {
  businessId: number;
  currentUserId: number;
  permissions: string[];
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [projectId, setProjectId] = useState<number | null>(null);
  const [taskId, setTaskId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);

  function refresh() {
    setRevision((value) => value + 1);
  }

  function navigate(next: Tab) {
    setTab(next);
    setProjectId(null);
    setTaskId(null);
  }

  if (!permissions.includes('projects.read')) {
    return (
      <section className="panel">
        <h1>Projects access unavailable</h1>
        <p>You do not have permission to view projects.</p>
      </section>
    );
  }

  const tabs: Array<{ value: Tab; title: string; allowed: boolean }> = [
    { value: 'overview', title: 'Overview', allowed: true },
    { value: 'projects', title: 'Projects', allowed: true },
    { value: 'my_tasks', title: 'My tasks', allowed: true },
    { value: 'time', title: 'Time history', allowed: permissions.includes('time.read') },
    { value: 'audit', title: 'Project audit', allowed: permissions.includes('audit.read') },
  ];

  const common = {
    revision,
    permissions,
    currentUserId,
    onChanged: refresh,
  };

  return (
    <div className="pm" data-business-id={businessId}>
      <div className="pm-heading">
        <nav className="pm-tabs" aria-label="Projects workspace">
          {tabs.filter((item) => item.allowed).map((item) => (
            <button
              key={item.value}
              type="button"
              className={tab === item.value ? 'primary' : 'secondary'}
              aria-pressed={tab === item.value}
              onClick={() => navigate(item.value)}
            >
              {item.title}
            </button>
          ))}
        </nav>

        <button type="button" className="secondary" onClick={refresh}>
          Refresh workspace
        </button>
      </div>

      <RunningTimer {...common} />

      {taskId !== null ? (
        <TaskDetail
          key={taskId}
          taskId={taskId}
          {...common}
          onBack={() => {
            setTaskId(null);
            refresh();
          }}
        />
      ) : projectId !== null ? (
        <ProjectScreen
          key={projectId}
          projectId={projectId}
          {...common}
          onTask={setTaskId}
          onBack={() => setProjectId(null)}
        />
      ) : tab === 'overview' ? (
        <Overview revision={revision} />
      ) : tab === 'projects' ? (
        <ProjectDirectory
          {...common}
          onOpen={setProjectId}
        />
      ) : tab === 'my_tasks' ? (
        <TaskCollection
          assignedUserId={currentUserId}
          {...common}
          onOpen={setTaskId}
        />
      ) : tab === 'time' && permissions.includes('time.read') ? (
        <TimePanel {...common} />
      ) : tab === 'audit' && permissions.includes('audit.read') ? (
        <ProjectAudit revision={revision} onChanged={refresh} />
      ) : (
        <p className="pm-panel">This section is unavailable.</p>
      )}
    </div>
  );
}