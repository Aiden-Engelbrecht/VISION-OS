import {
  useEffect,
  useState,
} from 'react';

import {
  Button,
  Panel,
} from '../../components/ui';

import {
  getVerificationFeedback,
} from '../../lib/verificationHubApi';

import type {
  VerificationReviewFeedback,
} from '../../lib/verificationHubApi';

import {
  compileVerificationSubmissionPackage,
  downloadVerificationDecisionLetter,
  downloadVerificationSubmissionPackage,
  VerificationPackageApiError,
  verificationPackageMessage,
} from '../../lib/verificationPackageApi';

type Props = {
  submissionId: number;
  submissionReference: string;
  version: number;
};

function savePdf(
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

function decisionLabel(
  review:
    VerificationReviewFeedback,
): string {
  if (
    !review ||
    review.review_status ===
      'in_review'
  ) {
    return '';
  }

  if (
    review.review_status ===
    'returned_for_action'
  ) {
    return 'Return-for-action document';
  }

  if (
    review.review_status ===
    'verified'
  ) {
    return 'Verification decision document';
  }

  return 'Not-verified decision document';
}

export function SubmissionPackagePanel({
  submissionId,
  submissionReference,
  version,
}: Props) {
  const [
    downloadingPackage,
    setDownloadingPackage,
  ] = useState(false);

  const [
    downloadingDecision,
    setDownloadingDecision,
  ] = useState(false);

  const [
    message,
    setMessage,
  ] = useState('');

  const [
    review,
    setReview,
  ] = useState<
    VerificationReviewFeedback
  >(null);

  useEffect(() => {
    const controller =
      new AbortController();

    async function loadReview() {
      try {
        const result =
          await getVerificationFeedback(
            submissionId,
            controller.signal,
          );

        if (
          !controller.signal.aborted
        ) {
          setReview(
            result.review,
          );
        }
      } catch {
        if (
          !controller.signal.aborted
        ) {
          setReview(null);
        }
      }
    }

    void loadReview();

    return () =>
      controller.abort();
  }, [
    submissionId,
    version,
  ]);

  async function downloadPackage() {
    try {
      setDownloadingPackage(
        true,
      );

      setMessage('');

      try {
        const packageFile =
          await downloadVerificationSubmissionPackage(
            submissionId,
          );

        savePdf(
          packageFile.blob,
          packageFile.fileName,
        );

        return;
      } catch (error) {
        if (
          !(
            error instanceof
              VerificationPackageApiError &&
            error.status ===
              404
          )
        ) {
          throw error;
        }
      }

      await compileVerificationSubmissionPackage(
        submissionId,
      );

      const packageFile =
        await downloadVerificationSubmissionPackage(
          submissionId,
        );

      savePdf(
        packageFile.blob,
        packageFile.fileName,
      );
    } catch (error) {
      setMessage(
        verificationPackageMessage(
          error,
        ),
      );
    } finally {
      setDownloadingPackage(
        false,
      );
    }
  }

  async function downloadDecision() {
    try {
      setDownloadingDecision(
        true,
      );

      setMessage('');

      const decisionFile =
        await downloadVerificationDecisionLetter(
          submissionId,
        );

      savePdf(
        decisionFile.blob,
        decisionFile.fileName,
      );
    } catch (error) {
      setMessage(
        verificationPackageMessage(
          error,
        ),
      );
    } finally {
      setDownloadingDecision(
        false,
      );
    }
  }

  const hasDecision =
    review !== null &&
    review.review_status !==
      'in_review';

  return (
    <Panel
      title="Submission documents"
      subtitle="The frozen owner record and formal simulated reviewer response are kept together."
    >
      <div className="vh__review-package">
        <div className="vh__review-package-icon">
          PDF
        </div>

        <div className="vh__review-package-body">
          <strong>
            Owner submission package
          </strong>

          <p>
            {
              submissionReference
            }{' '}
            · Version {version}
          </p>

          <small>
            Your declaration and
            frozen evidence manifest
            submitted for review.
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

      {hasDecision ? (
        <>
          <div className="vh__review-package-note">
            <strong>
              Reviewer response available
            </strong>

            <span>
              {
                decisionLabel(
                  review,
                )
              }{' '}
              issued by{' '}
              {
                review.reviewer_name
              }.
            </span>
          </div>

          <div className="vh__review-package">
            <div className="vh__review-package-icon">
              PDF
            </div>

            <div className="vh__review-package-body">
              <strong>
                {
                  decisionLabel(
                    review,
                  )
                }
              </strong>

              <p>
                Decision:{' '}
                {review.review_status.replaceAll(
                  '_',
                  ' ',
                )}
              </p>

              <small>
                Formal simulated
                feedback for this
                exact submission
                version.
              </small>
            </div>

            <div className="vh__review-package-action">
              <Button
                variant="secondary"
                loading={
                  downloadingDecision
                }
                onClick={() =>
                  void downloadDecision()
                }
              >
                Download decision
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="vh__review-package-note">
          <strong>
            Reviewer response
          </strong>

          <span>
            The formal decision
            document will appear here
            after the simulated review
            is completed.
          </span>
        </div>
      )}

      {message && (
        <p
          className="vh__error"
          role="alert"
        >
          {message}
        </p>
      )}

      <p className="vh__field-note">
        These documents record the
        simulated workflow only. They
        do not provide legal approval
        or real authority
        certification.
      </p>
    </Panel>
  );
}