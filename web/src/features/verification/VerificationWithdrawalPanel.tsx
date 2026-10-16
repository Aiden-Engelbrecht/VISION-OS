import {
  FormEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Button,
} from '../../components/ui';

import {
  verificationHubMessage,
  withdrawVerificationSubmission,
} from '../../lib/verificationHubApi';

import type {
  VerificationSubmission,
} from '../../lib/verificationHubApi';

import './verificationWithdrawal.css';

type SubmissionStatus =
  VerificationSubmission['status'];

type VerificationWithdrawalPanelProps = {
  submissionId: number;
  submissionReference: string;
  status: SubmissionStatus;
  onWithdrawn: () => Promise<void>;
};

const WITHDRAWABLE_STATUSES:
  SubmissionStatus[] = [
    'draft',
    'submitted',
    'under_review',
    'returned_for_action',
  ];

export function VerificationWithdrawalPanel({
  submissionId,
  submissionReference,
  status,
  onWithdrawn,
}: VerificationWithdrawalPanelProps) {
  const [confirming, setConfirming] =
    useState(false);

  const [reason, setReason] =
    useState('');

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const reasonRef =
    useRef<HTMLTextAreaElement>(null);

  const canWithdraw =
    WITHDRAWABLE_STATUSES.includes(status);

  const cleanedReason =
    reason.trim();

  const validReason =
    cleanedReason.length >= 10 &&
    cleanedReason.length <= 1000;

  useEffect(() => {
    if (confirming) {
      reasonRef.current?.focus();
    }
  }, [confirming]);

  function beginWithdrawal() {
    setError(null);
    setConfirming(true);
  }

  function cancelWithdrawal() {
    if (saving) {
      return;
    }

    setConfirming(false);
    setReason('');
    setError(null);
  }

  async function submitWithdrawal(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!validReason || saving) {
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await withdrawVerificationSubmission(
        submissionId,
        cleanedReason,
      );

      setConfirming(false);
      setReason('');

      await onWithdrawn();
    } catch (cause) {
      setError(
        verificationHubMessage(cause),
      );
    } finally {
      setSaving(false);
    }
  }

  if (!canWithdraw) {
    return null;
  }

  if (!confirming) {
    return (
      <div className="vh-withdrawal__trigger">
        <div>
          <strong>
            Need to stop this request?
          </strong>

          <p>
            You can withdraw it without deleting its
            documents, packages or recorded history.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={beginWithdrawal}
        >
          Withdraw request
        </Button>
      </div>
    );
  }

  return (
    <section
      className="vh-withdrawal"
      aria-labelledby="withdrawal-title"
    >
      <div className="vh-withdrawal__heading">
        <div>
          <p className="vh-withdrawal__eyebrow">
            Confirmation required
          </p>

          <h3 id="withdrawal-title">
            Withdraw this verification request?
          </h3>
        </div>

        <span className="vh-withdrawal__reference">
          {submissionReference}
        </span>
      </div>

      <div className="vh-withdrawal__notice">
        <strong>
          The external review will stop.
        </strong>

        <p>
          VISION-OS will preserve the submission,
          evidence, generated packages and audit
          history. Any unfinished corrective action
          will be cancelled.
        </p>
      </div>

      <form
        className="vh-withdrawal__form"
        onSubmit={(event) =>
          void submitWithdrawal(event)
        }
      >
        <label
          className="vh-withdrawal__field"
          htmlFor="verification-withdrawal-reason"
        >
          <span>
            Reason for withdrawal
          </span>

          <textarea
            ref={reasonRef}
            id="verification-withdrawal-reason"
            value={reason}
            rows={4}
            maxLength={1000}
            disabled={saving}
            placeholder="Briefly explain why this request is being withdrawn."
            onChange={(event) => {
              setReason(event.target.value);

              if (error) {
                setError(null);
              }
            }}
          />
        </label>

        <div className="vh-withdrawal__field-meta">
          <span>
            Minimum 10 characters
          </span>

          <span>
            {reason.length}/1000
          </span>
        </div>

        {error ? (
          <p
            className="vh-withdrawal__error"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <div className="vh-withdrawal__actions">
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={cancelWithdrawal}
          >
            Keep request
          </Button>

          <Button
            type="submit"
            variant="primary"
            disabled={!validReason || saving}
          >
            {saving
              ? 'Withdrawing…'
              : 'Confirm withdrawal'}
          </Button>
        </div>
      </form>
    </section>
  );
}