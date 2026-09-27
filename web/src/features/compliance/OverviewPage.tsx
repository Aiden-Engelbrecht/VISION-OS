import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import {
  BASE,
  OverviewSchema,
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Overview,
} from '../../lib/complianceCompletionApi';

import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';


type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: Overview };

export function OverviewPage() {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    send(`${BASE}/overview`, OverviewSchema, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', data });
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
  }, [attempt]);

  if (state.kind === 'loading') {
    return (
      <div className="compliance__kpi-row">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="compliance__kpi" key={index}>
            <Skeleton width="40%" height={11} />
            <Skeleton width="60%" height={28} radius={6} />
            <Skeleton width="70%" height={12} />
          </div>
        ))}
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <Panel>
        <EmptyState
          title="Could not load overview"
          description={state.message}
          action={
            <Button
              variant="secondary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </Button>
          }
        />
      </Panel>
    );
  }

  const { data } = state;
  const summary = data.assessment_summary;

  const score =
    summary.internal_average_score === null
      ? '—'
      : `${Math.round(summary.internal_average_score)}`;

  const assessed = `${summary.assessed} of ${summary.requirements}`;

  const overdueLabel =
    summary.overdue_requirements === 0
      ? 'No overdue reviews'
      : `${summary.overdue_requirements} overdue`;

  const upcomingLabel =
    summary.upcoming_requirements === 0
      ? 'None upcoming'
      : `${summary.upcoming_requirements} upcoming`;

  return (
    <div className="compliance__stack">
      <div className="compliance__kpi-row">
        <div className="compliance__kpi">
          <span className="kicker">Compliance score</span>
          <span className="compliance__kpi-value">{score}</span>
          <span className="compliance__kpi-meta">
            {summary.assessed === 0
              ? 'Not assessed yet'
              : 'Internal average'}
          </span>
        </div>

        <div className="compliance__kpi">
          <span className="kicker">Requirements</span>
          <span className="compliance__kpi-value">{assessed}</span>
          <span className="compliance__kpi-meta">
            {summary.not_assessed === 0
              ? 'All assessed'
              : `${summary.not_assessed} not assessed`}
          </span>
        </div>

        <div
          className={
            summary.overdue_requirements > 0
              ? 'compliance__kpi compliance__kpi--warning'
              : 'compliance__kpi'
          }
        >
          <span className="kicker">Reviews</span>
          <span className="compliance__kpi-value">
            {summary.overdue_requirements}
          </span>
          <span className="compliance__kpi-meta">
            {overdueLabel} · {upcomingLabel}
          </span>
        </div>

        <div
          className={
            data.open_actions > 0
              ? 'compliance__kpi compliance__kpi--info'
              : 'compliance__kpi'
          }
        >
          <span className="kicker">Corrective actions</span>
          <span className="compliance__kpi-value">
            {data.open_actions}
          </span>
          <span className="compliance__kpi-meta">
            {data.open_actions === 0
              ? 'None open'
              : 'Awaiting completion'}
          </span>
        </div>
      </div>

      <Panel
        title="Assessment breakdown"
        subtitle="Latest assessment per requirement, active frameworks only."
      >
        <div className="compliance__breakdown">
          <StatusRow
            label="Compliant"
            value={summary.compliant}
            total={summary.requirements}
            tone="success"
          />
          <StatusRow
            label="Partially compliant"
            value={summary.partially_compliant}
            total={summary.requirements}
            tone="warning"
          />
          <StatusRow
            label="Non-compliant"
            value={summary.non_compliant}
            total={summary.requirements}
            tone="danger"
          />
          <StatusRow
            label="Not assessed"
            value={summary.not_assessed}
            total={summary.requirements}
            tone="neutral"
          />
        </div>

        <p className="compliance__notice">{data.score_notice}</p>
      </Panel>

    

      <Panel
        title="Manage frameworks"
        subtitle="View requirements, record assessments, and upload evidence."
        actions={
          <Link to="/compliance/frameworks">
            <Button variant="secondary" size="sm">
              Open frameworks
            </Button>
          </Link>
        }
      >
        <p className="compliance__body-text">
          Frameworks organise your obligations and their review
          cycles. Every requirement records its own assessment
          history.
        </p>
      </Panel>
    </div>
  );
}

function StatusRow({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}) {
  const pct = total === 0 ? 0 : (value / total) * 100;

  return (
    <div className="compliance__bar-row">
      <div className="compliance__bar-label">
        <span
          className={`compliance__bar-dot compliance__bar-dot--${tone}`}
        />
        <span>{label}</span>
      </div>
      <div className="compliance__bar-track">
        <div
          className={`compliance__bar-fill compliance__bar-fill--${tone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="compliance__bar-value">{value}</div>
    </div>
  );
}