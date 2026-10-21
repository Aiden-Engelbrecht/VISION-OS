import {
  useEffect,
  useState,
} from 'react';

import {
  useNavigate,
} from 'react-router-dom';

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

import {
  Panel,
} from '../../components/ui/Panel';

import {
  Button,
} from '../../components/ui/Button';

import {
  StatusDot,
} from '../../components/ui/StatusDot';

import {
  EmptyState,
} from '../../components/ui/EmptyState';

import {
  SkeletonTable,
} from '../../components/ui/Skeleton';

import {
  Table,
  TableRow,
  TableCell,
} from '../../components/ui/Table';

import ComplianceForm from './ComplianceForm';

import {
  FrameworkEditForm,
} from './FrameworkEditForm';

type Load =
  | {
      kind: 'loading';
    }
  | {
      kind: 'error';
      message: string;
    }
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
  const [state, setState] =
    useState<Load>({
      kind: 'loading',
    });

  const [attempt, setAttempt] =
    useState(0);

  const [mode, setMode] = useState<
    'view' |
    'edit' |
    'add-requirement'
  >('view');

  const navigate = useNavigate();

  const canManage =
    permissions.includes(
      'compliance.frameworks.manage',
    );

  useEffect(() => {
    const controller =
      new AbortController();

    send(
      query(`${BASE}/requirements`, {
        framework_id: frameworkId,
        limit: 100,
        offset: 0,
      }),
      RequirementListSchema,
      {
        signal: controller.signal,
      },
    )
      .then((data) => {
        if (
          !controller.signal.aborted
        ) {
          setState({
            kind: 'ready',
            framework: data.framework,
            requirements:
              data.requirements,
          });
        }
      })
      .catch((error: unknown) => {
        if (
          !controller.signal.aborted
        ) {
          setState({
            kind: 'error',
            message: messageOf(error),
          });
        }
      });

    return () => {
      controller.abort();
    };
  }, [
    frameworkId,
    attempt,
  ]);

  function refresh() {
    setMode('view');
    setAttempt((value) => value + 1);
    onChange?.();
  }

  if (state.kind === 'loading') {
    return (
      <Panel title="Loading…">
        <SkeletonTable
          rows={6}
          columns={4}
        />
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
              onClick={() =>
                setAttempt(
                  (value) =>
                    value + 1,
                )
              }
            >
              Retry
            </Button>
          }
        />
      </Panel>
    );
  }

  const {
    framework,
    requirements,
  } = state;

  const isAdoptedFramework =
    framework.template_version_id !==
    null;

  function openRequirement(
    requirementId: number,
  ) {
    navigate(
      `/compliance/frameworks/${frameworkId}/requirements/${requirementId}`,
    );
  }

  const canEdit =
    canManage &&
    !isAdoptedFramework &&
    mode !== 'add-requirement';

  const canAdd =
    canManage &&
    !isAdoptedFramework &&
    framework.is_active &&
    mode !== 'edit' &&
    mode !== 'add-requirement';

  if (
    mode === 'edit' &&
    canEdit
  ) {
    return (
      <FrameworkEditForm
        key={
          `${framework.framework_id}:` +
          framework.revision
        }
        framework={framework}
        onSaved={refresh}
        onCancel={() =>
          setMode('view')
        }
      />
    );
  }

  return (
    <>
      <Panel
        title={
          framework.framework_name
        }
        subtitle={
          framework.authority ??
          'No authority specified'
        }
        actions={
          <>
            <StatusDot
              tone={
                framework.is_active
                  ? 'success'
                  : 'neutral'
              }
            >
              {framework.is_active
                ? 'Active'
                : 'Inactive'}
            </StatusDot>

            {isAdoptedFramework ? (
              <StatusDot tone="info">
                Source framework
              </StatusDot>
            ) : null}

            {canEdit ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setMode('edit')
                }
              >
                Edit
              </Button>
            ) : null}
          </>
        }
      >
        <p className="compliance__body-text">
          {framework.description ??
            'No description provided.'}
        </p>

        {isAdoptedFramework ? (
          <p className="compliance__notice">
            This framework was
            adopted from the reviewed
            VISION-OS catalogue. Its
            framework details and
            official requirement list
            are read-only. Create a
            custom framework for
            additional internal
            requirements.
          </p>
        ) : null}

        {!framework.is_active ? (
          <p className="compliance__notice">
            This framework is inactive.
            Its requirements remain
            readable but cannot be
            assessed or edited.
          </p>
        ) : null}
      </Panel>

      {mode === 'add-requirement' &&
      canAdd ? (
        <ComplianceForm
          kind="requirement"
          frameworkId={frameworkId}
          onSaved={refresh}
          onCancel={() =>
            setMode('view')
          }
        />
      ) : null}

      <Panel
        title={
          `Requirements ` +
          `(${requirements.length})`
        }
        subtitle={
          isAdoptedFramework
            ? 'Official requirements copied from the reviewed source framework.'
            : 'Click a row to view its assessments and evidence.'
        }
        tight
        actions={
          canAdd ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                setMode(
                  'add-requirement',
                )
              }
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
              canAdd
                ? 'Add the first requirement to this custom framework.'
                : isAdoptedFramework
                  ? 'No source requirements are available for this framework.'
                  : 'This framework has no requirements.'
            }
            action={
              canAdd ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    setMode(
                      'add-requirement',
                    )
                  }
                >
                  Add requirement
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table
            caption={
              `Requirements for ` +
              framework.framework_name
            }
            columns={[
              {
                key: 'title',
                label: 'Requirement',
              },
              {
                key: 'priority',
                label: 'Priority',
                width: '110px',
              },
              {
                key: 'frequency',
                label: 'Frequency',
                width: '160px',
              },
              {
                key: 'status',
                label: 'Latest',
                width: '200px',
              },
            ]}
          >
            {requirements.map(
              (requirement) => {
                const tone =
                  requirement.latest_status ===
                  'compliant'
                    ? 'success'
                    : requirement.latest_status ===
                        'partially_compliant'
                      ? 'warning'
                      : requirement.latest_status ===
                          'non_compliant'
                        ? 'danger'
                        : 'neutral';

                const label =
                  requirement.latest_status ===
                  'compliant'
                    ? 'Compliant'
                    : requirement.latest_status ===
                        'partially_compliant'
                      ? 'Partially compliant'
                      : requirement.latest_status ===
                          'non_compliant'
                        ? 'Non-compliant'
                        : 'Not assessed';

                const overdue =
                  requirement.next_due_date !==
                    null &&
                  new Date(
                    requirement.next_due_date,
                  ) < new Date() &&
                  framework.is_active;

                return (
                  <TableRow
                    key={
                      requirement.requirement_id
                    }
                    onClick={() =>
                      openRequirement(
                        requirement.requirement_id,
                      )
                    }
                    attention={
                      overdue
                        ? 'warning'
                        : null
                    }
                  >
                    <TableCell>
                      <div className="compliance__cell-title">
                        {
                          requirement.requirement_title
                        }
                      </div>

                      {requirement.next_due_date ? (
                        <div className="compliance__cell-meta">
                          Next due{' '}
                          {formatDate(
                            requirement.next_due_date,
                          )}
                        </div>
                      ) : null}
                    </TableCell>

                    <TableCell>
                      <PriorityLabel
                        priority={
                          requirement.priority
                        }
                      />
                    </TableCell>

                    <TableCell muted>
                      {requirement.frequency ??
                        '—'}
                    </TableCell>

                    <TableCell>
                      <StatusDot tone={tone}>
                        {label}
                        {requirement.latest_score !==
                        null
                          ? ` · ${requirement.latest_score}`
                          : ''}
                      </StatusDot>
                    </TableCell>
                  </TableRow>
                );
              },
            )}
          </Table>
        )}
      </Panel>
    </>
  );
}

function PriorityLabel({
  priority,
}: {
  priority:
    Requirement['priority'];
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

  return (
    <StatusDot tone={tone}>
      {label}
    </StatusDot>
  );
}

function formatDate(
  value: string,
) {
  const [
    year,
    month,
    day,
  ] = value.split('-');

  return `${day}/${month}/${year}`;
}