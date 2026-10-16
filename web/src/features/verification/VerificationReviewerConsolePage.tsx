import {
  FormEvent,
  useCallback,
  useEffect,
  useState,
} from 'react';

import {
  Button,
  PageHeader,
  Panel,
} from '../../components/ui';

import {
  formatVerificationDate,
} from '../../lib/verificationHubApi';

import type {
  VerificationSubmissionDetail,
} from '../../lib/verificationHubApi';

import {
  decideReviewerSubmission,
  getReviewerSubmission,
  listReviewerQueue,
  reviewerMessage,
  startReviewerReview,
} from '../../lib/verificationReviewerApi';

import type {
  ReviewerQueueItem,
} from '../../lib/verificationReviewerApi';

import {
  ReviewerSubmissionPackagePanel,
} from './ReviewerSubmissionPackagePanel';

import './verification.css';

type Props = {
  businessId: number;
  permissions: string[];
};

type QueueTab =
  | 'awaiting'
  | 'decided';

type ReviewerDecision =
  | 'returned_for_action'
  | 'verified'
  | 'not_verified';

const DEFAULT_REVIEWER =
  'Naledi Mokoena — External Authority Sandbox Reviewer';

function readable(
  value: string,
): string {
  return value.replaceAll(
    '_',
    ' ',
  );
}

function statusClass(
  value: string,
): string {
  if (value === 'verified') {
    return 'vh__status vh__status--success';
  }

  if (
    value === 'returned_for_action' ||
    value === 'not_verified'
  ) {
    return 'vh__status vh__status--danger';
  }

  if (
    value === 'submitted' ||
    value === 'under_review'
  ) {
    return 'vh__status vh__status--warning';
  }

  return 'vh__status';
}

