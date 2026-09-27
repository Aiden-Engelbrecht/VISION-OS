import { useEffect, useState } from 'react';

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

import { Drawer } from '../../components/ui/Drawer';
import { StatusDot } from '../../components/ui/StatusDot';
import { Panel } from '../../components/ui/Panel';
import { Skeleton } from '../../components/ui/Skeleton';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';

import AssessmentPanel from '../compliance/AssessmentPanel';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      framework: Framework;
      requirement: Requirement;
    };

export function RequirementDrawer({
  frameworkId,
  requirementId,
  permissions,
  onClose,
}: {
  frameworkId: number;
  requirementId: number;
  permissions: string[];
  onClose: () => void;
}) {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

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
        if (controller.signal.aborted) return;

        const requirement = data.requirements.find(
          (r) => r.requirement_id === requirementId,
        );

        if (!requirement) {
          setState({
            kind: 'error',
            message: 'This requirement is no longer available.',
          });
          return;
        }

        setState({
          kind: 'ready',
          framework: data.framework,
          requirement,
        });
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
  }, [frameworkId, requirementId, attempt]);

  const title =
    state.kind === 'ready'
      ? state.requirement.requirement_title
      : 'Requirement';

  const subtitle =
    state.kind === 'ready'
      ? state.framework.framework_name
      : undefined;

  return (
    <Drawer
      open
      title={title}
      subtitle={subtitle}
      onClose={onClose}
    >
      {state.kind === 'loading' && (
        <div className="compliance__drawer-loading">
          <Skeleton width="50%" height={14} />
          <Skeleton width="80%" height={14} />
          <Skeleton width="30%" height={14} />
        </div>
      )}

      {state.kind === 'error' && (
        <div className="compliance__drawer-error">
          <EmptyState
            title="Could not load requirement"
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
        </div>
      )}

      {state.kind === 'ready' && (
        <div className="compliance__drawer-body">
          <section className="compliance__drawer-meta">
            <MetaRow label="Priority">
              <StatusDot
                tone={
                  state.requirement.priority === 'critical'
                    ? 'danger'
                    : state.requirement.priority === 'high'
                      ? 'warning'
                      : state.requirement.priority === 'medium'
                        ? 'info'
                        : 'neutral'
                }
              >
                {capitalize(state.requirement.priority)}
              </StatusDot>
            </MetaRow>

            <MetaRow label="Frequency">
              {state.requirement.frequency ?? '—'}
            </MetaRow>

            <MetaRow label="Next due">
              {state.requirement.next_due_date ?? '—'}
            </MetaRow>

            {state.requirement.latest_status && (
              <MetaRow label="Latest assessment">
                <StatusDot
                  tone={
                    state.requirement.latest_status === 'compliant'
                      ? 'success'
                      : state.requirement.latest_status ===
                          'partially_compliant'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {labelStatus(state.requirement.latest_status)}
                  {state.requirement.latest_score !== null
                    ? ` · ${state.requirement.latest_score}`
                    : ''}
                </StatusDot>
              </MetaRow>
            )}
          </section>

          {state.requirement.description && (
            <section className="compliance__drawer-description">
              <span className="kicker">Description</span>
              <p>{state.requirement.description}</p>
            </section>
          )}

          <Panel
            title="Assessments and evidence"
            subtitle="Record assessments and manage supporting documents."
          >
            <AssessmentPanel
              requirementId={state.requirement.requirement_id}
              requirementTitle={state.requirement.requirement_title}
              permissions={permissions}
              frameworkActive={state.framework.is_active}
              onClose={onClose}
            />
          </Panel>
        </div>
      )}
    </Drawer>
  );
}

function MetaRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="compliance__meta-row">
      <span className="kicker">{label}</span>
      <div className="compliance__meta-value">{children}</div>
    </div>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function labelStatus(value: string) {
  switch (value) {
    case 'compliant':
      return 'Compliant';
    case 'partially_compliant':
      return 'Partially compliant';
    case 'non_compliant':
      return 'Non-compliant';
    default:
      return value;
  }
}