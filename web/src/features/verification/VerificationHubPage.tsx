import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  useNavigate,
} from 'react-router-dom';

import {
  Button,
  PageHeader,
  Panel,
} from '../../components/ui';

import {
  FrameworkListSchema,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Framework,
} from '../../lib/complianceCompletionApi';

import {
  createVerificationScheme,
  createVerificationSubmission,
  formatVerificationDate,
  getVerificationFeedback,
  getVerificationReadiness,
  getVerificationSubmission,
  listVerificationSchemes,
  listVerificationSubmissions,
  resubmitVerificationSubmission,
  submitVerificationSubmission,
  updateVerificationCorrectiveAction,
  verificationHubMessage,
} from '../../lib/verificationHubApi';

import type {
  VerificationCorrectiveAction,
  VerificationReadiness,
  VerificationReviewFeedback,
  VerificationScheme,
  VerificationSubmission,
  VerificationSubmissionDetail,
} from '../../lib/verificationHubApi';

import {
  correctiveEvidenceMessage,
  listCorrectiveEvidence,
} from '../../lib/verificationCorrectiveEvidenceApi';

import type {
  CorrectiveEvidence,
} from '../../lib/verificationCorrectiveEvidenceApi';

import { SubmissionJourneyPanel } from './SubmissionJourneyPanel';
import { SubmissionPackagePanel } from './SubmissionPackagePanel';
import { VerificationWithdrawalPanel } from './VerificationWithdrawalPanel';

import './verification.css';

type Props = {
  businessId: number;
  permissions: string[];
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string };

type SchemeSetup = {
  frameworkId: string;
  schemeName: string;
  authorityName: string;
  verificationMode:
    | 'external_review'
    | 'attestation'
    | 'acknowledgement';
  referencePrefix: string;
  description: string;
};

type FeedbackState =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      review: VerificationReviewFeedback | null;
      action: VerificationCorrectiveAction | null;
    }
  | { kind: 'error'; message: string };

const emptySchemeSetup: SchemeSetup = {
  frameworkId: '',
  schemeName: '',
  authorityName: 'External Authority Simulation',
  verificationMode: 'external_review',
  referencePrefix: 'VOS-SIM',
  description:
    'A simulated external verification route managed in VISION-OS.',
};

const defaultDeclaration =
  'I confirm that the information and evidence submitted for this simulated external verification are accurate and complete to the best of my knowledge.';

function readableStatus(value: string): string {
  return value.replaceAll('_', ' ');
}

function statusClass(status: string): string {
  if (
    status === 'verified' ||
    status === 'completed'
  ) {
    return 'vh__status vh__status--success';
  }

  if (
    status === 'returned_for_action' ||
    status === 'not_verified'
  ) {
    return 'vh__status vh__status--danger';
  }

  if (
    status === 'submitted' ||
    status === 'under_review' ||
    status === 'in_progress'
  ) {
    return 'vh__status vh__status--warning';
  }

  return 'vh__status';
}