export default function VerificationReviewerConsolePage({
  businessId,
  permissions,
}: Props) {
  const [
    tab,
    setTab,
  ] = useState<QueueTab>(
    'awaiting',
  );

  const [
    queue,
    setQueue,
  ] = useState<
    ReviewerQueueItem[]
  >([]);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState('');

  const [
    selectedId,
    setSelectedId,
  ] = useState<
    number | null
  >(null);

  const [
    detail,
    setDetail,
  ] = useState<
    VerificationSubmissionDetail | null
  >(null);

  const [
    detailLoading,
    setDetailLoading,
  ] = useState(false);

  const [
    reviewerName,
    setReviewerName,
  ] = useState(
    DEFAULT_REVIEWER,
  );

  const [
    decision,
    setDecision,
  ] = useState<ReviewerDecision>(
    'returned_for_action',
  );

  const [
    comment,
    setComment,
  ] = useState('');

  const [
    dueDate,
    setDueDate,
  ] = useState('');

  const [
    validFrom,
    setValidFrom,
  ] = useState('');

  const [
    validUntil,
    setValidUntil,
  ] = useState('');

  const [
    reference,
    setReference,
  ] = useState('');

  const [
    conditionsText,
    setConditionsText,
  ] = useState('');

  const [
    saving,
    setSaving,
  ] = useState(false);

  const canReview =
    permissions.includes(
      'verification_hub.review',
    );

  const loadQueue =
    useCallback(async () => {
      try {
        setLoading(true);
        setError('');

        const result =
          await listReviewerQueue(
            tab,
          );

        setQueue(
          result.submissions,
        );
      } catch (nextError) {
        setError(
          reviewerMessage(
            nextError,
          ),
        );
      } finally {
        setLoading(false);
      }
    }, [tab]);

  useEffect(() => {
    if (!canReview) {
      return;
    }

    void loadQueue();
  }, [
    businessId,
    canReview,
    loadQueue,
  ]);

  async function openSubmission(
    submissionId: number,
  ) {
    try {
      setSelectedId(
        submissionId,
      );

      setDetail(null);
      setDetailLoading(true);
      setError('');

      const result =
        await getReviewerSubmission(
          submissionId,
        );

      setDetail(result);
    } catch (nextError) {
      setError(
        reviewerMessage(
          nextError,
        ),
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function closeSubmission() {
    setSelectedId(null);
    setDetail(null);
    setError('');
  }

  async function startReview() {
    if (!detail) {
      return;
    }

    try {
      setSaving(true);
      setError('');

      await startReviewerReview(
        detail.submission
          .verification_submission_id,
        reviewerName.trim(),
      );

      await openSubmission(
        detail.submission
          .verification_submission_id,
      );

      await loadQueue();
    } catch (nextError) {
      setError(
        reviewerMessage(
          nextError,
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function submitDecision(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!detail) {
      return;
    }

    const conditions =
      conditionsText
        .split('\n')
        .map((item) =>
          item.trim(),
        )
        .filter(Boolean);

    try {
      setSaving(true);
      setError('');

      await decideReviewerSubmission({
        submissionId:
          detail.submission
            .verification_submission_id,
        decision,
        comment:
          comment.trim() ||
          undefined,
        resubmission_due_date:
          decision ===
          'returned_for_action'
            ? dueDate
            : undefined,
        verification_reference:
          decision === 'verified'
            ? reference.trim() ||
              undefined
            : undefined,
        valid_from:
          decision === 'verified'
            ? validFrom
            : undefined,
        valid_until:
          decision === 'verified'
            ? validUntil
            : undefined,
        conditions:
          decision === 'verified'
            ? conditions
            : undefined,
      });

      setComment('');
      setDueDate('');
      setReference('');
      setValidFrom('');
      setValidUntil('');
      setConditionsText('');

      await openSubmission(
        detail.submission
          .verification_submission_id,
      );

      await loadQueue();
    } catch (nextError) {
      setError(
        reviewerMessage(
          nextError,
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  if (!canReview) {
    return (
      <section
        className="vh"
        key={businessId}
      >
        <PageHeader
          title="Authority Reviewer Console"
          description="Simulated external review workspace."
        />

        <Panel title="Access unavailable">
          <p className="vh__muted">
            Reviewer simulation access is
            available to the Business Owner
            only.
          </p>
        </Panel>
      </section>
    );
  }

  if (selectedId !== null) {
    const isSubmitted =
      detail?.submission.status ===
      'submitted';

    const isUnderReview =
      detail?.submission.status ===
      'under_review';

    return (
      <section
        className="vh"
        key={businessId}
      >
        {error && (
          <p
            className="vh__error"
            role="alert"
          >
            {error}
          </p>
        )}

        {detailLoading && (
          <Panel title="Loading submission">
            <p className="vh__muted">
              Opening the frozen
              submission package…
            </p>
          </Panel>
        )}

        {detail && (
          <>
            <div className="vh__submission-detail-head">
              <div>
                <button
                  type="button"
                  className="vh__back"
                  onClick={
                    closeSubmission
                  }
                >
                  ← Back to reviewer
                  queue
                </button>

                <p className="vh__eyebrow">
                  {
                    detail.submission
                      .scheme
                      .authority_name
                  }
                </p>

                <h2>
                  {
                    detail.submission
                      .submission_reference
                  }
                </h2>

                <p className="vh__muted">
                  {
                    detail.submission
                      .scheme
                      .scheme_name
                  }
                </p>
              </div>

              <span
                className={statusClass(
                  detail.submission
                    .status,
                )}
              >
                {readable(
                  detail.submission
                    .status,
                )}
              </span>
            </div>

            <div className="vh__simulation-notice">
              <strong>
                Simulation mode.
              </strong>{' '}
              You are viewing the
              simulated external
              authority reviewer side of
              VISION-OS. No real
              authority is connected.
            </div>

            <div className="vh__reviewer-workspace">
              <div className="vh__reviewer-main">
                <Panel
                  title="Submission overview"
                  subtitle="The owner declaration and submission details frozen for this review."
                >
                  <dl className="vh__summary-list">
                    <div>
                      <dt>
                        Submission version
                      </dt>

                      <dd>
                        Version{' '}
                        {
                          detail
                            .submission
                            .current_version
                        }
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Submitted
                      </dt>

                      <dd>
                        {formatVerificationDate(
                          detail
                            .submission
                            .submitted_at,
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>
                        Owner declaration
                      </dt>

                      <dd>
                        Recorded
                      </dd>
                    </div>
                  </dl>

                  <blockquote className="vh__reviewer-declaration">
                    “
                    {
                      detail.submission
                        .declaration
                    }
                    ”
                  </blockquote>
                </Panel>

                <ReviewerSubmissionPackagePanel
                  submissionId={
                    detail.submission
                      .verification_submission_id
                  }
                  submissionReference={
                    detail.submission
                      .submission_reference
                  }
                  version={
                    detail.submission
                      .current_version
                  }
                />
              </div>

              <aside className="vh__reviewer-side">
                <div className="vh__review-checklist">
                  <p className="vh__eyebrow">
                    Review order
                  </p>

                  <ol>
                    <li>
                      Read the owner
                      declaration.
                    </li>

                    <li>
                      Download the frozen
                      submission package.
                    </li>

                    <li>
                      Check the evidence
                      listed in the
                      package.
                    </li>

                    <li>
                      Start or complete
                      the simulated
                      review.
                    </li>
                  </ol>
                </div>
              </aside>
            </div>

            {isSubmitted && (
              <Panel
                title="Start review"
                subtitle="Assign the simulated reviewer after reading the owner’s frozen submission package."
              >
                <label className="vh__field">
                  <span>
                    Reviewer name
                  </span>

                  <input
                    value={
                      reviewerName
                    }
                    maxLength={200}
                    onChange={(
                      event,
                    ) =>
                      setReviewerName(
                        event.target
                          .value,
                      )
                    }
                  />
                </label>

                <div className="vh__form-actions">
                  <Button
                    variant="primary"
                    loading={saving}
                    disabled={
                      reviewerName
                        .trim()
                        .length === 0
                    }
                    onClick={() =>
                      void startReview()
                    }
                  >
                    Start simulated
                    review
                  </Button>
                </div>
              </Panel>
            )}

            {isUnderReview && (
              <Panel
                title="Record reviewer decision"
                subtitle="Choose one formal simulated outcome after checking the frozen submission package."
              >
                <form
                  onSubmit={(
                    event,
                  ) =>
                    void submitDecision(
                      event,
                    )
                  }
                >
                  <div className="vh__decision-options">
                    {[
                      {
                        value:
                          'returned_for_action',
                        label:
                          'Return for action',
                        description:
                          'The owner must correct or add evidence before resubmission.',
                      },
                      {
                        value:
                          'verified',
                        label:
                          'Verify',
                        description:
                          'Issue a simulated verification reference with a validity period.',
                      },
                      {
                        value:
                          'not_verified',
                        label:
                          'Not verified',
                        description:
                          'End this submission with a clear formal reason.',
                      },
                    ].map(
                      (option) => (
                        <label
                          key={
                            option.value
                          }
                          className={
                            decision ===
                            option.value
                              ? 'vh__decision-option is-selected'
                              : 'vh__decision-option'
                          }
                        >
                          <input
                            type="radio"
                            name="decision"
                            value={
                              option.value
                            }
                            checked={
                              decision ===
                              option.value
                            }
                            onChange={() =>
                              setDecision(
                                option.value as ReviewerDecision,
                              )
                            }
                          />

                          <span>
                            <strong>
                              {
                                option.label
                              }
                            </strong>

                            <small>
                              {
                                option.description
                              }
                            </small>
                          </span>
                        </label>
                      ),
                    )}
                  </div>

                  {decision ===
                    'returned_for_action' && (
                    <div className="vh__form-grid">
                      <label className="vh__field vh__field--wide">
                        <span>
                          Required action
                          comment
                        </span>

                        <textarea
                          value={
                            comment
                          }
                          required
                          maxLength={
                            10000
                          }
                          onChange={(
                            event,
                          ) =>
                            setComment(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>

                      <label className="vh__field">
                        <span>
                          Resubmission
                          deadline
                        </span>

                        <input
                          type="date"
                          value={
                            dueDate
                          }
                          required
                          onChange={(
                            event,
                          ) =>
                            setDueDate(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>
                    </div>
                  )}

                  {decision ===
                    'verified' && (
                    <div className="vh__form-grid">
                      <label className="vh__field">
                        <span>
                          Verification
                          reference
                        </span>

                        <input
                          value={
                            reference
                          }
                          maxLength={
                            100
                          }
                          placeholder="Leave blank to generate automatically"
                          onChange={(
                            event,
                          ) =>
                            setReference(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>

                      <label className="vh__field">
                        <span>
                          Valid from
                        </span>

                        <input
                          type="date"
                          value={
                            validFrom
                          }
                          required
                          onChange={(
                            event,
                          ) =>
                            setValidFrom(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>

                      <label className="vh__field">
                        <span>
                          Valid until
                        </span>

                        <input
                          type="date"
                          value={
                            validUntil
                          }
                          required
                          onChange={(
                            event,
                          ) =>
                            setValidUntil(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>

                      <label className="vh__field vh__field--wide">
                        <span>
                          Conditions
                        </span>

                        <textarea
                          value={
                            conditionsText
                          }
                          placeholder="One condition per line. Optional."
                          onChange={(
                            event,
                          ) =>
                            setConditionsText(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>

                      <label className="vh__field vh__field--wide">
                        <span>
                          Reviewer comment
                        </span>

                        <textarea
                          value={
                            comment
                          }
                          maxLength={
                            10000
                          }
                          placeholder="Optional decision comment."
                          onChange={(
                            event,
                          ) =>
                            setComment(
                              event
                                .target
                                .value,
                            )
                          }
                        />
                      </label>
                    </div>
                  )}

                  {decision ===
                    'not_verified' && (
                    <label className="vh__field">
                      <span>
                        Reason this
                        submission was
                        not verified
                      </span>

                      <textarea
                        value={
                          comment
                        }
                        required
                        maxLength={
                          10000
                        }
                        onChange={(
                          event,
                        ) =>
                          setComment(
                            event.target
                              .value,
                          )
                        }
                      />
                    </label>
                  )}

                  <div className="vh__form-actions">
                    <Button
                      type="submit"
                      variant={
                        decision ===
                        'verified'
                          ? 'primary'
                          : 'secondary'
                      }
                      loading={saving}
                      disabled={
                        decision ===
                        'returned_for_action'
                          ? !comment.trim() ||
                            !dueDate
                          : decision ===
                              'verified'
                            ? !validFrom ||
                              !validUntil
                            : !comment.trim()
                      }
                    >
                      Record{' '}
                      {readable(
                        decision,
                      )}
                    </Button>
                  </div>
                </form>
              </Panel>
            )}

            <details className="vh__collapsible">
              <summary>
                <span>
                  Review timeline
                </span>

                <small>
                  {
                    detail.events
                      .length
                  }{' '}
                  recorded events
                </small>
              </summary>

              <div className="vh__collapsible-content">
                <ol className="vh__timeline">
                  {detail.events.map(
                    (
                      event,
                      index,
                    ) => (
                      <li
                        key={`${event.event_type}:${event.created_at}:${index}`}
                      >
                        <span className="vh__timeline-marker" />

                        <div>
                          <strong>
                            {readable(
                              event.event_type,
                            )}
                          </strong>

                          <p>
                            {
                              event.event_summary
                            }
                          </p>

                          <time>
                            {formatVerificationDate(
                              event.created_at,
                            )}
                          </time>
                        </div>
                      </li>
                    ),
                  )}
                </ol>
              </div>
            </details>
          </>
        )}
      </section>
    );
  }

  return (
    <section
      className="vh"
      key={businessId}
    >
      <PageHeader
        title="Authority Reviewer Console"
        description="Review Verification Hub submissions in a clearly labelled simulation environment."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void loadQueue()
            }
          >
            Refresh
          </Button>
        }
      />

      <div className="vh__simulation-notice">
        <strong>
          Simulation mode.
        </strong>{' '}
        This workspace demonstrates how an
        external authority or independent
        reviewer could review a VISION-OS
        submission.
      </div>

      {error && (
        <p
          className="vh__error"
          role="alert"
        >
          {error}
        </p>
      )}

      <nav
        className="vh__queue-tabs"
        aria-label="Reviewer queue"
      >
        <button
          type="button"
          className={
            tab === 'awaiting'
              ? 'vh__queue-tab is-active'
              : 'vh__queue-tab'
          }
          onClick={() =>
            setTab('awaiting')
          }
        >
          Awaiting review
        </button>

        <button
          type="button"
          className={
            tab === 'decided'
              ? 'vh__queue-tab is-active'
              : 'vh__queue-tab'
          }
          onClick={() =>
            setTab('decided')
          }
        >
          Recently decided
        </button>
      </nav>

      <Panel
        title={
          tab === 'awaiting'
            ? 'Awaiting simulated review'
            : 'Recently decided'
        }
        subtitle={
          tab === 'awaiting'
            ? 'Oldest submissions appear first so the queue is easy to work through.'
            : 'Completed decisions remain visible as part of the simulation record.'
        }
      >
        {loading ? (
          <p className="vh__muted">
            Loading reviewer queue…
          </p>
        ) : queue.length === 0 ? (
          <p className="vh__muted">
            {tab === 'awaiting'
              ? 'No submissions are awaiting review.'
              : 'No simulated reviewer decisions have been recorded yet.'}
          </p>
        ) : (
          <div className="vh__submission-list">
            {queue.map(
              (submission) => (
                <button
                  key={
                    submission
                      .verification_submission_id
                  }
                  type="button"
                  className="vh__submission-row"
                  onClick={() =>
                    void openSubmission(
                      submission
                        .verification_submission_id,
                    )
                  }
                >
                  <span>
                    <strong>
                      {
                        submission
                          .submission_reference
                      }
                    </strong>

                    <small>
                      {
                        submission
                          .business_name
                      }
                      {' · '}
                      {
                        submission
                          .scheme_name
                      }
                    </small>
                  </span>

                  <span className="vh__submission-row-meta">
                    <span
                      className={statusClass(
                        submission.status,
                      )}
                    >
                      {readable(
                        submission.status,
                      )}
                    </span>

                    <small>
                      {submission.reviewer_name
                        ? `Reviewer: ${submission.reviewer_name}`
                        : formatVerificationDate(
                            submission.submitted_at,
                          )}
                    </small>
                  </span>
                </button>
              ),
            )}
          </div>
        )}
      </Panel>
    </section>
  );
}