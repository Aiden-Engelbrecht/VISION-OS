import {
  useState,
} from 'react';

import {
  useNavigate,
} from 'react-router-dom';

import {
  Button,
  Drawer,
  StatusDot,
} from '../../components/ui';

import {
  updateVerificationCorrectiveAction,
} from '../../lib/verificationHubApi';

import type {
  VerificationCorrectiveAction,
  VerificationReviewFeedback,
  VerificationSubmission,
} from '../../lib/verificationHubApi';

type Review =
  NonNullable<VerificationReviewFeedback>;

type Action =
  NonNullable<VerificationCorrectiveAction>;

const STATUS_LABEL = {
  open: 'Open',
  in_progress: 'In progress',
  completed: 'Completed',
} as const;

const STATUS_TONE = {
  open: 'neutral',
  in_progress: 'info',
  completed: 'success',
} as const;

export function VerificationActionDrawer({
  submission,
  review,
  action,
  onClose,
  onChanged,
}: {
  submission: VerificationSubmission;
  review: Review;
  action: Action;
  onClose: () => void;
  onChanged: () => void;
}) {
  const navigate =
    useNavigate();

  const [
    saving,
    setSaving,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState('');

  const overdue =
    action.status !==
      'completed' &&
    action.due_date <
      todayIso();

  async function updateStatus(
    nextStatus:
      | 'in_progress'
      | 'completed',
  ) {
    try {
      setSaving(true);
      setError('');

      await updateVerificationCorrectiveAction(
        action.verification_corrective_action_id,
        nextStatus,
        action.status,
      );

      onChanged();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'The verification action could not be updated.',
      );
    } finally {
      setSaving(false);
    }
  }

  function openVerificationHub() {
    onClose();
    navigate(
      '/verification-hub',
    );
  }

  return (
    <Drawer
      open
      title={
        action.action_title
      }
      subtitle={`Verification review · ${submission.submission_reference}`}
      locked={saving}
      onClose={onClose}
    >
      <div className="actions__drawer-body">
        <section className="actions__drawer-meta">
          <div className="actions__meta-row">
            <span className="kicker">
              Source
            </span>

            <div className="actions__meta-value">
              <StatusDot tone="info">
                Verification review
              </StatusDot>
            </div>
          </div>

          <div className="actions__meta-row">
            <span className="kicker">
              Status
            </span>

            <div className="actions__meta-value">
              <StatusDot
                tone={
                  STATUS_TONE[
                    action.status
                  ]
                }
              >
                {
                  STATUS_LABEL[
                    action.status
                  ]
                }
              </StatusDot>
            </div>
          </div>

          <div className="actions__meta-row">
            <span className="kicker">
              Submission
            </span>

            <div className="actions__meta-value">
              {
                submission.submission_reference
              }
            </div>
          </div>

          <div className="actions__meta-row">
            <span className="kicker">
              Submission version
            </span>

            <div className="actions__meta-value">
              Version{' '}
              {
                action.submission_version
              }
            </div>
          </div>

          <div className="actions__meta-row">
            <span className="kicker">
              Reviewer
            </span>

            <div className="actions__meta-value">
              {
                review.reviewer_name
              }
            </div>
          </div>

          <div className="actions__meta-row">
            <span className="kicker">
              Due date
            </span>

            <div className="actions__meta-value">
              {formatDate(
                action.due_date,
              )}

              {overdue && (
                <>
                  {' · '}

                  <StatusDot tone="danger">
                    Overdue
                  </StatusDot>
                </>
              )}
            </div>
          </div>

          {action.completed_at && (
            <div className="actions__meta-row">
              <span className="kicker">
                Completed
              </span>

              <div className="actions__meta-value">
                {new Date(
                  action.completed_at,
                ).toLocaleString(
                  'en-ZA',
                )}
              </div>
            </div>
          )}
        </section>

        <section className="actions__drawer-description">
          <span className="kicker">
            Reviewer feedback
          </span>

          <p>
            {review.decision_comment ??
              action.description}
          </p>
        </section>

        <section className="actions__drawer-description">
          <span className="kicker">
            Corrective action
          </span>

          <p>
            {action.description}
          </p>
        </section>

        <p className="actions__success">
          This action is linked to
          the Verification Hub.
          Updating it here updates
          the same record shown in
          the owner verification
          workflow.
        </p>

        {error && (
          <p
            className="actions__error"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="actions__drawer-actions">
          {action.status ===
            'open' && (
            <Button
              variant="primary"
              loading={saving}
              onClick={() =>
                void updateStatus(
                  'in_progress',
                )
              }
            >
              Start action
            </Button>
          )}

          {action.status ===
            'in_progress' && (
            <Button
              variant="primary"
              loading={saving}
              onClick={() =>
                void updateStatus(
                  'completed',
                )
              }
            >
              Mark action complete
            </Button>
          )}

          <Button
            variant="secondary"
            disabled={saving}
            onClick={
              openVerificationHub
            }
          >
            {action.status ===
            'completed'
              ? 'Return to verification'
              : 'View Verification Hub'}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function todayIso(): string {
  const now =
    new Date();

  return [
    now.getFullYear(),
    String(
      now.getMonth() + 1,
    ).padStart(2, '0'),
    String(
      now.getDate(),
    ).padStart(2, '0'),
  ].join('-');
}

function formatDate(
  value: string,
): string {
  const [
    year,
    month,
    day,
  ] = value.split('-');

  return `${day}/${month}/${year}`;
}