import {
  supabaseAdmin,
} from '../lib/supabaseAdmin.js';

import {
  supabaseForUser,
} from '../lib/supabaseForUser.js';

const EVIDENCE_BUCKET =
  'vision-compliance-evidence';

const database =
  supabaseAdmin as any;

type DatabaseRow =
  Record<
    string,
    unknown
  >;

export type ReviewerCorrectiveEvidenceItem = {
  verification_corrective_evidence_id:
    number;
  verification_corrective_action_id:
    number;
  verification_submission_id:
    number;
  source_submission_version:
    number;
  frozen_submission_version:
    number;
  file_name:
    string;
  file_type:
    string;
  byte_size:
    number;
  correction_note:
    string;
  nerve_summary:
    string;
  uploaded_at:
    string;
};

export type ReviewerCorrectiveEvidenceDownload = {
  evidence:
    ReviewerCorrectiveEvidenceItem;
  bytes:
    Buffer;
};

export class ReviewerCorrectiveEvidenceError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'ReviewerCorrectiveEvidenceError';
  }
}

function record(
  value: unknown,
  message: string,
): DatabaseRow {
  if (
    typeof value !==
      'object' ||
    value === null ||
    Array.isArray(
      value,
    )
  ) {
    throw new ReviewerCorrectiveEvidenceError(
      502,
      message,
    );
  }

  return value as DatabaseRow;
}

