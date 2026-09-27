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

type Load =
  | { kind: 'loading'; key: string }
  | { kind: 'error'; key: string; message: string }
  | {
      kind: 'ready';
      key: string;
      framework: Framework;
      requirements: Requirement[];
    };

async function loadAllRequirements(
  frameworkId: number,
  signal: AbortSignal,
) {
  const requirements: Requirement[] = [];
  let offset = 0;
  let total = 1;
  let framework: Framework | null = null;

  while (offset < total) {
    const page = await send(
      query(`${BASE}/requirements`, {
        framework_id: frameworkId,
        limit: 100,
        offset,
      }),
      RequirementListSchema,
      { signal },
    );

    framework = page.framework;
    requirements.push(...page.requirements);
    total = page.pagination.total;

    const nextOffset = page.pagination.offset + page.pagination.limit;

    if (nextOffset <= offset || page.requirements.length === 0) {
      break;
    }

    offset = nextOffset;
  }

  if (!framework) {
    throw new Error('The framework response was empty.');
  }

  return { framework, requirements };
}

function businessTodayIso() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function FrameworkDetail({
  frameworkId,
  permissions,
  onChange,
}: {
  frameworkId: number;
  permissions: string[];
  onChange?: () => void;
}) {
  const [state, setState] = useState<Load>({
    kind: 'loading',
    key: '',
  });
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [todayIso, setTodayIso] = useState('');

  const navigate = useNavigate();
  const requestKey = `${frameworkId}:${attempt}`;

  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await loadAllRequirements(
          frameworkId,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            key: requestKey,
            framework: data.framework,
            requirements: data.requirements,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            key: requestKey,
            message: messageOf(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [frameworkId, requestKey]);

  useEffect(() => {
    function updateToday() {
      setTodayIso(businessTodayIso());
    }

    updateToday();

    const timer = window.setInterval(updateToday, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  const visibleState: Load =
    state.key === requestKey
      ? state
      : { kind: 'loading', key: requestKey };

  function refresh() {
    setAdding(false);
    setAttempt((value) => value + 1);
    onChange?.();
  }

  if (visibleState.kind === 'loading') {
    return (
      <Panel title="Loading…">
        <SkeletonTable rows={6} columns={4} />
      </Panel>
    );
  }

  if (visibleState.kind === 'error') {
    return (
      <Panel>
        <EmptyState
          title="Could not load framework"
          description={visibleState.message}
          action={
            <Button
              variant="secondary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Retry
            </Button>
          }
        />
      </Panel>
    );
  }

  const { framework, requirements } = visibleState;
  const canAdd =
    canManage && framework.is_active && !adding;

  return (
    <>
      <Panel
        title={framework.framework_name}
        subtitle={framework.authority ?? 'No authority specified'}
        actions={
          <StatusDot
            tone={framework.is_active ? 'success' : 'neutral'}
          >
            {framework.is_active ? 'Active' : 'Inactive'}
          </StatusDot>
        }
      >
        <p className="compliance__body-text">
          {framework.description ?? 'No description provided.'}
        </p>
      </Panel>

      {adding && canManage && framework.is_active && (
        <ComplianceForm
          kind="requirement"
          frameworkId={frameworkId}
          onSaved={refresh}
          onCancel={() => setAdding(false)}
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
              onClick={() => setAdding(true)}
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
                  onClick={() => setAdding(true)}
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
            {requirements.map((requirement) => {
              const tone =
                requirement.latest_status === 'compliant'
                  ? 'success'
                  : requirement.latest_status ===
                      'partially_compliant'
                    ? 'warning'
                    : requirement.latest_status ===
                        'non_compliant'
                      ? 'danger'
                      : 'neutral';

              const label =
                requirement.latest_status === 'compliant'
                  ? 'Compliant'
                  : requirement.latest_status ===
                      'partially_compliant'
                    ? 'Partially compliant'
                    : requirement.latest_status ===
                        'non_compliant'
                      ? 'Non-compliant'
                      : 'Not assessed';

              const overdue =
                Boolean(todayIso) &&
                requirement.next_due_date !== null &&
                requirement.next_due_date < todayIso &&
                framework.is_active;

              return (
                <TableRow
                  key={requirement.requirement_id}
                  onClick={() =>
                    navigate(
                      `/compliance/frameworks/${frameworkId}/requirements/${requirement.requirement_id}`,
                    )
                  }
                  attention={overdue ? 'warning' : null}
                >
                  <TableCell>
                    <div className="compliance__cell-title">
                      {requirement.requirement_title}
                    </div>

                    {requirement.next_due_date && (
                      <div className="compliance__cell-meta">
                        Next due {formatDate(requirement.next_due_date)}
                      </div>
                    )}
                  </TableCell>

                  <TableCell>
                    <PriorityLabel priority={requirement.priority} />
                  </TableCell>

                  <TableCell muted>
                    {requirement.frequency ?? '—'}
                  </TableCell>

                  <TableCell>
                    <StatusDot tone={tone}>
                      {label}
                      {requirement.latest_score !== null
                        ? ` · ${requirement.latest_score}`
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
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}