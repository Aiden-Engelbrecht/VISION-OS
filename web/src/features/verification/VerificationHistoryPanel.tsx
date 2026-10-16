import {
  useMemo,
  useState,
} from 'react';

import {
  formatVerificationDate,
} from '../../lib/verificationHubApi';

import type {
  VerificationSubmission,
} from '../../lib/verificationHubApi';

import './verificationHistory.css';

type HistoryGroup =
  | 'active'
  | 'completed'
  | 'closed';

type VerificationHistoryPanelProps = {
  submissions: VerificationSubmission[];
  onOpen: (submissionId: number) => void;
};

const GROUPS: Array<{
  id: HistoryGroup;
  label: string;
  description: string;
}> = [
  {
    id: 'active',
    label: 'Active',
    description:
      'Requests still being prepared, reviewed or corrected.',
  },
  {
    id: 'completed',
    label: 'Completed',
    description:
      'Requests where a simulated review outcome was recorded.',
  },
  {
    id: 'closed',
    label: 'Closed',
    description:
      'Withdrawn or expired requests kept for audit history.',
  },
];

function historyGroup(
  status: VerificationSubmission['status'],
): HistoryGroup {
  if (
    status === 'verified' ||
    status === 'not_verified'
  ) {
    return 'completed';
  }

  if (
    status === 'withdrawn' ||
    status === 'expired'
  ) {
    return 'closed';
  }

  return 'active';
}

function statusLabel(
  status: VerificationSubmission['status'],
): string {
  switch (status) {
    case 'draft':
      return 'Draft';

    case 'submitted':
      return 'Submitted';

    case 'under_review':
      return 'Under review';

    case 'returned_for_action':
      return 'Action required';

    case 'verified':
      return 'Verified';

    case 'not_verified':
      return 'Not verified';

    case 'expired':
      return 'Expired';

    case 'withdrawn':
      return 'Withdrawn';
  }
}

function statusTone(
  status: VerificationSubmission['status'],
): string {
  switch (status) {
    case 'verified':
      return 'is-success';

    case 'submitted':
    case 'under_review':
      return 'is-review';

    case 'returned_for_action':
    case 'not_verified':
      return 'is-attention';

    case 'withdrawn':
    case 'expired':
      return 'is-closed';

    case 'draft':
      return 'is-draft';
  }
}

function recordDate(
  submission: VerificationSubmission,
): string {
  if (
    submission.status === 'withdrawn' &&
    submission.withdrawn_at
  ) {
    return submission.withdrawn_at;
  }

  return (
    submission.submitted_at ??
    submission.created_at
  );
}

function dateLabel(
  submission: VerificationSubmission,
): string {
  if (submission.status === 'withdrawn') {
    return 'Withdrawn';
  }

  if (submission.status === 'draft') {
    return 'Created';
  }

  return 'Submitted';
}

export function VerificationHistoryPanel({
  submissions,
  onOpen,
}: VerificationHistoryPanelProps) {
  const [selectedGroup, setSelectedGroup] =
    useState<HistoryGroup>('active');

  const groupedSubmissions = useMemo(() => {
    const groups: Record<
      HistoryGroup,
      VerificationSubmission[]
    > = {
      active: [],
      completed: [],
      closed: [],
    };

    for (const submission of submissions) {
      groups[
        historyGroup(submission.status)
      ].push(submission);
    }

    for (const group of Object.values(groups)) {
      group.sort((left, right) => {
        return (
          Date.parse(recordDate(right)) -
          Date.parse(recordDate(left))
        );
      });
    }

    return groups;
  }, [submissions]);

  const selectedSubmissions =
    groupedSubmissions[selectedGroup];

  const selectedGroupDetails =
    GROUPS.find(
      (group) => group.id === selectedGroup,
    ) ?? GROUPS[0];

  return (
    <section
      className="verification-history"
      aria-labelledby="verification-history-title"
    >
      <div className="verification-history__header">
        <div>
          <p className="verification-history__eyebrow">
            Submission records
          </p>

          <h2 id="verification-history-title">
            Verification history
          </h2>

          <p>
            Review active work or open an older record
            without crowding the main workspace.
          </p>
        </div>

        <span className="verification-history__total">
          {submissions.length}{' '}
          {submissions.length === 1
            ? 'record'
            : 'records'}
        </span>
      </div>

      {submissions.length === 0 ? (
        <div className="verification-history__empty">
          <strong>
            No verification submissions yet
          </strong>

          <p>
            Prepared and submitted requests will appear
            here.
          </p>
        </div>
      ) : (
        <>
          <div
            className="verification-history__tabs"
            role="tablist"
            aria-label="Verification history groups"
          >
            {GROUPS.map((group) => {
              const selected =
                selectedGroup === group.id;

              const count =
                groupedSubmissions[group.id].length;

              return (
                <button
                  key={group.id}
                  type="button"
                  role="tab"
                  id={`verification-history-tab-${group.id}`}
                  aria-selected={selected}
                  aria-controls={`verification-history-panel-${group.id}`}
                  className={[
                    'verification-history__tab',
                    selected ? 'is-selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() =>
                    setSelectedGroup(group.id)
                  }
                >
                  <span>{group.label}</span>

                  <strong>{count}</strong>
                </button>
              );
            })}
          </div>

          <div
            id={`verification-history-panel-${selectedGroup}`}
            role="tabpanel"
            aria-labelledby={`verification-history-tab-${selectedGroup}`}
            className="verification-history__panel"
          >
            <div className="verification-history__panel-heading">
              <div>
                <strong>
                  {selectedGroupDetails.label}
                </strong>

                <p>
                  {
                    selectedGroupDetails.description
                  }
                </p>
              </div>
            </div>

            {selectedSubmissions.length === 0 ? (
              <div className="verification-history__empty verification-history__empty--small">
                <strong>
                  No {selectedGroupDetails.label.toLowerCase()}{' '}
                  requests
                </strong>

                <p>
                  Records will move here automatically
                  when their state changes.
                </p>
              </div>
            ) : (
              <div className="verification-history__list">
                {selectedSubmissions.map(
                  (submission) => (
                    <button
                      key={
                        submission
                          .verification_submission_id
                      }
                      type="button"
                      className="verification-history__record"
                      onClick={() =>
                        onOpen(
                          submission
                            .verification_submission_id,
                        )
                      }
                    >
                      <span className="verification-history__record-main">
                        <strong>
                          {
                            submission.submission_reference
                          }
                        </strong>

                        <small>
                          {submission.scheme_name ??
                            'Verification submission'}
                        </small>
                      </span>

                      <span className="verification-history__record-details">
                        <span
                          className={[
                            'verification-history__status',
                            statusTone(
                              submission.status,
                            ),
                          ].join(' ')}
                        >
                          {statusLabel(
                            submission.status,
                          )}
                        </span>

                        <span className="verification-history__version">
                          Version{' '}
                          {submission.current_version}
                        </span>

                        <small>
                          {dateLabel(submission)}{' '}
                          {formatVerificationDate(
                            recordDate(submission),
                          )}
                        </small>
                      </span>

                      <span
                        className="verification-history__arrow"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}