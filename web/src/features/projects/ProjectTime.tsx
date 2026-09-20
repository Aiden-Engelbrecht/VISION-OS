import { useEffect, useState } from 'react';

import {
  duration,
  PM_BASE,
  pmQuery,
  pmRequest,
  TimeListSchema,
  TimeResultSchema,
} from '../../lib/projectsApi';
import type { TimeEntry } from '../../lib/projectsApi';

import {
  Filters,
  Pager,
  Remote,
  Stamp,
  WriteFeedback,
  WriteForm,
} from './ProjectShared';

import { useProjectWrite } from './useProjectWrite';

function Elapsed({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      {duration(
        (now - new Date(startedAt).getTime()) / 1000,
      )}
    </>
  );
}

function TimeCard({
  entry,
  permissions,
  currentUserId,
  onChanged,
}: {
  entry: TimeEntry;
  permissions: string[];
  currentUserId: number;
  onChanged: () => void;
}) {
  const write = useProjectWrite();

  const canWrite =
    permissions.includes('time.write') &&
    (
      permissions.includes('projects.manage') ||
      entry.user_id === currentUserId
    );

  const running =
    entry.end_time === null &&
    entry.voided_at === null;

  async function act(action: 'stop' | 'void') {
    await pmRequest(
      `${PM_BASE}/time-entries/${entry.time_entry_id}/${action}`,
      TimeResultSchema,
      {
        method: 'POST',
        body: {
          expected_revision: entry.revision,
        },
      },
    );

    onChanged();
  }

  return (
    <article className="pm-card">
      <div className="pm-heading">
        <h3>{entry.task_title}</h3>

        <span className="badge">
          {entry.voided_at
            ? 'Voided'
            : running
              ? 'Running'
              : 'Finished'}
        </span>
      </div>

      <p className="muted">
        {entry.project_name} · {entry.user_name}
      </p>

      <p>{entry.activity}</p>

      <p>
        <strong>
          {running ? (
            <Elapsed startedAt={entry.start_time} />
          ) : (
            duration(entry.duration_seconds)
          )}
        </strong>
      </p>

      <p className="muted">
        Started: <Stamp value={entry.start_time} />
        <br />
        Finished: <Stamp value={entry.end_time} />
      </p>

      <div className="pm-actions">
        {canWrite && running && (
          <button
            type="button"
            className="primary"
            disabled={write.busy || write.blocked}
            onClick={() => {
              void write.run(() => act('stop'));
            }}
          >
            {write.busy ? 'Stopping…' : 'Stop timer'}
          </button>
        )}

        {canWrite &&
          entry.end_time !== null &&
          entry.voided_at === null && (
            <button
              type="button"
              className="secondary"
              disabled={write.busy || write.blocked}
              onClick={() => {
                const confirmed = window.confirm(
                  'Void this time entry? Its history will be retained.',
                );

                if (confirmed) {
                  void write.run(() => act('void'));
                }
              }}
            >
              Void entry
            </button>
          )}
      </div>

      <WriteFeedback
        write={write}
        onReload={onChanged}
      />
    </article>
  );
}

export function RunningTimer({
  revision,
  currentUserId,
  permissions,
  onChanged,
}: {
  revision: number;
  currentUserId: number;
  permissions: string[];
  onChanged: () => void;
}) {
  if (!permissions.includes('time.read')) {
    return null;
  }

  return (
    <Remote
      key={revision}
      path={pmQuery(`${PM_BASE}/time-entries`, {
        state: 'running',
        user_id: currentUserId,
        limit: 1,
      })}
      schema={TimeListSchema}
    >
      {(data) => {
        const entry = data.entries[0];

        if (!entry) return null;

        return (
          <aside
            className="pm-running"
            aria-label="Your running timer"
          >
            <TimeCard
              entry={entry}
              permissions={permissions}
              currentUserId={currentUserId}
              onChanged={onChanged}
            />
          </aside>
        );
      }}
    </Remote>
  );
}

export function TimePanel({
  taskId,
  revision,
  currentUserId,
  permissions,
  onChanged,
}: {
  taskId?: number;
  revision: number;
  currentUserId: number;
  permissions: string[];
  onChanged: () => void;
}) {
  const [filters, setFilters] = useState<
    Record<string, string>
  >({});

  const [offset, setOffset] = useState(0);

  if (!permissions.includes('time.read')) {
    return (
      <p className="muted">
        You do not have access to time history.
      </p>
    );
  }

  return (
    <section>
      <div className="pm-heading">
        <h2>Time history</h2>

        <button
          type="button"
          className="secondary"
          onClick={onChanged}
        >
          Refresh
        </button>
      </div>

      <p className="muted">
        {permissions.includes('projects.manage')
          ? 'Business time entries.'
          : 'Your own time entries.'}
        {' '}
        Voiding retains the record and removes it from
        valid-time totals.
      </p>

      <Filters
        fields={[
          {
            name: 'state',
            label: 'Entry state',
            options: [
              'valid',
              'running',
              'finished',
              'voided',
            ],
          },
          ...(permissions.includes('projects.manage')
            ? [
                {
                  name: 'user_id',
                  label: 'Member ID',
                  type: 'number' as const,
                },
              ]
            : []),
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
        }}
      />

      <Remote
        key={revision}
        path={pmQuery(`${PM_BASE}/time-entries`, {
          ...filters,
          task_id: taskId,
          limit: 10,
          offset,
        })}
        schema={TimeListSchema}
      >
        {(data) => (
          <>
            {data.entries.length === 0 && (
              <p className="pm-panel">
                No time entries match these filters.
              </p>
            )}

            <div className="pm-grid">
              {data.entries.map((entry) => (
                <TimeCard
                  key={`${entry.time_entry_id}:${entry.revision}`}
                  entry={entry}
                  currentUserId={currentUserId}
                  permissions={permissions}
                  onChanged={onChanged}
                />
              ))}
            </div>

            <Pager
              pagination={data.pagination}
              onChange={setOffset}
            />
          </>
        )}
      </Remote>
    </section>
  );
}

export function TimeEditor({
  taskId,
  mode,
  onSaved,
  onClose,
  onReload,
}: {
  taskId: number;
  mode: 'timer' | 'manual';
  onSaved: () => void;
  onClose: () => void;
  onReload: () => void;
}) {
  return (
    <WriteForm
      title={
        mode === 'timer'
          ? 'Start timer'
          : 'Record manual time'
      }
      path={
        mode === 'timer'
          ? `${PM_BASE}/timers/start`
          : `${PM_BASE}/time-entries`
      }
      method="POST"
      schema={TimeResultSchema}
      fixed={{
        task_id: taskId,
      }}
      fields={[
        {
          name: 'activity',
          label: 'Activity',
          type: 'textarea',
          required: true,
          maxLength: 2000,
        },
        ...(mode === 'manual'
          ? [
              {
                name: 'start_time',
                label: 'Start time',
                type: 'datetime-local' as const,
                required: true,
              },
              {
                name: 'end_time',
                label: 'End time',
                type: 'datetime-local' as const,
                required: true,
              },
            ]
          : []),
      ]}
      extra={
        <p className="muted">
          {mode === 'manual'
            ? 'Enter times in your device’s local time zone. Each manual entry must be positive, no longer than 24 hours, and must not overlap your other valid entries.'
            : 'Only one timer can run for your account. Starting this task again returns its existing running timer.'}
        </p>
      }
      onSaved={onSaved}
      onClose={onClose}
      onReload={onReload}
    />
  );
}