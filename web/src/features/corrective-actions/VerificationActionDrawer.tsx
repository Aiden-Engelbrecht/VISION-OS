import {
  useEffect,
  useRef,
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

import {
  correctiveEvidenceMessage,
  deleteCorrectiveEvidence,
  downloadCorrectiveEvidence,
  listCorrectiveEvidence,
  uploadCorrectiveEvidence,
} from '../../lib/verificationCorrectiveEvidenceApi';

import type {
  CorrectiveEvidence,
} from '../../lib/verificationCorrectiveEvidenceApi';

import './verificationCorrectiveEvidence.css';

type Review =
  NonNullable<
    VerificationReviewFeedback
  >;

type Action =
  NonNullable<
    VerificationCorrectiveAction
  >;

const STATUS_LABEL = {
  open:
    'Open',
  in_progress:
    'In progress',
  completed:
    'Completed',
} as const;

const STATUS_TONE = {
  open:
    'neutral',
  in_progress:
    'info',
  completed:
    'success',
} as const;

const ALLOWED_FILE_TYPES =
  [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

export function VerificationActionDrawer({
  submission,
  review,
  action,
  onClose,
  onChanged,
}: {
  submission:
    VerificationSubmission;
  review:
    Review;
  action:
    Action;
  onClose:
    () => void;
  onChanged:
    () => void;
}) {
  const navigate =
    useNavigate();

  const fileInputRef =
    useRef<HTMLInputElement>(
      null,
    );

  const [
    saving,
    setSaving,
  ] =
    useState(false);

  const [
    evidenceLoading,
    setEvidenceLoading,
  ] =
    useState(true);

  const [
    evidenceSaving,
    setEvidenceSaving,
  ] =
    useState(false);

  const [
    deletingEvidenceId,
    setDeletingEvidenceId,
  ] =
    useState<
      number | null
    >(null);

  const [
    downloadingEvidenceId,
    setDownloadingEvidenceId,
  ] =
    useState<
      number | null
    >(null);

  const [
    evidence,
    setEvidence,
  ] =
    useState<
      CorrectiveEvidence[]
    >([]);

  const [
    loadedActionId,
    setLoadedActionId,
  ] =
    useState<
      number | null
    >(null);

  const [
    selectedFile,
    setSelectedFile,
  ] =
    useState<
      File | null
    >(null);

  const [
    correctionNote,
    setCorrectionNote,
  ] =
    useState('');

  const [
    error,
    setError,
  ] =
    useState('');

  const [
    evidenceError,
    setEvidenceError,
  ] =
    useState('');

  const overdue =
    action.status !==
      'completed' &&
    action.due_date <
      todayIso();

  const frozenEvidence =
    evidence.filter(
      (item) =>
        item.frozen_submission_version !==
        null,
    );

  const workingEvidence =
    loadedActionId ===
      action.verification_corrective_action_id
      ? evidence.filter(
          (item) =>
            item.verification_corrective_action_id ===
              action.verification_corrective_action_id &&
            item.frozen_submission_version ===
              null,
        )
      : [];

  useEffect(
    () => {
      const controller =
        new AbortController();

      setLoadedActionId(
        null,
      );
      setEvidence(
        [],
      );
      setSelectedFile(
        null,
      );
      setCorrectionNote(
        '',
      );
      setError(
        '',
      );
      setEvidenceError(
        '',
      );
      setEvidenceLoading(
        true,
      );

      async function load() {
        try {
          setEvidenceLoading(
            true,
          );

          setEvidenceError(
            '',
          );

          const items =
            await listCorrectiveEvidence(
              action.verification_corrective_action_id,
              controller.signal,
            );

          setEvidence(
            items,
          );
          setLoadedActionId(
            action.verification_corrective_action_id,
          );
        } catch (cause) {
          if (
            controller.signal
              .aborted
          ) {
            return;
          }

          setEvidence(
            [],
          );
          setLoadedActionId(
            null,
          );
          setEvidenceError(
            correctiveEvidenceMessage(
              cause,
            ),
          );
        } finally {
          if (
            !controller.signal
              .aborted
          ) {
            setEvidenceLoading(
              false,
            );
          }
        }
      }

      void load();

      return () => {
        controller.abort();
      };
    },
    [
      action.verification_corrective_action_id,
    ],
  );

  async function updateStatus(
    nextStatus:
      | 'in_progress'
      | 'completed',
  ) {
    if (
      nextStatus ===
        'completed' &&
      workingEvidence.length ===
        0
    ) {
      setError(
        'Attach at least one corrective evidence file before completing this action.',
      );

      return;
    }

    try {
      setSaving(
        true,
      );

      setError(
        '',
      );

      await updateVerificationCorrectiveAction(
        action.verification_corrective_action_id,
        nextStatus,
        action.status,
      );

      onChanged();
    } catch (cause) {
      setError(
        cause instanceof
          Error
          ? cause.message
          : 'The verification action could not be updated.',
      );
    } finally {
      setSaving(
        false,
      );
    }
  }

  async function uploadEvidence() {
    if (
      !selectedFile
    ) {
      setEvidenceError(
        'Choose an evidence file.',
      );

      return;
    }

    if (
      !ALLOWED_FILE_TYPES.includes(
        selectedFile.type,
      )
    ) {
      setEvidenceError(
        'Upload a PDF, PNG, JPEG or Microsoft Word document.',
      );

      return;
    }

    if (
      selectedFile.size >
      10 * 1024 * 1024
    ) {
      setEvidenceError(
        'The evidence file must be no larger than 10 MiB.',
      );

      return;
    }

    const trimmedNote =
      correctionNote.trim();

    if (
      trimmedNote.length <
        20 ||
      trimmedNote.length >
        1500
    ) {
      setEvidenceError(
        'Explain the correction using 20 to 1500 characters.',
      );

      return;
    }

    try {
      setEvidenceSaving(
        true,
      );

      setEvidenceError(
        '',
      );

      const uploaded =
        await uploadCorrectiveEvidence(
          action.verification_corrective_action_id,
          selectedFile,
          trimmedNote,
        );

      setEvidence(
        (
          current,
        ) => [
          ...current,
          uploaded,
        ],
      );

      setSelectedFile(
        null,
      );

      setCorrectionNote(
        '',
      );

      if (
        fileInputRef.current
      ) {
        fileInputRef.current.value =
          '';
      }
    } catch (cause) {
      setEvidenceError(
        correctiveEvidenceMessage(
          cause,
        ),
      );
    } finally {
      setEvidenceSaving(
        false,
      );
    }
  }

  async function removeEvidence(
    item:
      CorrectiveEvidence,
  ) {
    if (
      item.frozen_submission_version !==
      null
    ) {
      return;
    }

    try {
      setDeletingEvidenceId(
        item.verification_corrective_evidence_id,
      );

      setEvidenceError(
        '',
      );

      await deleteCorrectiveEvidence(
        action.verification_corrective_action_id,
        item.verification_corrective_evidence_id,
      );

      setEvidence(
        (
          current,
        ) =>
          current.filter(
            (
              candidate,
            ) =>
              candidate.verification_corrective_evidence_id !==
              item.verification_corrective_evidence_id,
          ),
      );
    } catch (cause) {
      setEvidenceError(
        correctiveEvidenceMessage(
          cause,
        ),
      );
    } finally {
      setDeletingEvidenceId(
        null,
      );
    }
  }

  async function downloadEvidence(
    item:
      CorrectiveEvidence,
  ) {
    try {
      setDownloadingEvidenceId(
        item.verification_corrective_evidence_id,
      );

      setEvidenceError(
        '',
      );

      await downloadCorrectiveEvidence(
        action.verification_corrective_action_id,
        item,
      );
    } catch (cause) {
      setEvidenceError(
        correctiveEvidenceMessage(
          cause,
        ),
      );
    } finally {
      setDownloadingEvidenceId(
        null,
      );
    }
  }

  function openVerificationHub() {
    onClose();

    navigate(
      '/verification-hub',
    );
  }

  const drawerLocked =
    saving ||
    evidenceSaving ||
    deletingEvidenceId !==
      null;

  return (
    <Drawer
      open
      title={
        action.action_title
      }
      subtitle={`Verification review · ${submission.submission_reference}`}
      locked={
        drawerLocked
      }
      onClose={
        onClose
      }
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
                submission.current_version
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

        <section className="verification-evidence">
          <div className="verification-evidence__heading">
            <div>
              <h3>
                Corrective evidence
              </h3>

              <p>
                Attach proof showing
                what was corrected.
                NERVE will include
                the explanation and
                evidence manifest in
                the next frozen
                submission version.
              </p>
            </div>

            <span className="verification-evidence__count">
              {evidence.length}{' '}
              {evidence.length ===
              1
                ? 'file'
                : 'files'}
            </span>
          </div>

          {action.status ===
            'in_progress' && (
            <div className="verification-evidence__form">
              <label className="verification-evidence__field">
                Evidence file

                <input
                  ref={
                    fileInputRef
                  }
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.docx"
                  disabled={
                    evidenceSaving
                  }
                  onChange={(
                    event,
                  ) => {
                    setSelectedFile(
                      event.target
                        .files?.[0] ??
                        null,
                    );
                  }}
                />

                <small>
                  PDF, PNG, JPEG or
                  Word. Maximum size:
                  10 MiB.
                </small>
              </label>

              <label className="verification-evidence__field">
                What did you correct?

                <textarea
                  value={
                    correctionNote
                  }
                  maxLength={
                    1500
                  }
                  disabled={
                    evidenceSaving
                  }
                  placeholder="Explain what was changed and how this file proves that the reviewer’s concern was addressed."
                  onChange={(
                    event,
                  ) =>
                    setCorrectionNote(
                      event.target
                        .value,
                    )
                  }
                />

                <small>
                  {
                    correctionNote.trim()
                      .length
                  }
                  /1500 characters.
                  Use at least 20.
                </small>
              </label>

              <div className="verification-evidence__form-actions">
                <Button
                  variant="secondary"
                  loading={
                    evidenceSaving
                  }
                  disabled={
                    !selectedFile ||
                    correctionNote.trim()
                      .length < 20
                  }
                  onClick={() =>
                    void uploadEvidence()
                  }
                >
                  Attach evidence
                </Button>
              </div>
            </div>
          )}

          {action.status ===
            'open' && (
            <p className="verification-evidence__empty">
              Start this action before
              attaching corrective
              evidence.
            </p>
          )}

          {evidenceLoading && (
            <p className="verification-evidence__loading">
              Loading corrective
              evidence…
            </p>
          )}

          {!evidenceLoading &&
            evidence.length ===
              0 && (
              <p className="verification-evidence__empty">
                No corrective
                evidence has been
                attached. Add at
                least one file
                before completing
                this action.
              </p>
            )}

          {evidence.length >
            0 && (
            <ul className="verification-evidence__list">
              {evidence.map(
                (
                  item,
                ) => (
                  <li
                    className="verification-evidence__item"
                    key={
                      item.verification_corrective_evidence_id
                    }
                  >
                    <div className="verification-evidence__item-head">
                      <div className="verification-evidence__file">
                        <strong>
                          {
                            item.file_name
                          }
                        </strong>

                        <small>
                          {formatBytes(
                            item.byte_size,
                          )}
                          {' · '}
                          {new Date(
                            item.uploaded_at,
                          ).toLocaleString(
                            'en-ZA',
                          )}
                        </small>
                      </div>

                      <StatusDot
                        tone={
                          item.frozen_submission_version ===
                          null
                            ? 'info'
                            : 'success'
                        }
                      >
                        {item.frozen_submission_version ===
                        null
                          ? 'Working evidence'
                          : `Frozen in v${item.frozen_submission_version}`}
                      </StatusDot>
                    </div>

                    <p className="verification-evidence__note">
                      {
                        item.correction_note
                      }
                    </p>

                    <p className="verification-evidence__nerve">
                      <strong>
                        NERVE summary:
                      </strong>{' '}
                      {
                        item.nerve_summary
                      }
                    </p>

                    <div className="verification-evidence__actions">
                      <Button
                        variant="secondary"
                        loading={
                          downloadingEvidenceId ===
                          item.verification_corrective_evidence_id
                        }
                        disabled={
                          downloadingEvidenceId !==
                            null &&
                          downloadingEvidenceId !==
                            item.verification_corrective_evidence_id
                        }
                        onClick={() =>
                          void downloadEvidence(
                            item,
                          )
                        }
                      >
                        Download
                      </Button>

                      {item.frozen_submission_version ===
                        null &&
                        action.status !==
                          'completed' && (
                          <Button
                            variant="secondary"
                            loading={
                              deletingEvidenceId ===
                              item.verification_corrective_evidence_id
                            }
                            disabled={
                              deletingEvidenceId !==
                                null &&
                              deletingEvidenceId !==
                                item.verification_corrective_evidence_id
                            }
                            onClick={() =>
                              void removeEvidence(
                                item,
                              )
                            }
                          >
                            Remove
                          </Button>
                        )}
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}

          {frozenEvidence.length >
            0 && (
            <p className="actions__success">
              Frozen evidence is
              part of an immutable
              resubmission record
              and can no longer be
              changed.
            </p>
          )}

          {evidenceError && (
            <p
              className="verification-evidence__error"
              role="alert"
            >
              {evidenceError}
            </p>
          )}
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
              loading={
                saving
              }
              disabled={
                evidenceSaving
              }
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
            'in_progress' &&
            loadedActionId ===
              action.verification_corrective_action_id &&
            !evidenceLoading &&
            workingEvidence.length >
              0 && (
              <Button
                variant="primary"
                loading={
                  saving
                }
                disabled={
                  evidenceSaving
                }
                onClick={() =>
                  void updateStatus(
                    'completed',
                  )
                }
              >
                Mark action complete
              </Button>
            )}

          {action.status ===
            'in_progress' &&
            loadedActionId ===
              action.verification_corrective_action_id &&
            !evidenceLoading &&
            workingEvidence.length ===
              0 && (
              <p className="actions__error">
                Attach at least one
                corrective evidence
                file before completing
                this action.
              </p>
            )}

          <Button
            variant="secondary"
            disabled={
              drawerLocked
            }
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

function todayIso():
string {
  const now =
    new Date();

  return [
    now.getFullYear(),
    String(
      now.getMonth() +
        1,
    ).padStart(
      2,
      '0',
    ),
    String(
      now.getDate(),
    ).padStart(
      2,
      '0',
    ),
  ].join('-');
}

function formatDate(
  value: string,
): string {
  const [
    year,
    month,
    day,
  ] =
    value.split('-');

  return `${day}/${month}/${year}`;
}

function formatBytes(
  value: number,
): string {
  if (
    value < 1024
  ) {
    return `${value} B`;
  }

  if (
    value <
    1024 * 1024
  ) {
    return `${(
      value / 1024
    ).toFixed(1)} KB`;
  }

  return `${(
    value /
    (1024 * 1024)
  ).toFixed(1)} MB`;
}