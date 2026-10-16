import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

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
  VerificationScheme,
  VerificationSubmission,
  VerificationSubmissionDetail,
  VerificationReviewFeedback,
} from '../../lib/verificationHubApi';

import './verification.css';

type Props = {
  businessId: number;
  permissions: string[];
};
import { SubmissionPackagePanel } from './SubmissionPackagePanel';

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
      review: VerificationReviewFeedback;
      action: VerificationCorrectiveAction;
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
  if (status === 'verified') {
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
    status === 'under_review'
  ) {
    return 'vh__status vh__status--warning';
  }

  return 'vh__status';
}

function actionStatusLabel(status: string): string {
  if (status === 'in_progress') {
    return 'In progress';
  }

  if (status === 'completed') {
    return 'Completed';
  }

  return 'Open';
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
            <span className={statusClass(activeSubmission.status)}>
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
  const [saving, setSaving] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [error, setError] = useState('');

  const [declaration, setDeclaration] = useState(
    defaultDeclaration,
  );

  const review = feedback.review;
  const action = feedback.action;

  if (!review || !action) {
    return (
      <Panel
        title="Reviewer feedback"
        subtitle="The returned-for-action record is loading."
      >
        <p className="vh__muted">
          Refresh this submission if the feedback does not appear.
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
    try {
      setSaving(true);
      setError('');

      await updateVerificationCorrectiveAction(
        correctiveActionId,
        nextStatus,
        currentActionStatus,
      );

      await onChanged();
    } catch (nextError) {
      setError(verificationHubMessage(nextError));
    } finally {
      setSaving(false);
    }
  }

  async function resubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    try {
      setResubmitting(true);
      setError('');

      await resubmitVerificationSubmission(
        submissionId,
        declaration.trim(),
      );

      await onChanged();
    } catch (nextError) {
      setError(verificationHubMessage(nextError));
    } finally {
      setResubmitting(false);
    }
  }

  return (
    <>
      <Panel
        title="Reviewer feedback"
        subtitle="The simulated reviewer returned this package for action before another review can begin."
        className="vh__feedback-panel"
      >
        <dl className="vh__summary-list">
          <div>
            <dt>Reviewed by</dt>
            <dd>{review.reviewer_name}</dd>
          </div>

          <div>
            <dt>Resubmission deadline</dt>
            <dd>
              {review.resubmission_due_date ??
                'Not available'}
            </dd>
          </div>

          <div>
            <dt>Decision</dt>
            <dd>Returned for action</dd>
          </div>
        </dl>

        <div className="vh__feedback-comment">
          <strong>What needs attention</strong>

          <p>
            {review.decision_comment ??
              'The reviewer did not provide additional comments.'}
          </p>
        </div>
      </Panel>

      <Panel
        title="Linked corrective action"
        subtitle="This action was created automatically from the reviewer’s return. Complete it before resubmitting."
        className="vh__corrective-panel"
      >
        {error && (
          <p className="vh__error" role="alert">
            {error}
          </p>
        )}

        <div className="vh__corrective-head">
          <div>
            <h3>{action.action_title}</h3>

            <p className="vh__muted">
              Due {action.due_date}
            </p>
          </div>

          <span
            className={
              action.status === 'completed'
                ? 'vh__status vh__status--success'
                : action.status === 'in_progress'
                  ? 'vh__status vh__status--warning'
                  : 'vh__status'
            }
          >
            {actionStatusLabel(action.status)}
          </span>
        </div>

        <p className="vh__corrective-description">
          {action.description}
        </p>

        {action.status !== 'completed' && (
          <div className="vh__form-actions">
            {action.status === 'open' && (
              <Button
                variant="secondary"
                loading={saving}
                onClick={() =>
                  void updateAction('in_progress')
                }
              >
                Start action
              </Button>
            )}

            <Button
              variant="primary"
              loading={saving}
              onClick={() =>
                void updateAction('completed')
              }
            >
              Mark action complete
            </Button>
          </div>
        )}

        {action.status === 'completed' && (
          <p className="vh__success-note">
            Completed{' '}
            {formatVerificationDate(action.completed_at)}.
            You can now submit a new immutable version for
            simulated review.
          </p>
        )}
      </Panel>

      {action.status === 'completed' && (
        <Panel
          title="Resubmit for simulated review"
          subtitle="This creates a new frozen version. The previous reviewer feedback and completed action remain in the timeline."
          className="vh__declaration-panel"
        >
          <form onSubmit={(event) => void resubmit(event)}>
            <label
              className="vh__field"
              htmlFor="verification-resubmission-declaration"
            >
              <span>Owner declaration</span>

              <textarea
                id="verification-resubmission-declaration"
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
              Resubmission captures the latest readiness and
              evidence snapshot as a separate version.
            </p>

            <div className="vh__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={resubmitting}
                disabled={declaration.trim().length < 20}
              >
                Resubmit for simulated review
              </Button>
            </div>
          </form>
        </Panel>
      )}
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
    detail.submission.declaration ?? defaultDeclaration,
  );

  const [feedbackState, setFeedbackState] =
    useState<FeedbackState>({ kind: 'loading' });

  const isDraft = detail.submission.status === 'draft';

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

          <h2>{detail.submission.submission_reference}</h2>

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
        <strong>Simulation mode.</strong> This is a VISION-OS
        demonstration of an external verification process. It is
        not a real authority submission or legal confirmation.
      </div>

           {isDraft ? (
        <Panel
          title="Owner declaration"
          subtitle="Confirm the accuracy of the frozen compliance and evidence package before it is submitted."
          className="vh__declaration-panel"
        >
          <form onSubmit={(event) => void handleSubmit(event)}>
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
              Submitting creates an immutable version of the
              current internal readiness and evidence snapshot.
            </p>

            <div className="vh__form-actions">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={declaration.trim().length < 20}
              >
                Submit for simulated review
              </Button>

              <Button
                variant="secondary"
                onClick={onClose}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      ) : (
        <Panel
          title="Submission status"
          subtitle="Your submitted package is frozen. Its external verification outcome remains separate from your internal self-assessment."
        >
          <dl className="vh__summary-list">
            <div>
              <dt>Submission version</dt>
              <dd>
                Version {detail.submission.current_version}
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
      )}

      {!isDraft && (
        <SubmissionPackagePanel
          submissionId={
            detail.submission.verification_submission_id
          }
          submissionReference={
            detail.submission.submission_reference
          }
          version={detail.submission.current_version}
        />
      )}

        
        {detail.submission.status ===
            'returned_for_action' && (
              
        <Panel
          title="Submission status"
          subtitle="Your submitted package is frozen. Its external verification outcome remains separate from your internal self-assessment."
        >
          <dl className="vh__summary-list">
            <div>
              <dt>Submission version</dt>
              <dd>
                Version {detail.submission.current_version}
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
              <p className="vh__error" role="alert">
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
                detail.submission.verification_submission_id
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
                <dd>{feedbackState.review.reviewer_name}</dd>
              </div>

              <div>
                <dt>Reference</dt>
                <dd>
                  {feedbackState.review
                    .verification_reference ?? 'Not available'}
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

      <Panel
        title="Process timeline"
        subtitle="Each important event is retained, including reviewer feedback, corrective action progress, and resubmissions."
      >
        {detail.events.length === 0 ? (
          <p className="vh__muted">
            No timeline events are available yet.
          </p>
        ) : (
          <ol className="vh__timeline">
            {detail.events.map((event, index) => (
              <li
                key={`${event.event_type}:${event.created_at}:${index}`}
              >
                <span className="vh__timeline-marker" />

                <div>
                  <strong>
                    {readableStatus(event.event_type)}
                  </strong>

                  <p>{event.event_summary}</p>

                  <time>
                    {formatVerificationDate(
                      event.created_at,
                    )}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {detail.versions.length > 0 && (
        <Panel
          title="Frozen submission packages"
          subtitle="Each submission and resubmission keeps its own immutable readiness and evidence snapshot."
        >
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
                      Version {version.version_number}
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
                      {readiness?.compliant_requirement_count ??
                        0}
                      /
                      {readiness?.requirement_count ?? 0}{' '}
                      requirements compliant
                    </span>

                    <span>
                      {readiness?.evidence_document_count ?? 0}{' '}
                      evidence documents
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </Panel>
      )}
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

  const [frameworks, setFrameworks] = useState<Framework[]>(
    [],
  );

  const [setupOpen, setSetupOpen] = useState(false);

  const [setup, setSetup] = useState<SchemeSetup>(
    emptySchemeSetup,
  );

  const [savingScheme, setSavingScheme] = useState(false);

  const [actionError, setActionError] = useState('');

  const [selectedSubmissionId, setSelectedSubmissionId] =
    useState<number | null>(null);

  const [detail, setDetail] = useState<
    VerificationSubmissionDetail | null
  >(null);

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

        const result = await getVerificationSubmission(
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
        verification_mode: setup.verificationMode,
        reference_prefix: setup.referencePrefix
          .trim()
          .toUpperCase(),
        description: setup.description.trim() || undefined,
      });

      setSetup(emptySchemeSetup);
      setSetupOpen(false);

      await load();
    } catch (error) {
      setActionError(verificationHubMessage(error));
    } finally {
      setSavingScheme(false);
    }
  }

  async function handleCreateSubmission(
    schemeId: number,
  ) {
    try {
      setActionError('');

      const result = await createVerificationSubmission(
        schemeId,
      );

      await load();

      setSelectedSubmissionId(
        result.submission.verification_submission_id,
      );
    } catch (error) {
      setActionError(verificationHubMessage(error));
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
      setActionError(verificationHubMessage(error));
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
            Verification Hub is available to the Business Owner
            only.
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
              onClick={() => setSelectedSubmissionId(null)}
            >
              Back to Verification Hub
            </Button>
          </Panel>
        )}

        {detail && detailState.kind === 'ready' && (
          <SubmissionDetail
            detail={detail}
            submitting={submitting}
            onSubmit={handleSubmit}
            onChanged={refreshSelectedSubmission}
            onClose={() => setSelectedSubmissionId(null)}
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
        <strong>Simulation mode.</strong> VISION-OS records a
        demonstration of an external review process. It does not
        submit information to a real authority or legally confirm
        compliance.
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
                    selectFramework(event.target.value)
                  }
                >
                  <option value="">
                    Select a framework
                  </option>

                  {availableFrameworks.map((framework) => (
                    <option
                      key={framework.framework_id}
                      value={framework.framework_id}
                    >
                      {framework.framework_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="vh__field">
                <span>Verification route name</span>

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
                <span>Authority / reviewer label</span>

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
                  Example: <strong>VOS-SARS</strong>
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
                variant="secondary"
                onClick={() => setSetupOpen(false)}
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
            Loading your verification routes and submissions…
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
                First complete your normal compliance work. Then
                create a route such as{' '}
                <strong>
                  SARS Employer Tax Review — Simulation
                </strong>
                .
              </p>

              {canManage &&
                availableFrameworks.length > 0 && (
                  <Button
                    variant="primary"
                    onClick={() => setSetupOpen(true)}
                  >
                    Add verification route
                  </Button>
                )}

              {availableFrameworks.length === 0 && (
                <p className="vh__muted">
                  Add an active compliance framework first, or
                  wait until an existing framework is available.
                </p>
              )}
            </Panel>
          ) : (
            <div className="vh__scheme-grid">
              {schemes.map((scheme) => (
                <SchemeReadinessCard
                  key={scheme.verification_scheme_id}
                  scheme={scheme}
                  activeSubmission={activeSubmissionsByScheme.get(
                    scheme.verification_scheme_id,
                  )}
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
                No verification submissions have been created yet.
              </p>
            ) : (
              <div className="vh__submission-list">
                {submissions.map((submission) => (
                  <button
                    key={
                      submission.verification_submission_id
                    }
                    type="button"
                    className="vh__submission-row"
                    onClick={() =>
                      setSelectedSubmissionId(
                        submission.verification_submission_id,
                      )
                    }
                  >
                    <span>
                      <strong>
                        {submission.submission_reference}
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
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </section>
  );
}