import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Button,
  Panel,
} from '../../components/ui';

import {
  formatVerificationDate,
} from '../../lib/verificationHubApi';

import {
  downloadReviewerEvidence,
  downloadReviewerPackage,
  listReviewerEvidence,
  reviewerMessage,
} from '../../lib/verificationReviewerApi';

import type {
  ReviewerEvidenceItem,
} from '../../lib/verificationReviewerApi';

type Props = {
  submissionId: number;
  submissionReference: string;
  version: number;
};

type EvidenceState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      version: number;
      evidence:
        ReviewerEvidenceItem[];
    }
  | {
      kind: 'error';
      message: string;
    };

type EvidenceGroup = {
  requirementId: number;
  requirementTitle: string;
  evidence:
    ReviewerEvidenceItem[];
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

  link.href = url;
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

  return 'FILE';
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

export function ReviewerSubmissionPackagePanel({
  submissionId,
  submissionReference,
  version,
}: Props) {
  const [
    downloadingPackage,
    setDownloadingPackage,
  ] = useState(false);

  const [
    downloadingEvidenceId,
    setDownloadingEvidenceId,
  ] = useState<
    number | null
  >(null);

  const [
    packageError,
    setPackageError,
  ] = useState('');

  const [
    evidenceState,
    setEvidenceState,
  ] = useState<EvidenceState>({
    kind: 'loading',
  });

  useEffect(() => {
    const controller =
      new AbortController();

    async function loadEvidence() {
      try {
        setEvidenceState({
          kind: 'loading',
        });

        const result =
          await listReviewerEvidence(
            submissionId,
            controller.signal,
          );

        if (
          !controller.signal.aborted
        ) {
          setEvidenceState({
            kind: 'ready',
            version:
              result.submission_version,
            evidence:
              result.evidence,
          });
        }
      } catch (error) {
        if (
          !controller.signal.aborted
        ) {
          setEvidenceState({
            kind: 'error',
            message:
              reviewerMessage(
                error,
              ),
          });
        }
      }
    }

    void loadEvidence();

    return () =>
      controller.abort();
  }, [
    submissionId,
    version,
  ]);

  const evidenceGroups =
    useMemo(
      () =>
        evidenceState.kind ===
        'ready'
          ? groupEvidence(
              evidenceState.evidence,
            )
          : [],
      [evidenceState],
    );

  async function downloadPackage() {
    try {
      setDownloadingPackage(
        true,
      );

      setPackageError('');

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

      setPackageError('');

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

  return (
    <Panel
      title="Owner submission package"
      subtitle="The exact frozen record and evidence supplied for this simulated review."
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
            evidence manifest for this
            version.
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
          Downloading these files does
          not change the submission,
          its evidence or its review
          status.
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
              Frozen evidence files
            </strong>

            <small>
              {evidenceState.kind ===
              'loading'
                ? 'Loading the evidence supplied for review…'
                : evidenceState.kind ===
                    'error'
                  ? 'Evidence could not be loaded'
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
              Loading frozen evidence…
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
                  No evidence files
                  were frozen into
                  this submission
                  version.
                </p>

                <p className="vh__muted">
                  This is an accurate
                  record of what the
                  owner submitted. The
                  reviewer should not
                  assume that evidence
                  exists outside this
                  package.
                </p>
              </div>
            )}

          {evidenceState.kind ===
            'ready' &&
            evidenceState.evidence
              .length > 0 && (
              <div className="vh__records">
                {evidenceGroups.map(
                  (group) => (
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
    </Panel>
  );
}