import { useState } from 'react';

import { Button, Panel } from '../../components/ui';

import {
  compileVerificationSubmissionPackage,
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
) {
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;

  document.body.append(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export function SubmissionPackagePanel({
  submissionId,
  submissionReference,
  version,
}: Props) {
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState('');

  async function downloadPackage() {
    try {
      setDownloading(true);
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
            error instanceof VerificationPackageApiError &&
            error.status === 404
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
      setMessage(verificationPackageMessage(error));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Panel
      title="Your submission package"
      subtitle="A clear record of what you submitted to the simulated reviewer."
    >
      <p className="vh__muted">
        This package records your declaration and the evidence
        attached to version {version} of{' '}
        {submissionReference}.
      </p>

      <p className="vh__field-note">
        It does not approve or verify the contents of your
        documents. It simply shows the reviewer what was
        submitted.
      </p>

      {message && (
        <p className="vh__error" role="alert">
          {message}
        </p>
      )}

      <div className="vh__form-actions">
        <Button
          variant="primary"
          loading={downloading}
          onClick={() => void downloadPackage()}
        >
          Download submission package
        </Button>
      </div>
    </Panel>
  );
}