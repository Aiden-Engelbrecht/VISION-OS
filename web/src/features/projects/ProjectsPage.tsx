import { useState } from 'react';

import { ProjectEditor } from './ProjectEditors';
import ProjectAudit from './ProjectAudit';
import ProjectDetail from './ProjectDetail';
import ProjectsDirectory from './ProjectsDirectory';
import { RunningTimer } from './ProjectTime';
import TaskDrawer from './TaskDrawer';
import TaskCollection from './TaskViews';

import './projects.css';

type ProjectsScreen = 'directory' | 'my_tasks' | 'audit';

type ProjectsPageProps = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

export default function ProjectsPage({
  businessId,
  currentUserId,
  permissions,
}: ProjectsPageProps) {
  const [screen, setScreen] =
    useState<ProjectsScreen>('directory');

  const [projectId, setProjectId] =
    useState<number | null>(null);

  const [taskId, setTaskId] =
    useState<number | null>(null);

  const [creatingProject, setCreatingProject] =
    useState(false);

  const [revision, setRevision] = useState(0);

  const canView = permissions.includes('projects.read');
  const canManage = permissions.includes('projects.manage');

  function refresh(): void {
    setRevision((currentRevision) => currentRevision + 1);
  }

  function openDirectory(): void {
    setScreen('directory');
    setProjectId(null);
    setTaskId(null);
  }

  function openProject(nextProjectId: number): void {
    setProjectId(nextProjectId);
    setTaskId(null);
    setScreen('directory');
  }

  function openMyTasks(): void {
    setProjectId(null);
    setTaskId(null);
    setScreen('my_tasks');
  }

  function openAudit(): void {
    if (!permissions.includes('audit.read')) {
      return;
    }

    setTaskId(null);
    setScreen('audit');
  }

  function closeAudit(): void {
    setScreen('directory');
  }

  function openCreateProject(): void {
    if (!canManage) {
      return;
    }

    setCreatingProject(true);
  }

  function handleProjectCreated(): void {
    setCreatingProject(false);
    refresh();
  }

  function handleTaskChanged(): void {
    refresh();
  }

  function closeTaskDrawer(): void {
    setTaskId(null);
  }

  if (!canView) {
    return (
      <section
        className="pm pm-page"
        data-business-id={businessId}
      >
        <div className="pm-empty-state">
          <h1>Projects unavailable</h1>

          <p>
            Your account does not have permission to view project
            information.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="pm pm-page"
      data-business-id={businessId}
    >
      {screen === 'audit' ? (
        <div className="pm-screen">
          <div className="pm-screen-toolbar">
            <button
              className="pm-link-button"
              type="button"
              onClick={closeAudit}
            >
              {projectId !== null
                ? '← Back to project'
                : '← Back to projects'}
            </button>
          </div>

          {permissions.includes('audit.read') ? (
            <ProjectAudit
              revision={revision}
              onChanged={refresh}
            />
          ) : (
            <div className="pm-empty-state">
              <h2>Audit history unavailable</h2>
              <p>
                Your account does not have permission to view the
                project audit history.
              </p>
            </div>
          )}
        </div>
      ) : screen === 'my_tasks' ? (
        <div className="pm-screen">
          <header className="pm-section-header">
            <div>
              <button
                className="pm-link-button"
                type="button"
                onClick={openDirectory}
              >
                ← Back to projects
              </button>

              <p className="pm-eyebrow">Your workload</p>

              <h1>My tasks</h1>

              <p className="pm-section-description">
                View the tasks assigned to you across every active
                project.
              </p>
            </div>
          </header>

          <TaskCollection
            revision={revision}
            permissions={permissions}
            currentUserId={currentUserId}
            assignedUserId={currentUserId}
            onOpen={setTaskId}
            onChanged={refresh}
          />
        </div>
      ) : projectId !== null ? (
        <ProjectDetail
          projectId={projectId}
          revision={revision}
          permissions={permissions}
          currentUserId={currentUserId}
          onBack={openDirectory}
          onOpenTask={setTaskId}
          onOpenAudit={openAudit}
          onChanged={refresh}
        />
      ) : (
        <ProjectsDirectory
          revision={revision}
          canManage={canManage}
          onOpen={openProject}
          onCreate={openCreateProject}
          onMyTasks={openMyTasks}
        />
      )}

      <RunningTimer
        revision={revision}
        permissions={permissions}
        currentUserId={currentUserId}
        onChanged={refresh}
      />

      {creatingProject ? (
        <ProjectEditor
          onSaved={handleProjectCreated}
          onClose={() => setCreatingProject(false)}
          onReload={refresh}
        />
      ) : null}

      {taskId !== null ? (
        <TaskDrawer
          taskId={taskId}
          revision={revision}
          permissions={permissions}
          currentUserId={currentUserId}
          onClose={closeTaskDrawer}
          onChanged={handleTaskChanged}
        />
      ) : null}
    </section>
  );
}