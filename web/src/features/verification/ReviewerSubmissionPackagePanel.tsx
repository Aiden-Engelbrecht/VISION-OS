import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Button,
  Panel,
  StatusDot,
} from '../../components/ui';

import {
  formatVerificationDate,
} from '../../lib/verificationHubApi';

import {
  downloadReviewerCorrectiveEvidence,
  downloadReviewerEvidence,
  downloadReviewerPackage,
  listReviewerCorrectiveEvidence,
  listReviewerEvidence,
  reviewerMessage,
} from '../../lib/verificationReviewerApi';

import type {
  ReviewerCorrectiveEvidenceItem,
  ReviewerEvidenceItem,
} from '../../lib/verificationReviewerApi';

type Props = {
  submissionId:
    number;
  submissionReference:
    string;
  version:
    number;
};

type EvidenceState =
  | {
      kind:
        'loading';
    }
  | {
      kind:
        'ready';
      version:
        number;
      evidence:
        ReviewerEvidenceItem[];
    }
  | {
      kind:
        'error';
      message:
        string;
    };

type CorrectiveEvidenceState =
  | {
      kind:
        'loading';
    }
  | {
      kind:
        'ready';
      version:
        number;
      evidence:
        ReviewerCorrectiveEvidenceItem[];
    }
  | {
      kind:
        'error';
      message:
        string;
    };

type EvidenceGroup = {
  requirementId:
    number;
  requirementTitle:
    string;
  evidence:
    ReviewerEvidenceItem[];
};

type CorrectiveGroup = {
  version:
    number;
  evidence:
    ReviewerCorrectiveEvidenceItem[];
};

function saveFile(
  blob: Blob,
  fileName: string,
): void {
  const url =
    URL.createObjectURL(
      blob,
    );

  const link =
    document.createElement(
      'a',
    );

  link.href =
    url;

  link.download =
    fileName;

  document.body.append(
    link,
  );

  link.click();
  link.remove();

  window.setTimeout(
    () => {
      URL.revokeObjectURL(
        url,
      );
    },
    0,
  );
}