function positiveInteger(
  value: unknown,
  message: string,
): number {
  if (
    typeof value !==
      'number' ||
    !Number.isInteger(
      value,
    ) ||
    value < 1
  ) {
    throw new ReviewerCorrectiveEvidenceError(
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
    typeof value !==
      'string' ||
    value.trim().length ===
      0
  ) {
    throw new ReviewerCorrectiveEvidenceError(
      502,
      message,
    );
  }

  return value;
}

function statusFor(
  code:
    | string
    | undefined,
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

  if (
    code === 'PT401'
  ) {
    return 401;
  }

  if (
    code === 'PT403' ||
    code === '42501'
  ) {
    return 403;
  }

  if (
    code === 'PT404'
  ) {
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

async function authorizeReviewer(
  accessToken: string,
  submissionId: number,
): Promise<{
  submissionVersion:
    number;
}> {
  const client =
    supabaseForUser(
      accessToken,
    );

  const {
    data,
    error,
  } =
    await client.rpc(
      'verification_reviewer_workspace',
      {
        p_operation:
          'submission.get',
        p_input: {
          id:
            submissionId,
        },
      },
    );

  if (error) {
    throw new ReviewerCorrectiveEvidenceError(
      statusFor(
        error.code,
      ),
      error.code?.startsWith(
        'PT',
      )
        ? error.message
        : 'Corrective evidence is temporarily unavailable.',
    );
  }

  const detail =
    record(
      data,
      'The reviewer submission details are unavailable.',
    );

  const submission =
    record(
      detail.submission,
      'The reviewer submission record is unavailable.',
    );

  const submissionVersion =
    positiveInteger(
      submission.current_version,
      'The current submission version is unavailable.',
    );

  const submissionStatus =
    requiredText(
      submission.status,
      'The submission status is unavailable.',
    );

  if (
    submissionStatus ===
    'draft'
  ) {
    throw new ReviewerCorrectiveEvidenceError(
      409,
      'Corrective evidence is available only after submission.',
    );
  }

  return {
    submissionVersion,
  };
}

function evidenceItem(
  value: unknown,
): ReviewerCorrectiveEvidenceItem {
  const item =
    record(
      value,
      'A corrective evidence record is invalid.',
    );

  return {
    verification_corrective_evidence_id:
      positiveInteger(
        item.verification_corrective_evidence_id,
        'The corrective evidence ID is invalid.',
      ),

    verification_corrective_action_id:
      positiveInteger(
        item.verification_corrective_action_id,
        'The corrective action ID is invalid.',
      ),

    verification_submission_id:
      positiveInteger(
        item.verification_submission_id,
        'The submission ID is invalid.',
      ),

    source_submission_version:
      positiveInteger(
        item.source_submission_version,
        'The source submission version is invalid.',
      ),

    frozen_submission_version:
      positiveInteger(
        item.frozen_submission_version,
        'The frozen submission version is invalid.',
      ),

    file_name:
      requiredText(
        item.file_name,
        'The corrective evidence file name is unavailable.',
      ),

    file_type:
      requiredText(
        item.file_type,
        'The corrective evidence file type is unavailable.',
      ),

    byte_size:
      positiveInteger(
        item.byte_size,
        'The corrective evidence file size is invalid.',
      ),

    correction_note:
      requiredText(
        item.correction_note,
        'The owner correction explanation is unavailable.',
      ),

    nerve_summary:
      requiredText(
        item.nerve_summary,
        'The NERVE correction summary is unavailable.',
      ),

    uploaded_at:
      requiredText(
        item.uploaded_at,
        'The corrective evidence upload date is unavailable.',
      ),
  };
}

export async function listReviewerCorrectiveEvidence(
  accessToken: string,
  submissionId: number,
): Promise<{
  submission_version:
    number;
  evidence:
    ReviewerCorrectiveEvidenceItem[];
}> {
  const authorization =
    await authorizeReviewer(
      accessToken,
      submissionId,
    );

  const {
    data,
    error,
  } =
    await database
      .from(
        'verification_corrective_evidence',
      )
      .select(
        [
          'verification_corrective_evidence_id',
          'verification_corrective_action_id',
          'verification_submission_id',
          'source_submission_version',
          'frozen_submission_version',
          'file_name',
          'file_type',
          'byte_size',
          'correction_note',
          'nerve_summary',
          'uploaded_at',
        ].join(','),
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .not(
        'frozen_submission_version',
        'is',
        null,
      )
      .lte(
        'frozen_submission_version',
        authorization
          .submissionVersion,
      )
      .order(
        'frozen_submission_version',
        {
          ascending:
            true,
        },
      )
      .order(
        'uploaded_at',
        {
          ascending:
            true,
        },
      );

  if (error) {
    throw new ReviewerCorrectiveEvidenceError(
      502,
      'The frozen corrective evidence could not be loaded.',
    );
  }

  const rows:
    DatabaseRow[] =
    (data ?? []) as
      DatabaseRow[];

  return {
    submission_version:
      authorization
        .submissionVersion,

    evidence:
      rows.map(
        (
          item:
            DatabaseRow,
        ) =>
          evidenceItem(
            item,
          ),
      ),
  };
}

export async function downloadReviewerCorrectiveEvidence(
  accessToken: string,
  submissionId: number,
  evidenceId: number,
): Promise<
  ReviewerCorrectiveEvidenceDownload
> {
  const authorization =
    await authorizeReviewer(
      accessToken,
      submissionId,
    );

  const {
    data,
    error,
  } =
    await database
      .from(
        'verification_corrective_evidence',
      )
      .select(
        [
          'verification_corrective_evidence_id',
          'verification_corrective_action_id',
          'verification_submission_id',
          'source_submission_version',
          'frozen_submission_version',
          'file_name',
          'file_type',
          'byte_size',
          'storage_path',
          'correction_note',
          'nerve_summary',
          'uploaded_at',
        ].join(','),
      )
      .eq(
        'verification_corrective_evidence_id',
        evidenceId,
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .not(
        'frozen_submission_version',
        'is',
        null,
      )
      .lte(
        'frozen_submission_version',
        authorization
          .submissionVersion,
      )
      .maybeSingle();

  if (error) {
    throw new ReviewerCorrectiveEvidenceError(
      502,
      'The corrective evidence record could not be read.',
    );
  }

  if (!data) {
    throw new ReviewerCorrectiveEvidenceError(
      404,
      'The corrective evidence file is not part of this submission history.',
    );
  }

  const row =
    data as DatabaseRow;

  const evidence =
    evidenceItem(
      row,
    );

  const storagePath =
    requiredText(
      row.storage_path,
      'The corrective evidence storage path is unavailable.',
    );

  const {
    data: storedFile,
    error:
      downloadError,
  } =
    await database
      .storage
      .from(
        EVIDENCE_BUCKET,
      )
      .download(
        storagePath,
      );

  if (
    downloadError ||
    !storedFile
  ) {
    throw new ReviewerCorrectiveEvidenceError(
      502,
      'The corrective evidence file could not be downloaded. Please try again.',
    );
  }

  return {
    evidence,

    bytes:
      Buffer.from(
        await storedFile
          .arrayBuffer(),
      ),
  };
}