function SchemeReadinessCard({
  scheme,
  activeSubmission,
  onCreateSubmission,
}: {
  scheme: VerificationScheme;
  activeSubmission?: VerificationSubmission;
  onCreateSubmission: (schemeId: number) => Promise<void>;
}) {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | {
        kind: 'ready';
        readiness: VerificationReadiness;
      }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });

  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const result = await getVerificationReadiness(
          scheme.verification_scheme_id,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            readiness: result.readiness,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: verificationHubMessage(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [scheme.verification_scheme_id]);

  async function createSubmission() {
    try {
      setCreating(true);

      await onCreateSubmission(
        scheme.verification_scheme_id,
      );
    } finally {
      setCreating(false);
    }
  }

  const ready =
    state.kind === 'ready' &&
    state.readiness.ready_to_submit;

  return (
    <article className="vh__scheme-card">
      <div className="vh__scheme-card-top">
        <div>
          <p className="vh__eyebrow">
            {scheme.authority_name}
          </p>

          <h2>{scheme.scheme_name}</h2>

          <p className="vh__scheme-framework">
            {scheme.framework_name ??
              `Framework #${scheme.framework_id}`}
          </p>
        </div>

        <span className="vh__simulation-pill">
          Simulated
        </span>
      </div>

      <p className="vh__scheme-description">
        {scheme.description ??
          'No description has been added for this verification route.'}
      </p>

      {state.kind === 'error' ? (
        <p className="vh__inline-error" role="alert">
          {state.message}
        </p>
      ) : (
        <div className="vh__readiness">
          <div className="vh__readiness-row">
            <span
              className={
                ready
                  ? 'vh__readiness-dot vh__readiness-dot--ready'
                  : 'vh__readiness-dot'
              }
            />

            <div>
              <strong>
                {ready
                  ? 'Ready to submit'
                  : 'Self-assessment incomplete'}
              </strong>

              <p>
                {state.kind === 'ready'
                  ? `${state.readiness.compliant_requirement_count} of ${state.readiness.requirement_count} requirements internally compliant`
                  : 'Checking internal readiness…'}
              </p>
            </div>
          </div>

          {state.kind === 'ready' && (
            <p className="vh__evidence-summary">
              {state.readiness.evidence_document_count}{' '}
              evidence document
              {state.readiness.evidence_document_count === 1
                ? ''
                : 's'}{' '}
              included
            </p>
          )}
        </div>
      )}

      {activeSubmission ? (
        <div className="vh__active-submission">
          <div>
            <span
              className={statusClass(
                activeSubmission.status,
              )}
            >
              {readableStatus(activeSubmission.status)}
            </span>

            <p>{activeSubmission.submission_reference}</p>
          </div>

          <span className="vh__muted">
            Version {activeSubmission.current_version}
          </span>
        </div>
      ) : (
        <div className="vh__scheme-card-actions">
          <Button
            variant="primary"
            size="sm"
            loading={creating}
            disabled={
              state.kind !== 'ready' ||
              !state.readiness.ready_to_submit
            }
            onClick={() => void createSubmission()}
          >
            Create submission
          </Button>

          {state.kind === 'ready' &&
            !state.readiness.ready_to_submit && (
              <span className="vh__action-note">
                Complete every internal requirement first.
              </span>
            )}
        </div>
      )}
    </article>
  );
}

