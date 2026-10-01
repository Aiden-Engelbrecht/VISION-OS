import { useEffect, useState } from 'react';

import { complianceErrorMessage } from '../../lib/complianceApi';

import {
  getAssessmentHistory,
  type AssessmentHistory as History,
  type AssessmentStatus,
} from '../../lib/complianceChecksApi';

import { Button } from '../../components/ui/Button';
import { StatusDot } from '../../components/ui/StatusDot';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';

import './compliance.css';

const STATUS_LABEL: Record<AssessmentStatus, string> = {
  compliant: 'Compliant',
  partially_compliant: 'Partially compliant',
  non_compliant: 'Non-compliant',
};

const STATUS_TONE: Record<
  AssessmentStatus,
  'success' | 'warning' | 'danger'
> = {
  compliant: 'success',
  partially_compliant: 'warning',
  non_compliant: 'danger',
};

function formatTime(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
}

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: History };

export function AssessmentHistory({
  requirementId,
  offset,
  onPage,
  onRefresh,
  onRecordRequest,
  canRecord,
  frameworkActive,
  onCreateAction,
  canCreateActions,
}: {
  requirementId: number;
  offset: number;
  onPage: (next: number) => void;
  onRefresh: () => void;
  onRecordRequest: () => void;
  canRecord: boolean;
  frameworkActive: boolean;
  onCreateAction: (checkId: number) => void;
  canCreateActions: boolean;
}) {
  const [state, setState] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    getAssessmentHistory(
      requirementId,
      offset,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: complianceErrorMessage(error),
          });
        }
      });

    return () => controller.abort();
  }, [requirementId, offset]);

  if (state.kind === 'loading') {
    return (
      <div className="assessments__history">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="assessments__item" key={index}>
            <Skeleton width="40%" height={14} />
            <Skeleton width="60%" height={12} />
            <Skeleton width="100%" height={40} />
          </div>
        ))}
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <EmptyState
        title="Could not load history"
        description={state.message}
        action={
          <Button variant="secondary" onClick={onRefresh}>
            Retry
          </Button>
        }
      />
    );
  }

  const { checks, pagination } = state.data;
  const latest = offset === 0 && checks.length > 0
    ? checks[0]
    : null;

  if (pagination.total === 0) {
    return (
      <>
        <p className="assessments__notice">
          Not assessed. No assessment has been recorded for this
          requirement.
        </p>

        {canRecord && frameworkActive && (
          <div className="assessments__actions">
            <Button variant="primary" onClick={onRecordRequest}>
              Record assessment
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="assessments__header">
        <span className="kicker">
          History ({pagination.total})
        </span>

        <div className="row row-2">
          <Button variant="ghost" size="sm" onClick={onRefresh}>
            Refresh
          </Button>

          {canRecord && frameworkActive && (
            <Button
              variant="primary"
              size="sm"
              onClick={onRecordRequest}
            >
              Record assessment
            </Button>
          )}
        </div>
      </div>

      {latest && (
        <p className="assessments__notice">
          <strong>Latest:</strong>{' '}
          <StatusDot tone={STATUS_TONE[latest.compliance_status]}>
            {STATUS_LABEL[latest.compliance_status]} ·{' '}
            {latest.compliance_score}/100
          </StatusDot>
        </p>
      )}

      {!frameworkActive && (
        <p className="assessments__notice">
          This framework is inactive. History remains available,
          but new assessments are blocked.
        </p>
      )}

      <ul className="assessments__history">
        {checks.map((check) => {
          const canCreate =
            canCreateActions &&
            frameworkActive &&
            (check.compliance_status ===
              'partially_compliant' ||
              check.compliance_status === 'non_compliant');

          return (
            <li
              className="assessments__item"
              key={check.check_id}
            >
              <div className="assessments__item-head">
                <StatusDot
                  tone={STATUS_TONE[check.compliance_status]}
                >
                  {STATUS_LABEL[check.compliance_status]}
                </StatusDot>

                <span className="assessments__item-score">
                  {check.compliance_score}/100
                </span>
              </div>

              <p className="assessments__item-meta">
                <time dateTime={check.performed_at}>
                  {formatTime(check.performed_at)}
                </time>
                {' · '}
                Assessor user #{check.performed_by}
                {' · '}
                Assessment #{check.check_id}
              </p>

              <p className="assessments__item-findings">
                {check.findings}
              </p>

              {canCreate && (
                <div className="assessments__item-action">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onCreateAction(check.check_id)
                    }
                  >
                    Create corrective action
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {pagination.total > 10 && (
        <div className="assessments__pagination">
          <span>
            {offset + 1}–
            {Math.min(offset + 10, pagination.total)} of{' '}
            {pagination.total}
          </span>

          <div className="row row-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={offset === 0}
              onClick={() =>
                onPage(Math.max(0, offset - 10))
              }
            >
              Previous
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={offset + 10 >= pagination.total}
              onClick={() => onPage(offset + 10)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <p className="assessments__footnote">
        Scores represent manual VISION-OS assessments: compliant
        100, partially compliant 50, non-compliant 0. They are
        internal indicators, not certification scores. Times use
        your browser&apos;s local time zone.
      </p>
    </>
  );
}