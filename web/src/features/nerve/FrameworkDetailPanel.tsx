import { useEffect, useState } from 'react';

import {
  ComplianceIntelligenceApiError,
  getFrameworkCompliance,
} from '../../lib/complianceIntelligenceApi';

import type {
  FrameworkCompliance,
} from '../../lib/complianceIntelligenceApi';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';

import { RoadmapStep } from './RoadmapStep';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; status: number }
  | { kind: 'ready'; data: FrameworkCompliance };

export function FrameworkDetailPanel({
  frameworkId,
  onRecordAssessment,
}: {
  frameworkId: number;
  onRecordAssessment: (requirementId: number) => void;
}) {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    getFrameworkCompliance(frameworkId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ kind: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load compliance detail.',
          status:
            error instanceof ComplianceIntelligenceApiError
              ? error.status
              : 0,
        });
      });

    return () => controller.abort();
  }, [frameworkId, attempt]);

  if (state.kind === 'loading') {
    return (
      <div className="framework-detail">
        <Skeleton width="40%" height={20} />
        <Skeleton width="100%" height={14} />
        <Skeleton width="90%" height={14} />
        <Skeleton width="60%" height={14} />
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <EmptyState
        title="Could not load this framework"
        description={state.message}
        action={
          <Button
            variant="secondary"
            onClick={() => setAttempt((v) => v + 1)}
          >
            Try again
          </Button>
        }
      />
    );
  }

  const {
    framework,
    compliance_score,
    compliant_count,
    total_count,
    requirements,
  } = state.data;

  const unmet = requirements.filter(
    (r) => r.latest_status !== 'compliant',
  );

  return (
    <div className="framework-detail">
      <div className="framework-detail__header">
        <div className="framework-detail__score">
          <span className="kicker">Overall compliance</span>
          <span className="framework-detail__score-value">
            {compliance_score}%
          </span>
          <span className="framework-detail__score-label">
            {compliant_count} of {total_count} requirements met
          </span>
        </div>

        <div className="framework-detail__bar">
          <div
            className="framework-detail__bar-fill"
            style={{ width: `${compliance_score}%` }}
          />
        </div>
      </div>

      {framework.description && (
        <p className="framework-detail__description">
          {framework.description}
        </p>
      )}

      <section className="framework-detail__roadmap">
        <header className="framework-detail__roadmap-head">
          <span className="kicker">
            Kaizen roadmap — {unmet.length} step
            {unmet.length === 1 ? '' : 's'} to compliance
          </span>
        </header>

        {unmet.length === 0 ? (
          <EmptyState
            title="All requirements met"
            description="Every requirement in this framework has a compliant assessment. Re-run assessments periodically to stay current."
          />
        ) : (
          <div className="roadmap">
            {unmet.map((requirement, index) => (
              <RoadmapStep
                key={requirement.requirement_id}
                index={index + 1}
                requirement={requirement}
                onRecordAssessment={() =>
                  onRecordAssessment(requirement.requirement_id)
                }
              />
            ))}
          </div>
        )}
      </section>

      {compliant_count > 0 && unmet.length > 0 && (
        <details className="framework-detail__met">
          <summary>
            Compliant requirements ({compliant_count})
          </summary>

          <ul>
            {requirements
              .filter((r) => r.latest_status === 'compliant')
              .map((r) => (
                <li key={r.requirement_id}>
                  {r.requirement_title}
                </li>
              ))}
          </ul>
        </details>
      )}
    </div>
  );
}