function ReturnedForActionPanel({
  submissionId,
  feedback,
  onChanged,
}: {
  submissionId: number;
  feedback: Extract<FeedbackState, { kind: 'ready' }>;
  onChanged: () => Promise<void>;
}) {
  const navigate = useNavigate();

  const [saving, setSaving] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [evidence, setEvidence] = useState<
    CorrectiveEvidence[]
  >([]);

  const [evidenceLoading, setEvidenceLoading] =
    useState(true);

  const [evidenceError, setEvidenceError] =
    useState<string | null>(null);

  const [loadedActionId, setLoadedActionId] =
    useState<number | null>(null);

  const [declaration, setDeclaration] = useState(
    defaultDeclaration,
  );

  const review = feedback.review;
  const action = feedback.action;

  const feedbackActionId =
    action?.verification_corrective_action_id ?? null;

  useEffect(() => {
    const controller = new AbortController();

    setEvidence([]);
    setLoadedActionId(null);
    setEvidenceError(null);

    if (
      typeof feedbackActionId !==
      'number'
    ) {
      setEvidenceLoading(false);
      return () => controller.abort();
    }

    const actionId: number =
      feedbackActionId;

    setEvidenceLoading(true);

    async function loadEvidence() {
      try {
        const items = await listCorrectiveEvidence(
          actionId,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setEvidence(items);
          setLoadedActionId(actionId);
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setEvidence([]);
          setLoadedActionId(null);
          setEvidenceError(
            correctiveEvidenceMessage(loadError),
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setEvidenceLoading(false);
        }
      }
    }

    void loadEvidence();

    return () => controller.abort();
  }, [feedbackActionId]);

  const workingEvidence =
    feedbackActionId !== null &&
    loadedActionId === feedbackActionId
      ? evidence.filter(
          (item) =>
            item.verification_corrective_action_id ===
              feedbackActionId &&
            item.frozen_submission_version === null,
        )
      : [];

  if (!review || !action) {
    return (
      <Panel
        title="Reviewer feedback"
        subtitle="The reviewer returned this submission, but the feedback details are not available yet."
      >
        <p className="vh__muted">
          Refresh the submission to try loading the feedback
          again.
        </p>
      </Panel>
    );
  }

  const correctiveActionId =
    action.verification_corrective_action_id;

  const currentActionStatus = action.status;

  async function updateAction(
    nextStatus: 'in_progress' | 'completed',
  ) {
    if (
      nextStatus === 'completed' &&
      (evidenceLoading || workingEvidence.length === 0)
    ) {
      setError(
        evidenceLoading
          ? 'Wait while VISION-OS checks the corrective evidence.'
          : 'Attach at least one new corrective evidence file before completing this action.',
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await updateVerificationCorrectiveAction(
        correctiveActionId,
        nextStatus,
        currentActionStatus,
      );

      await onChanged();
    } catch (updateError) {
      setError(verificationHubMessage(updateError));
    } finally {
      setSaving(false);
    }
  }

  async function resubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const confirmation = declaration.trim();

    if (confirmation.length < 20) {
      setError(
        'Please provide an owner confirmation of at least 20 characters before resubmitting.',
      );
      return;
    }

    setResubmitting(true);
    setError(null);

    try {
      await resubmitVerificationSubmission(
        submissionId,
        confirmation,
      );

      await onChanged();
    } catch (resubmitError) {
      setError(verificationHubMessage(resubmitError));
    } finally {
      setResubmitting(false);
    }
  }

  const isCompleted = action.status === 'completed';

  return (
    <>
      <Panel
        title="What needs your attention"
        subtitle="Reviewer feedback and the corrective action are kept together here."
        className="vh__action-workspace"
      >
        {error ? (
          <p className="vh__error" role="alert">
            {error}
          </p>
        ) : null}

        {evidenceError ? (
          <p className="vh__error" role="alert">
            {evidenceError}
          </p>
        ) : null}

        <div className="vh__action-workspace-head">
          <div>
            <p className="vh__eyebrow">
              Returned for action
            </p>

            <h3>{action.action_title}</h3>

            <p className="vh__muted">
              Due{' '}
              {formatVerificationDate(action.due_date)}
            </p>
          </div>

          <span className={statusClass(action.status)}>
            {readableStatus(action.status)}
          </span>
        </div>

        <div className="vh__action-workspace-grid">
          <section className="vh__action-feedback">
            <p className="vh__eyebrow">
              Reviewer feedback
            </p>

            <p>
              {review.decision_comment ??
                'The reviewer did not leave a written comment.'}
            </p>
          </section>

          <dl className="vh__action-facts">
            <div>
              <dt>Reviewed by</dt>
              <dd>{review.reviewer_name}</dd>
            </div>

            <div>
              <dt>Review decision</dt>
              <dd>Returned for action</dd>
            </div>

            <div>
              <dt>Action deadline</dt>
              <dd>
                {formatVerificationDate(action.due_date)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="vh__action-description">
          <p className="vh__eyebrow">
            Corrective action
          </p>

          <p>{action.description}</p>
        </div>

        {!isCompleted ? (
          <div className="vh__action-buttons">
            {action.status === 'open' ? (
              <Button
                type="button"
                variant="primary"
                loading={saving}
                onClick={() => {
                  void updateAction('in_progress');
                }}
              >
                Start action
              </Button>
            ) : null}

            {action.status === 'in_progress' &&
            evidenceLoading ? (
              <span className="vh__action-note">
                Checking corrective evidence…
              </span>
            ) : null}

            {action.status === 'in_progress' &&
            !evidenceLoading &&
            workingEvidence.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                loading={saving}
                onClick={() => {
                  void updateAction('completed');
                }}
              >
                Mark action complete
              </Button>
            ) : null}

            {action.status === 'in_progress' &&
            !evidenceLoading &&
            workingEvidence.length === 0 ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    navigate(
                      `/actions?source=verification&action=${correctiveActionId}`,
                    );
                  }}
                >
                  Add corrective evidence
                </Button>

                <span className="vh__action-note">
                  Add at least one new evidence file before
                  completing this action.
                </span>
              </>
            ) : null}
          </div>
        ) : (
          <p className="vh__success-note">
            Corrective action completed. You can now
            resubmit this verification.
          </p>
        )}
      </Panel>

      {isCompleted ? (
        <Panel
          title="Resubmit for review"
          subtitle="Confirm the work completed before creating the next frozen submission version."
          className="vh__resubmit-panel"
        >
          <form
            className="vh__resubmit-form"
            onSubmit={(event) => void resubmit(event)}
          >
            <label
              className="vh__field"
              htmlFor="verification-resubmission-confirmation"
            >
              <span>Owner confirmation</span>

              <textarea
                id="verification-resubmission-confirmation"
                value={declaration}
                minLength={20}
                maxLength={5000}
                rows={4}
                required
                onChange={(event) => {
                  setDeclaration(event.target.value);
                  setError(null);
                }}
              />

              <small>
                Briefly confirm what was corrected and whether
                updated evidence was provided.
              </small>
            </label>

            <div className="vh__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={resubmitting}
                disabled={declaration.trim().length < 20}
              >
                Resubmit verification
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}
    </>
  );
}

