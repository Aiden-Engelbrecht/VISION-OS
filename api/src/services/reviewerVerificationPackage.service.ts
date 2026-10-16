import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

const PACKAGE_BUCKET = 'vision-verification-packages';

const OWNER_PACKAGE_TYPE = 'owner_submission_package';

const database = supabaseAdmin as any;

export type ReviewerPackageArtifact = {
  verification_package_document_id: number;
  file_name: string;
  generated_at: string;
  submission_version: number;
};

export type ReviewerPackageDownload = {
  artifact: ReviewerPackageArtifact;
  bytes: Buffer;
};

export class ReviewerVerificationPackageError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ReviewerVerificationPackageError';
  }
}

function record(
  value: unknown,
  message = 'The verification package data is unavailable.',
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new ReviewerVerificationPackageError(
      502,
      message,
    );
  }

  return value as Record<string, unknown>;
}

function positiveInteger(
  value: unknown,
  message: string,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1
  ) {
    throw new ReviewerVerificationPackageError(
      502,
      message,
    );
  }

  return value;
}

function requiredText(
  value: unknown,
  message: string,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0
  ) {
    throw new ReviewerVerificationPackageError(
      502,
      message,
    );
  }

  return value;
}

function statusForDatabaseError(
  code: string | undefined,
): number {
  if (
    code === 'PT400' ||
    code === '22001' ||
    code === '22007' ||
    code === '22008' ||
    code === '22P02' ||
    code === '23514'
  ) {
    return 400;
  }

  if (code === 'PT401') {
    return 401;
  }

  if (
    code === 'PT403' ||
    code === '42501'
  ) {
    return 403;
  }

  if (code === 'PT404') {
    return 404;
  }

  if (
    code === 'PT409' ||
    code === '23505'
  ) {
    return 409;
  }

  return 502;
}

async function authorizeReviewerAccess(
  accessToken: string,
  submissionId: number,
): Promise<{
  submissionVersion: number;
}> {
  const client = supabaseForUser(accessToken);

  const { data, error } = await client.rpc(
    'verification_reviewer_workspace',
    {
      p_operation: 'submission.get',
      p_input: {
        id: submissionId,
      },
    },
  );

  if (error) {
    throw new ReviewerVerificationPackageError(
      statusForDatabaseError(error.code),
      error.code?.startsWith('PT')
        ? error.message
        : 'The reviewer package is temporarily unavailable.',
    );
  }

  const detail = record(
    data,
    'The reviewer submission details are unavailable.',
  );

  const submission = record(
    detail.submission,
    'The reviewer submission record is unavailable.',
  );

  const submissionVersion = positiveInteger(
    submission.current_version,
    'The submitted package version is unavailable.',
  );

  const submissionStatus = requiredText(
    submission.status,
    'The submission status is unavailable.',
  );

  if (submissionStatus === 'draft') {
    throw new ReviewerVerificationPackageError(
      409,
      'This submission has not been sent for review.',
    );
  }

  return {
    submissionVersion,
  };
}

async function findFrozenPackage(
  submissionId: number,
  submissionVersion: number,
): Promise<{
  artifact: ReviewerPackageArtifact;
  storagePath: string;
}> {
  const {
    data: packageRecord,
    error: packageError,
  } = await database
    .from('verification_package_document')
    .select(
      [
        'verification_package_document_id',
        'file_name',
        'generated_at',
        'submission_version',
        'storage_path',
      ].join(','),
    )
    .eq(
      'verification_submission_id',
      submissionId,
    )
    .eq(
      'submission_version',
      submissionVersion,
    )
    .eq(
      'package_document_type',
      OWNER_PACKAGE_TYPE,
    )
    .maybeSingle();

  if (packageError) {
    throw new ReviewerVerificationPackageError(
      502,
      'The frozen submission package record could not be read.',
    );
  }

  if (!packageRecord) {
    throw new ReviewerVerificationPackageError(
      404,
      'The frozen owner submission package is not available yet.',
    );
  }

  const artifact: ReviewerPackageArtifact = {
    verification_package_document_id:
      positiveInteger(
        packageRecord.verification_package_document_id,
        'The package record ID is invalid.',
      ),
    file_name: requiredText(
      packageRecord.file_name,
      'The package file name is unavailable.',
    ),
    generated_at: requiredText(
      packageRecord.generated_at,
      'The package generation date is unavailable.',
    ),
    submission_version: positiveInteger(
      packageRecord.submission_version,
      'The package version is invalid.',
    ),
  };

  const storagePath = requiredText(
    packageRecord.storage_path,
    'The package storage path is unavailable.',
  );

  return {
    artifact,
    storagePath,
  };
}

export async function downloadReviewerSubmissionPackage(
  accessToken: string,
  submissionId: number,
): Promise<ReviewerPackageDownload> {
  const authorization =
    await authorizeReviewerAccess(
      accessToken,
      submissionId,
    );

  const {
    artifact,
    storagePath,
  } = await findFrozenPackage(
    submissionId,
    authorization.submissionVersion,
  );

  const {
    data: storedFile,
    error: downloadError,
  } = await database
    .storage
    .from(PACKAGE_BUCKET)
    .download(storagePath);

  if (
    downloadError ||
    !storedFile
  ) {
    throw new ReviewerVerificationPackageError(
      502,
      'The frozen submission package could not be downloaded. Please try again.',
    );
  }

  return {
    artifact,
    bytes: Buffer.from(
      await storedFile.arrayBuffer(),
    ),
  };
}