function fileTypeLabel(
  fileType: string,
): string {
  if (
    fileType ===
    'application/pdf'
  ) {
    return 'PDF';
  }

  if (
    fileType ===
    'image/png'
  ) {
    return 'PNG';
  }

  if (
    fileType ===
    'image/jpeg'
  ) {
    return 'JPEG';
  }

  if (
    fileType ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'DOCX';
  }

  return 'FILE';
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

function groupEvidence(
  evidence:
    ReviewerEvidenceItem[],
): EvidenceGroup[] {
  const groups =
    new Map<
      number,
      EvidenceGroup
    >();

  for (
    const item of evidence
  ) {
    const existing =
      groups.get(
        item.requirement_id,
      );

    if (existing) {
      existing.evidence.push(
        item,
      );

      continue;
    }

    groups.set(
      item.requirement_id,
      {
        requirementId:
          item.requirement_id,
        requirementTitle:
          item.requirement_title,
        evidence: [
          item,
        ],
      },
    );
  }

  return [
    ...groups.values(),
  ];
}

function groupCorrectiveEvidence(
  evidence:
    ReviewerCorrectiveEvidenceItem[],
): CorrectiveGroup[] {
  const groups =
    new Map<
      number,
      CorrectiveGroup
    >();

  for (
    const item of evidence
  ) {
    const existing =
      groups.get(
        item.frozen_submission_version,
      );

    if (existing) {
      existing.evidence.push(
        item,
      );

      continue;
    }

    groups.set(
      item.frozen_submission_version,
      {
        version:
          item.frozen_submission_version,
        evidence: [
          item,
        ],
      },
    );
  }

  return [
    ...groups.values(),
  ].sort(
    (
      first,
      second,
    ) =>
      first.version -
      second.version,
  );
}

export function ReviewerSubmissionPackagePanel({
  submissionId,
  submissionReference,
  version,
}: Props) {
  const [
    downloadingPackage,
    setDownloadingPackage,
  ] =
    useState(false);

  const [
    downloadingEvidenceId,
    setDownloadingEvidenceId,
  ] =
    useState<
      number | null
    >(null);

  const [
    downloadingCorrectiveEvidenceId,
    setDownloadingCorrectiveEvidenceId,
  ] =
    useState<
      number | null
    >(null);

  const [
    packageError,
    setPackageError,
  ] =
    useState('');

  const [
    evidenceState,
    setEvidenceState,
  ] =
    useState<EvidenceState>({
      kind:
        'loading',
    });

  const [
    correctiveState,
    setCorrectiveState,
  ] =
    useState<CorrectiveEvidenceState>({
      kind:
        'loading',
    });

  useEffect(
    () => {
      const controller =
        new AbortController();

      async function load() {
        setEvidenceState({
          kind:
            'loading',
        });

        setCorrectiveState({
          kind:
            'loading',
        });

        const [
          originalResult,
          correctiveResult,
        ] =
          await Promise.allSettled([
            listReviewerEvidence(
              submissionId,
              controller.signal,
            ),

            listReviewerCorrectiveEvidence(
              submissionId,
              controller.signal,
            ),
          ]);

        if (
          controller.signal
            .aborted
        ) {
          return;
        }

        if (
          originalResult.status ===
          'fulfilled'
        ) {
          setEvidenceState({
            kind:
              'ready',
            version:
              originalResult.value
                .submission_version,
            evidence:
              originalResult.value
                .evidence,
          });
        } else {
          setEvidenceState({
            kind:
              'error',
            message:
              reviewerMessage(
                originalResult.reason,
              ),
          });
        }

        if (
          correctiveResult.status ===
          'fulfilled'
        ) {
          setCorrectiveState({
            kind:
              'ready',
            version:
              correctiveResult.value
                .submission_version,
            evidence:
              correctiveResult.value
                .evidence,
          });
        } else {
          setCorrectiveState({
            kind:
              'error',
            message:
              reviewerMessage(
                correctiveResult.reason,
              ),
          });
        }
      }

      void load();

      return () => {
        controller.abort();
      };
    },
    [
      submissionId,
      version,
    ],
  );

  const evidenceGroups =
    useMemo(
      () =>
        evidenceState.kind ===
        'ready'
          ? groupEvidence(
              evidenceState.evidence,
            )
          : [],
      [
        evidenceState,
      ],
    );

  const correctiveGroups =
    useMemo(
      () =>
        correctiveState.kind ===
        'ready'
          ? groupCorrectiveEvidence(
              correctiveState.evidence,
            )
          : [],
      [
        correctiveState,
      ],
    );

  async function downloadPackage() {
    try {
      setDownloadingPackage(
        true,
      );

      setPackageError(
        '',
      );

      const packageFile =
        await downloadReviewerPackage(
          submissionId,
        );

      saveFile(
        packageFile.blob,
        packageFile.fileName,
      );
    } catch (error) {
      setPackageError(
        reviewerMessage(
          error,
        ),
      );
    } finally {
      setDownloadingPackage(
        false,
      );
    }
  }

  async function downloadEvidenceFile(
    evidence:
      ReviewerEvidenceItem,
  ) {
    try {
      setDownloadingEvidenceId(
        evidence.verification_submission_evidence_id,
      );

      setPackageError(
        '',
      );

      const file =
        await downloadReviewerEvidence(
          submissionId,
          evidence.verification_submission_evidence_id,
        );

      saveFile(
        file.blob,
        file.fileName,
      );
    } catch (error) {
      setPackageError(
        reviewerMessage(
          error,
        ),
      );
    } finally {
      setDownloadingEvidenceId(
        null,
      );
    }
  }

  async function downloadCorrectiveFile(
    evidence:
      ReviewerCorrectiveEvidenceItem,
  ) {
    try {
      setDownloadingCorrectiveEvidenceId(
        evidence.verification_corrective_evidence_id,
      );

      setPackageError(
        '',
      );

      const file =
        await downloadReviewerCorrectiveEvidence(
          submissionId,
          evidence.verification_corrective_evidence_id,
        );

      saveFile(
        file.blob,
        file.fileName,
      );
    } catch (error) {
      setPackageError(
        reviewerMessage(
          error,
        ),
      );
    } finally {
      setDownloadingCorrectiveEvidenceId(
        null,
      );
    }
  }

  return (
    <Panel
      title="Owner submission package"
      subtitle="The frozen owner record, original evidence and subsequent correction responses."
    >
      <div className="vh__review-package">
        <div className="vh__review-package-icon">
          PDF
        </div>

        <div className="vh__review-package-body">
          <strong>
            {submissionReference}
          </strong>

          <p>
            Submission version{' '}
            {version}
          </p>

          <small>
            Includes the owner
            declaration and frozen
            evidence manifest for
            this version.
          </small>
        </div>

        <div className="vh__review-package-action">
          <Button
            variant="primary"
            loading={
              downloadingPackage
            }
            onClick={() =>
              void downloadPackage()
            }
          >
            Download package
          </Button>
        </div>
      </div>

      <div className="vh__review-package-note">
        <strong>
          Read-only review copy
        </strong>

        <span>
          Downloading these files
          does not change the
          submission, its evidence
          or its review status.
        </span>
      </div>

      {packageError && (
        <p
          className="vh__error"
          role="alert"
        >
          {packageError}
        </p>
      )}

      <details
        className="vh__disclosure"
        open
      >
        <summary>
          <span className="vh__disclosure-title">
            <strong>
              Original evidence files
            </strong>

            <small>
              {evidenceState.kind ===
              'loading'
                ? 'Loading the evidence supplied for this version…'
                : evidenceState.kind ===
                    'error'
                  ? 'Original evidence could not be loaded'
                  : `${evidenceState.evidence.length} file${
                      evidenceState.evidence.length ===
                      1
                        ? ''
                        : 's'
                    } attached to version ${evidenceState.version}`}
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
          {evidenceState.kind ===
            'loading' && (
            <p className="vh__muted">
              Loading original
              evidence…
            </p>
          )}

          {evidenceState.kind ===
            'error' && (
            <p
              className="vh__error"
              role="alert"
            >
              {
                evidenceState.message
              }
            </p>
          )}

          {evidenceState.kind ===
            'ready' &&
            evidenceState.evidence
              .length === 0 && (
              <div className="vh__empty">
                <p>
                  No original
                  compliance files
                  were frozen into
                  this version.
                </p>

                <p className="vh__muted">
                  Corrective evidence
                  submitted after a
                  reviewer return is
                  listed separately
                  below.
                </p>
              </div>
            )}

          {evidenceState.kind ===
            'ready' &&
            evidenceState.evidence
              .length > 0 && (
              <div className="vh__records">
                {evidenceGroups.map(
                  (
                    group,
                  ) => (
                    <section
                      key={
                        group.requirementId
                      }
                    >
                      <p className="vh__eyebrow">
                        Compliance
                        requirement
                      </p>

                      <p className="vh__muted">
                        <strong>
                          {
                            group.requirementTitle
                          }
                        </strong>
                      </p>

                      <div className="vh__submission-list">
                        {group.evidence.map(
                          (
                            evidence,
                          ) => (
                            <div
                              key={
                                evidence.verification_submission_evidence_id
                              }
                              className="vh__review-package"
                            >
                              <div className="vh__review-package-icon">
                                {fileTypeLabel(
                                  evidence.file_type,
                                )}
                              </div>

                              <div className="vh__review-package-body">
                                <strong>
                                  {
                                    evidence.file_name
                                  }
                                </strong>

                                <p>
                                  Document
                                  version{' '}
                                  {
                                    evidence.document_version_number
                                  }
                                </p>

                                <small>
                                  Uploaded{' '}
                                  {formatVerificationDate(
                                    evidence.uploaded_at,
                                  )}
                                </small>
                              </div>

                              <div className="vh__review-package-action">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  loading={
                                    downloadingEvidenceId ===
                                    evidence.verification_submission_evidence_id
                                  }
                                  disabled={
                                    downloadingEvidenceId !==
                                      null &&
                                    downloadingEvidenceId !==
                                      evidence.verification_submission_evidence_id
                                  }
                                  onClick={() =>
                                    void downloadEvidenceFile(
                                      evidence,
                                    )
                                  }
                                >
                                  Download
                                </Button>
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    </section>
                  ),
                )}
              </div>
            )}
        </div>
      </details>

      <details
        className="vh__disclosure"
        open
      >
        <summary>
          <span className="vh__disclosure-title">
            <strong>
              Correction responses
            </strong>

            <small>
              {correctiveState.kind ===
              'loading'
                ? 'Loading corrective evidence…'
                : correctiveState.kind ===
                    'error'
                  ? 'Corrective evidence could not be loaded'
                  : `${correctiveState.evidence.length} corrective file${
                      correctiveState.evidence.length ===
                      1
                        ? ''
                        : 's'
                    } recorded up to version ${correctiveState.version}`}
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
          {correctiveState.kind ===
            'loading' && (
            <p className="vh__muted">
              Loading correction
              responses…
            </p>
          )}

          {correctiveState.kind ===
            'error' && (
            <p
              className="vh__error"
              role="alert"
            >
              {
                correctiveState.message
              }
            </p>
          )}

          {correctiveState.kind ===
            'ready' &&
            correctiveState.evidence
              .length === 0 && (
              <div className="vh__empty">
                <p>
                  No corrective
                  evidence has been
                  frozen for this
                  submission.
                </p>

                <p className="vh__muted">
                  This section is
                  populated after an
                  owner responds to
                  reviewer feedback
                  and resubmits.
                </p>
              </div>
            )}

          {correctiveState.kind ===
            'ready' &&
            correctiveState.evidence
              .length > 0 && (
              <div className="vh__records">
                {correctiveGroups.map(
                  (
                    group,
                  ) => (
                    <section
                      key={
                        group.version
                      }
                    >
                      <p className="vh__eyebrow">
                        Corrected
                        submission
                      </p>

                      <p className="vh__muted">
                        <strong>
                          Frozen into
                          version{' '}
                          {
                            group.version
                          }
                        </strong>
                      </p>

                      <div className="vh__submission-list">
                        {group.evidence.map(
                          (
                            evidence,
                          ) => (
                            <div
                              key={
                                evidence.verification_corrective_evidence_id
                              }
                              className="vh__review-package"
                            >
                              <div className="vh__review-package-icon">
                                {fileTypeLabel(
                                  evidence.file_type,
                                )}
                              </div>

                              <div className="vh__review-package-body">
                                <strong>
                                  {
                                    evidence.file_name
                                  }
                                </strong>

                                <p>
                                  {formatBytes(
                                    evidence.byte_size,
                                  )}
                                  {' · '}
                                  Responds
                                  to version{' '}
                                  {
                                    evidence.source_submission_version
                                  }
                                </p>

                                <small>
                                  Uploaded{' '}
                                  {formatVerificationDate(
                                    evidence.uploaded_at,
                                  )}
                                </small>
                              </div>

                              <div className="vh__review-package-action">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  loading={
                                    downloadingCorrectiveEvidenceId ===
                                    evidence.verification_corrective_evidence_id
                                  }
                                  disabled={
                                    downloadingCorrectiveEvidenceId !==
                                      null &&
                                    downloadingCorrectiveEvidenceId !==
                                      evidence.verification_corrective_evidence_id
                                  }
                                  onClick={() =>
                                    void downloadCorrectiveFile(
                                      evidence,
                                    )
                                  }
                                >
                                  Download
                                </Button>
                              </div>

                              <div
                                style={{
                                  gridColumn:
                                    '1 / -1',
                                }}
                              >
                                <p className="vh__eyebrow">
                                  Owner’s
                                  correction
                                </p>

                                <p className="vh__reviewer-declaration">
                                  {
                                    evidence.correction_note
                                  }
                                </p>

                                <p className="vh__eyebrow">
                                  NERVE summary
                                </p>

                                <p className="vh__reviewer-declaration">
                                  {
                                    evidence.nerve_summary
                                  }
                                </p>

                                <StatusDot tone="success">
                                  Frozen in
                                  version{' '}
                                  {
                                    evidence.frozen_submission_version
                                  }
                                </StatusDot>
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    </section>
                  ),
                )}
              </div>
            )}
        </div>
      </details>
    </Panel>
  );
}