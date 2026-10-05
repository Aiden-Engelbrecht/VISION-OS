import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  BASE,
  RequirementListSchema,
  messageOf,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Framework,
  Requirement,
} from '../../lib/complianceCompletionApi';

import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { StatusDot } from '../../components/ui/StatusDot';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonTable } from '../../components/ui/Skeleton';

import {
  Table,
  TableRow,
  TableCell,
} from '../../components/ui/Table';

import ComplianceForm from './ComplianceForm';
import { FrameworkEditForm } from './FrameworkEditForm';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      framework: Framework;
      requirements: Requirement[];
    };

export function FrameworkDetail({
  frameworkId,
  permissions,
  onChange,
}: {
  frameworkId: number;
  permissions: string[];
  onChange?: () => void;
}) {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<
    'view' | 'edit' | 'add-requirement'
  >('view');

  const navigate = useNavigate();

  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  useEffect(() => {
    const controller = new AbortController();

    send(
      query(`${BASE}/requirements`, {
        framework_id: frameworkId,
        limit: 100,
        offset: 0,
      }),
      RequirementListSchema,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            framework: data.framework,
            requirements: data.requirements,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: messageOf(error),
          });
        }
      });

    return () => controller.abort();
  }, [frameworkId, attempt]);

  function refresh() {
    setMode('view');
    setAttempt((v) => v + 1);
    onChange?.();
  }

  if (state.kind === 'loading') {
    return (
      <Panel title="Loading…">
        <SkeletonTable rows={6} columns={4} />
      </Panel>
    );
  }

  if (state.kind === 'error') {
    return (
      <Panel>
        <EmptyState
          title="Could not load framework"
          description={state.message}
          action={
            <Button
              variant="secondary"
              onClick={() => setAttempt((v) => v + 1)}
            >
              Retry
            </Button>
          }
        />
      </Panel>
    );
  }

  const { framework, requirements } = state;

  function openRequirement(id: number) {
    navigate(
      `/compliance/frameworks/${frameworkId}/requirements/${id}`,
    );
  }

  const canEdit = canManage && mode !== 'add-requirement';
  const canAdd =
    canManage &&
    framework.is_active &&
    mode !== 'edit' &&
    mode !== 'add-requirement';

  if (mode === 'edit' && canManage) {
    return (
      <FrameworkEditForm
        key={`${framework.framework_id}:${framework.revision}`}
        framework={framework}
        onSaved={refresh}
        onCancel={() => setMode('view')}
      />
    );
  }

  return (
    <>
      <Panel
        title={framework.framework_name}
        subtitle={framework.authority ?? 'No authority specified'}
        actions={
          <>
            <StatusDot
              tone={framework.is_active ? 'success' : 'neutral'}
            >
              {framework.is_active ? 'Active' : 'Inactive'}
            </StatusDot>

            {canEdit && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMode('edit')}
              >
                Edit
              </Button>
            )}
          </>
        }
      >
        <p className="compliance__body-text">
          {framework.description ?? 'No description provided.'}
        </p>

        {!framework.is_active && (
          <p className="compliance__notice">
            This framework is inactive. Its requirements remain
            readable but cannot be assessed or edited. Use Edit to
            reactivate it.
          </p>
        )}
      </Panel>

      {mode === 'add-requirement' &&
        canManage &&
        framework.is_active && (
          <ComplianceForm
            kind="requirement"
            frameworkId={frameworkId}
            onSaved={refresh}
            onCancel={() => setMode('view')}
          />
        )}

      <Panel
        title={`Requirements (${requirements.length})`}
        subtitle="Click a row to view its assessments and evidence."
        tight
        actions={
          canAdd ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setMode('add-requirement')}
            >
              Add requirement
            </Button>
          ) : null
        }
      >
        {requirements.length === 0 ? (
          <EmptyState
            title="No requirements yet"
            description={
              framework.is_active && canManage
                ? 'Add the first requirement to this framework.'
                : 'This framework has no requirements.'
            }
            action={
              canAdd ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setMode('add-requirement')}
                >
                  Add requirement
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table
            caption={`Requirements for ${framework.framework_name}`}
            columns={[
              { key: 'title', label: 'Requirement' },
              { key: 'priority', label: 'Priority', width: '110px' },
              {
                key: 'frequency',
                label: 'Frequency',
                width: '160px',
              },
              { key: 'status', label: 'Latest', width: '200px' },
            ]}
          >
            {requirements.map((r) => {
              const tone =
                r.latest_status === 'compliant'
                  ? 'success'
                  : r.latest_status === 'partially_compliant'
                    ? 'warning'
                    : r.latest_status === 'non_compliant'
                      ? 'danger'
                      : 'neutral';

              const label =
                r.latest_status === 'compliant'
                  ? 'Compliant'
                  : r.latest_status === 'partially_compliant'
                    ? 'Partially compliant'
                    : r.latest_status === 'non_compliant'
                      ? 'Non-compliant'
                      : 'Not assessed';

              const overdue =
                r.next_due_date !== null &&
                new Date(r.next_due_date) < new Date() &&
                framework.is_active;

              return (
                <TableRow
                  key={r.requirement_id}
                  onClick={() => openRequirement(r.requirement_id)}
                  attention={overdue ? 'warning' : null}
                >
                  <TableCell>
                    <div className="compliance__cell-title">
                      {r.requirement_title}
                    </div>
                    {r.next_due_date && (
                      <div className="compliance__cell-meta">
                        Next due {formatDate(r.next_due_date)}
                      </div>
                    )}
                  </TableCell>

                  <TableCell>
                    <PriorityLabel priority={r.priority} />
                  </TableCell>

                  <TableCell muted>
                    {r.frequency ?? '—'}
                  </TableCell>

                  <TableCell>
                    <StatusDot tone={tone}>
                      {label}
                      {r.latest_score !== null
                        ? ` · ${r.latest_score}`
                        : ''}
                    </StatusDot>
                  </TableCell>
                </TableRow>
              );
            })}
          </Table>
        )}
      </Panel>
    </>
  );
}

function PriorityLabel({
  priority,
}: {
  priority: Requirement['priority'];
}) {
  const tone =
    priority === 'critical'
      ? 'danger'
      : priority === 'high'
        ? 'warning'
        : priority === 'medium'
          ? 'info'
          : 'neutral';

  const label =
    priority === 'critical'
      ? 'Critical'
      : priority === 'high'
        ? 'High'
        : priority === 'medium'
          ? 'Medium'
          : 'Low';

  return <StatusDot tone={tone}>{label}</StatusDot>;
}

function formatDate(value: string) {
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}