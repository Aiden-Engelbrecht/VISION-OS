import { useState } from 'react';

import {
  Button,
  Panel,
} from '../../components/ui';

import {
  downloadReviewerPackage,
  reviewerMessage,
} from '../../lib/verificationReviewerApi';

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
    URL.createObjectURL(blob);

  const link =
    document.createElement('a');

  link.href = url;
  link.download = fileName;

  document.body.append(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export function ReviewerSubmissionPackagePanel({
  submissionId,
  submissionReference,
  version,
}: Props) {
  const [
    downloading,
    setDownloading,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState('');

  async function downloadPackage() {
    try {
      setDownloading(true);
      setError('');

      const packageFile =
        await downloadReviewerPackage(
          submissionId,
        );

      savePdf(
        packageFile.blob,
        packageFile.fileName,
      );
    } catch (nextError) {
      setError(
        reviewerMessage(nextError),
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Panel
      title="Owner submission package"
      subtitle="The exact frozen record supplied for this simulated review."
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
            Submission version {version}
          </p>

          <small>
            Includes the owner declaration and
            frozen evidence manifest for this
            version.
          </small>
        </div>

        <div className="vh__review-package-action">
          <Button
            variant="primary"
            loading={downloading}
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
          Downloading this file does not change
          the submission, its evidence or its
          review status.
        </span>
      </div>

      {error && (
        <p
          className="vh__error"
          role="alert"
        >
          {error}
        </p>
      )}
    </Panel>
  );
}