function SubmissionDetail({
  detail,
  submitting,
  onSubmit,
  onChanged,
  onClose,
}: {
  detail: VerificationSubmissionDetail;
  submitting: boolean;
  onSubmit: (
    submissionId: number,
    declaration: string,
  ) => Promise<void>;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [declaration, setDeclaration] = useState(
    detail.submission.declaration ??
      defaultDeclaration,
  );

  const [feedbackState, setFeedbackState] =
    useState<FeedbackState>({ kind: 'loading' });

  const isDraft =
    detail.submission.status === 'draft';

  useEffect(() => {
    if (isDraft) {
      setFeedbackState({
        kind: 'ready',
        review: null,
        action: null,
      });

      return;
    }

    const controller = new AbortController();

    async function loadFeedback() {
      try {
        setFeedbackState({ kind: 'loading' });

        const result = await getVerificationFeedback(
          detail.submission.verification_submission_id,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setFeedbackState({
            kind: 'ready',
            review: result.review,
            action: result.action,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setFeedbackState({
            kind: 'error',
            message: verificationHubMessage(error),
          });
        }
      }
    }

    void loadFeedback();

    return () => controller.abort();
  }, [
    detail.submission.current_version,
    detail.submission.verification_submission_id,
    isDraft,
  ]);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    await onSubmit(
      detail.submission.verification_submission_id,
      declaration,
    );
  }

  return (
    <section className="vh__submission-detail">
      <div className="vh__submission-detail-head">
        <div>
          <button
            type="button"
            className="vh__back"
            onClick={onClose}
          >
            ← Back to Verification Hub
          </button>

          <p className="vh__eyebrow">
            {detail.submission.scheme.authority_name}
          </p>

          <h2>
            {detail.submission.submission_reference}
          </h2>

          <p className="vh__muted">
            {detail.submission.scheme.scheme_name}
          </p>
        </div>

        <span
          className={statusClass(
            detail.submission.status,
          )}
        >
          {readableStatus(detail.submission.status)}
        </span>
      </div>

      <div className="vh__simulation-notice">
        <strong>Simulation mode.</strong>{' '}
        This is a VISION-OS demonstration of an external
        verification process. It is not a real authority
        submission or legal confirmation.
      </div>

      <SubmissionJourneyPanel
        status={detail.submission.status}
      />

      {isDraft ? (
        <Panel
          title="Owner declaration"
          subtitle="Confirm the accuracy of the frozen compliance and evidence package before it is submitted."
          className="vh__declaration-panel"
        >
          <form
            onSubmit={(event) =>
              void handleSubmit(event)
            }
          >
            <label
              className="vh__field"
              htmlFor="verification-declaration"
            >
              <span>Declaration</span>

              <textarea
                id="verification-declaration"
                value={declaration}
                minLength={20}
                maxLength={5000}
                required
                onChange={(event) =>
                  setDeclaration(event.target.value)
                }
              />
            </label>

            <p className="vh__field-note">
              Once sent, this version and its attached
              evidence are kept as the record the reviewer
              receives.
            </p>

            <div className="vh__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={
                  declaration.trim().length < 20
                }
              >
                Submit for simulated review
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      ) : (
        <div className="vh__submission-overview">
          <Panel
            title="Submission status"
            subtitle="The submitted version and its declaration are frozen."
            className="vh__status-panel"
          >
            <dl className="vh__summary-list vh__summary-list--stacked">
              <div>
                <dt>Version</dt>
                <dd>
                  Version{' '}
                  {detail.submission.current_version}
                </dd>
              </div>

              <div>
                <dt>Submitted</dt>
                <dd>
                  {formatVerificationDate(
                    detail.submission.submitted_at,
                  )}
                </dd>
              </div>

              <div>
                <dt>Declaration recorded</dt>
                <dd>
                  {formatVerificationDate(
                    detail.submission.declared_at,
                  )}
                </dd>
              </div>
            </dl>
          </Panel>

          <SubmissionPackagePanel
            submissionId={
              detail.submission
                .verification_submission_id
            }
            submissionReference={
              detail.submission.submission_reference
            }
            version={
              detail.submission.current_version
            }
          />
        </div>
      )}

      {detail.submission.status === 'withdrawn' ? (
        <Panel
          title="Request withdrawn"
          subtitle="The review process has stopped, but its records remain preserved."
          className="vh__status-panel"
        >
          <dl className="vh__summary-list vh__summary-list--stacked">
            <div>
              <dt>Withdrawn</dt>

              <dd>
                {formatVerificationDate(
                  detail.submission.withdrawn_at,
                )}
              </dd>
            </div>

            <div>
              <dt>Reason</dt>

              <dd>
                {detail.submission.withdrawal_reason ??
                  'No withdrawal reason was returned.'}
              </dd>
            </div>

            <div>
              <dt>Record retention</dt>

              <dd>
                Submission versions, evidence, packages and
                review history remain available as an audit
                record.
              </dd>
            </div>
          </dl>
        </Panel>
      ) : (
        <VerificationWithdrawalPanel
          submissionId={
            detail.submission
              .verification_submission_id
          }
          submissionReference={
            detail.submission.submission_reference
          }
          status={detail.submission.status}
          onWithdrawn={onChanged}
        />
      )}


      {detail.submission.status ===
        'returned_for_action' && (
        <>
          {feedbackState.kind === 'loading' && (
            <Panel title="Loading reviewer feedback">
              <p className="vh__muted">
                Loading the linked corrective action…
              </p>
            </Panel>
          )}

          {feedbackState.kind === 'error' && (
            <Panel title="Reviewer feedback unavailable">
              <p
                className="vh__error"
                role="alert"
              >
                {feedbackState.message}
              </p>

              <Button
                variant="secondary"
                onClick={() => void onChanged()}
              >
                Refresh submission
              </Button>
            </Panel>
          )}

          {feedbackState.kind === 'ready' && (
            <ReturnedForActionPanel
              submissionId={
                detail.submission
                  .verification_submission_id
              }
              feedback={feedbackState}
              onChanged={onChanged}
            />
          )}
        </>
      )}

      {detail.submission.status === 'verified' &&
        feedbackState.kind === 'ready' &&
        feedbackState.review && (
          <Panel
            title="Verification outcome"
            subtitle="This is a simulated verification record."
          >
            <dl className="vh__summary-list">
              <div>
                <dt>Reviewer</dt>
                <dd>
                  {feedbackState.review.reviewer_name}
                </dd>
              </div>

              <div>
                <dt>Reference</dt>
                <dd>
                  {feedbackState.review
                    .verification_reference ??
                    'Not available'}
                </dd>
              </div>

              <div>
                <dt>Valid until</dt>
                <dd>
                  {feedbackState.review.valid_until ??
                    'Not available'}
                </dd>
              </div>
            </dl>
          </Panel>
        )}

      <div className="vh__records">
        <details className="vh__disclosure">
          <summary>
            <span className="vh__disclosure-title">
              <strong>Process timeline</strong>

              <small>
                {detail.events.length}{' '}
                {detail.events.length === 1
                  ? 'event'
                  : 'events'}{' '}
                recorded
              </small>
            </span>

            <span
              className="vh__disclosure-icon"
              aria-hidden="true"
            >
             ⌄
            </span>
          </summary>

          <div className="vh__disclosure-content">
            {detail.events.length === 0 ? (
              <p className="vh__muted">
                No timeline events are available yet.
              </p>
            ) : (
              <ol className="vh__timeline">
                {detail.events.map(
                  (event, index) => (
                    <li
                      key={`${event.event_type}:${event.created_at}:${index}`}
                    >
                      <span className="vh__timeline-marker" />

                      <div>
                        <strong>
                          {readableStatus(
                            event.event_type,
                          )}
                        </strong>

                        <p>{event.event_summary}</p>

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
            )}
          </div>
        </details>

        {detail.versions.length > 0 && (
          <details className="vh__disclosure">
            <summary>
              <span className="vh__disclosure-title">
                <strong>
                  Frozen submission packages
                </strong>

                <small>
                  {detail.versions.length}{' '}
                  {detail.versions.length === 1
                    ? 'version'
                    : 'versions'}{' '}
                  retained
                </small>
              </span>

              <span
                className="vh__disclosure-icon"
                aria-hidden="true"
              >
               ⌄
              </span>
            </summary>

            <div className="vh__disclosure-content">
              <div className="vh__version-list">
                {detail.versions.map((version) => {
                  const readiness = version.snapshot
                    .readiness as
                    | {
                        requirement_count?: number;
                        compliant_requirement_count?: number;
                        evidence_document_count?: number;
                      }
                    | undefined;

                  return (
                    <article
                      key={version.version_number}
                      className="vh__version"
                    >
                      <div>
                        <strong>
                          Version{' '}
                          {version.version_number}
                        </strong>

                        <p className="vh__muted">
                          Captured{' '}
                          {formatVerificationDate(
                            version.created_at,
                          )}
                        </p>
                      </div>

                      <div className="vh__version-stats">
                        <span>
                          {readiness
                            ?.compliant_requirement_count ??
                            0}
                          /
                          {readiness
                            ?.requirement_count ??
                            0}{' '}
                          requirements compliant
                        </span>

                        <span>
                          {readiness
                            ?.evidence_document_count ??
                            0}{' '}
                          evidence documents
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

export default function VerificationHubPage({
  businessId,
  permissions,
}: Props) {
  const [state, setState] = useState<LoadState>({
    kind: 'loading',
  });

  const [schemes, setSchemes] = useState<
    VerificationScheme[]
  >([]);

  const [submissions, setSubmissions] = useState<
    VerificationSubmission[]
  >([]);

  const [frameworks, setFrameworks] = useState<
    Framework[]
  >([]);

  const [setupOpen, setSetupOpen] = useState(false);

  const [setup, setSetup] =
    useState<SchemeSetup>(emptySchemeSetup);

  const [savingScheme, setSavingScheme] =
    useState(false);

  const [actionError, setActionError] = useState('');

  const [
    selectedSubmissionId,
    setSelectedSubmissionId,
  ] = useState<number | null>(null);

  const [detail, setDetail] =
    useState<VerificationSubmissionDetail | null>(
      null,
    );

  const [detailState, setDetailState] =
    useState<LoadState>({ kind: 'ready' });

  const [submitting, setSubmitting] = useState(false);

  const canRead = permissions.includes(
    'verification_hub.read',
  );

  const canManage = permissions.includes(
    'verification_hub.manage',
  );

  const load = useCallback(async () => {
    try {
      setState({ kind: 'loading' });
      setActionError('');

      const [
        schemesResult,
        submissionsResult,
        frameworksResult,
      ] = await Promise.all([
        listVerificationSchemes(),
        listVerificationSubmissions(),
        send(
          '/api/compliance-workspace/frameworks?limit=100&offset=0',
          FrameworkListSchema,
        ),
      ]);

      setSchemes(schemesResult.schemes);
      setSubmissions(submissionsResult.submissions);
      setFrameworks(frameworksResult.frameworks);
      setState({ kind: 'ready' });
    } catch (error) {
      setState({
        kind: 'error',
        message: verificationHubMessage(error),
      });
    }
  }, []);

  const loadDetail = useCallback(
    async (
      submissionId: number,
      signal?: AbortSignal,
    ) => {
      try {
        setDetailState({ kind: 'loading' });

        const result =
          await getVerificationSubmission(
            submissionId,
            signal,
          );

        if (!signal?.aborted) {
          setDetail(result);
          setDetailState({ kind: 'ready' });
        }
      } catch (error) {
        if (!signal?.aborted) {
          setDetailState({
            kind: 'error',
            message: verificationHubMessage(error),
          });
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (canRead) {
      void load();
    }
  }, [businessId, canRead, load]);

  useEffect(() => {
    if (selectedSubmissionId === null) {
      setDetail(null);
      return;
    }

    const controller = new AbortController();

    void loadDetail(
      selectedSubmissionId,
      controller.signal,
    );

    return () => controller.abort();
  }, [
    selectedSubmissionId,
    submissions,
    loadDetail,
  ]);

  const availableFrameworks = useMemo(
    () =>
      frameworks.filter(
        (framework) =>
          framework.is_active &&
          !schemes.some(
            (scheme) =>
              scheme.framework_id ===
              framework.framework_id,
          ),
      ),
    [frameworks, schemes],
  );

  const activeSubmissionsByScheme = useMemo(() => {
    const result = new Map<
      number,
      VerificationSubmission
    >();

    for (const submission of submissions) {
      if (
        submission.status === 'draft' ||
        submission.status === 'submitted' ||
        submission.status === 'under_review' ||
        submission.status === 'returned_for_action'
      ) {
        result.set(
          submission.verification_scheme_id,
          submission,
        );
      }
    }

    return result;
  }, [submissions]);

  function updateSetup(
    field: keyof SchemeSetup,
    value: string,
  ) {
    setSetup((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function selectFramework(frameworkId: string) {
    const framework = frameworks.find(
      (item) =>
        String(item.framework_id) === frameworkId,
    );

    setSetup((current) => ({
      ...current,
      frameworkId,
      schemeName:
        current.schemeName ||
        (framework
          ? `${framework.framework_name} review`
          : ''),
    }));
  }

  async function handleSchemeCreate(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!canManage || !setup.frameworkId) {
      return;
    }

    try {
      setSavingScheme(true);
      setActionError('');

      await createVerificationScheme({
        framework_id: Number(setup.frameworkId),
        scheme_name: setup.schemeName,
        authority_name: setup.authorityName,
        verification_mode:
          setup.verificationMode,
        reference_prefix:
          setup.referencePrefix
            .trim()
            .toUpperCase(),
        description:
          setup.description.trim() || undefined,
      });

      setSetup(emptySchemeSetup);
      setSetupOpen(false);

      await load();
    } catch (error) {
      setActionError(
        verificationHubMessage(error),
      );
    } finally {
      setSavingScheme(false);
    }
  }

  async function handleCreateSubmission(
    schemeId: number,
  ) {
    try {
      setActionError('');

      const result =
        await createVerificationSubmission(
          schemeId,
        );

      await load();

      setSelectedSubmissionId(
        result.submission
          .verification_submission_id,
      );
    } catch (error) {
      setActionError(
        verificationHubMessage(error),
      );
    }
  }

  async function handleSubmit(
    submissionId: number,
    declaration: string,
  ) {
    try {
      setSubmitting(true);
      setActionError('');

      await submitVerificationSubmission(
        submissionId,
        declaration.trim(),
      );

      await load();
    } catch (error) {
      setActionError(
        verificationHubMessage(error),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function refreshSelectedSubmission() {
    if (selectedSubmissionId === null) {
      return;
    }

    await Promise.all([
      load(),
      loadDetail(selectedSubmissionId),
    ]);
  }

  if (!canRead) {
    return (
      <section className="vh" key={businessId}>
        <PageHeader
          title="Verification Hub"
          description="Simulated external verification for your compliance work."
        />

        <Panel title="Access unavailable">
          <p className="vh__muted">
            Verification Hub is available to the
            Business Owner only.
          </p>
        </Panel>
      </section>
    );
  }

  if (selectedSubmissionId !== null) {
    return (
      <section className="vh" key={businessId}>
        {actionError && (
          <p className="vh__error" role="alert">
            {actionError}
          </p>
        )}

        {detailState.kind === 'loading' && (
          <Panel title="Loading submission">
            <p className="vh__muted">
              Loading the verification package…
            </p>
          </Panel>
        )}

        {detailState.kind === 'error' && (
          <Panel title="Submission unavailable">
            <p className="vh__error" role="alert">
              {detailState.message}
            </p>

            <Button
              variant="secondary"
              onClick={() =>
                setSelectedSubmissionId(null)
              }
            >
              Back to Verification Hub
            </Button>
          </Panel>
        )}

        {detail &&
          detailState.kind === 'ready' && (
            <SubmissionDetail
              detail={detail}
              submitting={submitting}
              onSubmit={handleSubmit}
              onChanged={
                refreshSelectedSubmission
              }
              onClose={() =>
                setSelectedSubmissionId(null)
              }
            />
          )}
      </section>
    );
  }

  return (
    <section className="vh" key={businessId}>
      <PageHeader
        title="Verification Hub"
        description="Prepare internally compliant work for simulated external review."
        actions={
          <div className="vh__header-actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void load()}
            >
              Refresh
            </Button>

            {canManage &&
              availableFrameworks.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setActionError('');
                    setSetupOpen(true);
                  }}
                >
                  Add verification route
                </Button>
              )}
          </div>
        }
      />

      <div className="vh__simulation-notice">
        <strong>Simulation mode.</strong>{' '}
        VISION-OS records a demonstration of an
        external review process. It does not submit
        information to a real authority or legally
        confirm compliance.
      </div>

      {actionError && (
        <p className="vh__error" role="alert">
          {actionError}
        </p>
      )}

      {setupOpen && (
        <Panel
          title="Add a verification route"
          subtitle="Link one existing framework to a simulated authority review process."
          className="vh__setup-panel"
        >
          <form
            onSubmit={(event) =>
              void handleSchemeCreate(event)
            }
          >
            <div className="vh__form-grid">
              <label className="vh__field">
                <span>Adopted framework</span>

                <select
                  value={setup.frameworkId}
                  required
                  onChange={(event) =>
                    selectFramework(
                      event.target.value,
                    )
                  }
                >
                  <option value="">
                    Select a framework
                  </option>

                  {availableFrameworks.map(
                    (framework) => (
                      <option
                        key={
                          framework.framework_id
                        }
                        value={
                          framework.framework_id
                        }
                      >
                        {
                          framework.framework_name
                        }
                      </option>
                    ),
                  )}
                </select>
              </label>

              <label className="vh__field">
                <span>
                  Verification route name
                </span>

                <input
                  value={setup.schemeName}
                  maxLength={200}
                  required
                  onChange={(event) =>
                    updateSetup(
                      'schemeName',
                      event.target.value,
                    )
                  }
                />
              </label>

              <label className="vh__field">
                <span>
                  Authority / reviewer label
                </span>

                <input
                  value={setup.authorityName}
                  maxLength={200}
                  required
                  onChange={(event) =>
                    updateSetup(
                      'authorityName',
                      event.target.value,
                    )
                  }
                />
              </label>

              <label className="vh__field">
                <span>Review outcome type</span>

                <select
                  value={setup.verificationMode}
                  onChange={(event) =>
                    updateSetup(
                      'verificationMode',
                      event.target.value,
                    )
                  }
                >
                  <option value="external_review">
                    External review
                  </option>

                  <option value="attestation">
                    Attestation
                  </option>

                  <option value="acknowledgement">
                    Acknowledgement
                  </option>
                </select>
              </label>

              <label className="vh__field">
                <span>Reference prefix</span>

                <input
                  value={setup.referencePrefix}
                  maxLength={30}
                  pattern="VOS-[A-Za-z0-9-]{2,25}"
                  required
                  onChange={(event) =>
                    updateSetup(
                      'referencePrefix',
                      event.target.value,
                    )
                  }
                />

                <small>
                  Example:{' '}
                  <strong>VOS-SARS</strong>
                </small>
              </label>

              <label className="vh__field vh__field--wide">
                <span>Description</span>

                <textarea
                  value={setup.description}
                  maxLength={5000}
                  onChange={(event) =>
                    updateSetup(
                      'description',
                      event.target.value,
                    )
                  }
                />
              </label>
            </div>

            <div className="vh__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={savingScheme}
              >
                Create verification route
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setSetupOpen(false)
                }
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {state.kind === 'loading' && (
        <Panel title="Loading Verification Hub">
          <p className="vh__muted">
            Loading your verification routes and
            submissions…
          </p>
        </Panel>
      )}

      {state.kind === 'error' && (
        <Panel title="Verification Hub unavailable">
          <p className="vh__error" role="alert">
            {state.message}
          </p>

          <Button
            variant="secondary"
            onClick={() => void load()}
          >
            Try again
          </Button>
        </Panel>
      )}

      {state.kind === 'ready' && (
        <>
          {schemes.length === 0 ? (
            <Panel
              title="No verification routes yet"
              subtitle="A route links an adopted framework to a simulated authority or independent reviewer."
              className="vh__empty"
            >
              <p>
                First complete your normal compliance
                work. Then create a route such as{' '}
                <strong>
                  SARS Employer Tax Review —
                  Simulation
                </strong>
                .
              </p>

              {canManage &&
                availableFrameworks.length >
                  0 && (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setSetupOpen(true)
                    }
                  >
                    Add verification route
                  </Button>
                )}

              {availableFrameworks.length ===
                0 && (
                <p className="vh__muted">
                  Add an active compliance framework
                  first, or wait until an existing
                  framework is available.
                </p>
              )}
            </Panel>
          ) : (
            <div className="vh__scheme-grid">
              {schemes.map((scheme) => (
                <SchemeReadinessCard
                  key={
                    scheme.verification_scheme_id
                  }
                  scheme={scheme}
                  activeSubmission={
                    activeSubmissionsByScheme.get(
                      scheme.verification_scheme_id,
                    )
                  }
                  onCreateSubmission={
                    handleCreateSubmission
                  }
                />
              ))}
            </div>
          )}

          <Panel
            title="Submission history"
            subtitle="Your business keeps its self-assessment separate from the simulated external verification outcome."
            className="vh__history-panel"
          >
            {submissions.length === 0 ? (
              <p className="vh__muted">
                No verification submissions have been
                created yet.
              </p>
            ) : (
              <div className="vh__submission-list">
                {submissions.map(
                  (submission) => (
                    <button
                      key={
                        submission
                          .verification_submission_id
                      }
                      type="button"
                      className="vh__submission-row"
                      onClick={() =>
                        setSelectedSubmissionId(
                          submission
                            .verification_submission_id,
                        )
                      }
                    >
                      <span>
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

                      <span className="vh__submission-row-meta">
                        <span
                          className={statusClass(
                            submission.status,
                          )}
                        >
                          {readableStatus(
                            submission.status,
                          )}
                        </span>

                        <small>
                          {formatVerificationDate(
                            submission.submitted_at ??
                              submission.created_at,
                          )}
                        </small>
                      </span>
                    </button>
                  ),
                )}
              </div>
            )}
          </Panel>
        </>
      )}
    </section>
  );
}
