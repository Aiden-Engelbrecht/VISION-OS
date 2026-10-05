import { Button } from '../../components/ui/Button';
import { StatusDot } from '../../components/ui/StatusDot';

import type { RequirementCompliance } from '../../lib/complianceIntelligenceApi';

const PRIORITY_TONE = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
} as const;

export function RoadmapStep({
  index,
  requirement,
  onRecordAssessment,
}: {
  index: number;
  requirement: RequirementCompliance;
  onRecordAssessment: () => void;
}) {
  const compliant = requirement.latest_status === 'compliant';

  const statusTone =
    requirement.latest_status === 'compliant'
      ? 'success'
      : requirement.latest_status === 'partially_compliant'
        ? 'warning'
        : requirement.latest_status === 'non_compliant'
          ? 'danger'
          : 'neutral';

  const statusLabel =
    requirement.latest_status === 'compliant'
      ? 'Compliant'
      : requirement.latest_status === 'partially_compliant'
        ? 'Partially compliant'
        : requirement.latest_status === 'non_compliant'
          ? 'Non-compliant'
          : 'Not assessed';

  return (
    <article className="roadmap-step">
      <div className="roadmap-step__index">
        {compliant ? '✓' : index}
      </div>

      <div className="roadmap-step__body">
        <header className="roadmap-step__head">
          <h4 className="roadmap-step__title">
            {requirement.requirement_title}
          </h4>

          <StatusDot tone={PRIORITY_TONE[requirement.priority]}>
            {requirement.priority}
          </StatusDot>
        </header>

        <p className="roadmap-step__description">
          {requirement.description}
        </p>

        {requirement.source_citation && (
          <p className="roadmap-step__source">
            Source: {requirement.source_citation}
            {requirement.source_url && (
              <>
                {' · '}
                <a
                  href={requirement.source_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="roadmap-step__link"
                >
                  Reference
                </a>
              </>
            )}
          </p>
        )}

        <div className="roadmap-step__status">
          <StatusDot tone={statusTone}>{statusLabel}</StatusDot>

          {requirement.latest_score !== null && (
            <span className="roadmap-step__score">
              {requirement.latest_score}/100
            </span>
          )}
        </div>

        {!compliant && (
          <div className="roadmap-step__action">
            <Button
              variant="secondary"
              size="sm"
              onClick={onRecordAssessment}
            >
              Record assessment
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}