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

export type ReviewerEvidenceItem = {
  verification_submission_evidence_id:
    number;
  document_id:
    number;
  requirement_id:
    number;
  requirement_title:
    string;
  file_name:
    string;
  file_type:
    string;
  document_version_number:
    number;
  uploaded_at:
    string;
  captured_at:
    string;
};

export type ReviewerEvidenceDownload = {
  evidence:
    ReviewerEvidenceItem;
  bytes:
    Buffer;
};

export class ReviewerEvidenceError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'ReviewerEvidenceError';
  }
}

function record(
  value: unknown,
  message =
    'The frozen evidence data is unavailable.',
): DatabaseRow {
  if (
    typeof value !==
      'object' ||
    value === null ||
    Array.isArray(
      value,
    )
  ) {
    throw new ReviewerEvidenceError(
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
    throw new ReviewerEvidenceError(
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
    throw new ReviewerEvidenceError(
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
    throw new ReviewerEvidenceError(
      statusFor(
        error.code,
      ),
      error.code?.startsWith(
        'PT',
      )
        ? error.message
        : 'The frozen evidence is temporarily unavailable.',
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
      'The frozen submission version is unavailable.',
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
    throw new ReviewerEvidenceError(
      409,
      'Evidence is frozen only after the owner submits the verification.',
    );
  }

  return {
    submissionVersion,
  };
}

async function requirementTitles(
  requirementIds:
    number[],
): Promise<
  Map<number, string>
> {
  const titles =
    new Map<
      number,
      string
    >();

  if (
    requirementIds.length ===
    0
  ) {
    return titles;
  }

  const {
    data,
    error,
  } =
    await database
      .from(
        'compliance_requirement',
      )
      .select(
        [
          'requirement_id',
          'requirement_title',
        ].join(','),
      )
      .in(
        'requirement_id',
        requirementIds,
      );

  if (error) {
    throw new ReviewerEvidenceError(
      502,
      'The evidence requirement names could not be read.',
    );
  }

  const rows:
    DatabaseRow[] =
    (data ?? []) as
      DatabaseRow[];

  for (
    const item of rows
  ) {
    const requirementId =
      positiveInteger(
        item.requirement_id,
        'An evidence requirement ID is invalid.',
      );

    titles.set(
      requirementId,
      requiredText(
        item.requirement_title,
        'An evidence requirement name is invalid.',
      ),
    );
  }

  return titles;
}

function evidenceItem(
  value: unknown,
  titles:
    Map<number, string>,
): ReviewerEvidenceItem {
  const item =
    record(
      value,
      'A frozen evidence record is invalid.',
    );

  const requirementId =
    positiveInteger(
      item.requirement_id,
      'An evidence requirement ID is invalid.',
    );

  return {
    verification_submission_evidence_id:
      positiveInteger(
        item.verification_submission_evidence_id,
        'The frozen evidence ID is invalid.',
      ),

    document_id:
      positiveInteger(
        item.document_id,
        'The source document ID is invalid.',
      ),

    requirement_id:
      requirementId,

    requirement_title:
      titles.get(
        requirementId,
      ) ??
      `Requirement #${requirementId}`,

    file_name:
      requiredText(
        item.file_name,
        'The evidence file name is unavailable.',
      ),

    file_type:
      requiredText(
        item.file_type,
        'The evidence file type is unavailable.',
      ),

    document_version_number:
      positiveInteger(
        item.document_version_number,
        'The evidence document version is invalid.',
      ),

    uploaded_at:
      requiredText(
        item.uploaded_at,
        'The evidence upload date is unavailable.',
      ),

    captured_at:
      requiredText(
        item.captured_at,
        'The evidence capture date is unavailable.',
      ),
  };
}

export async function listReviewerEvidence(
  accessToken: string,
  submissionId: number,
): Promise<{
  submission_version:
    number;
  evidence:
    ReviewerEvidenceItem[];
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
        'verification_submission_evidence',
      )
      .select(
        [
          'verification_submission_evidence_id',
          'document_id',
          'requirement_id',
          'file_name',
          'file_type',
          'document_version_number',
          'uploaded_at',
          'captured_at',
        ].join(','),
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .eq(
        'submission_version',
        authorization
          .submissionVersion,
      )
      .order(
        'requirement_id',
        {
          ascending:
            true,
        },
      )
      .order(
        'file_name',
        {
          ascending:
            true,
        },
      );

  if (error) {
    throw new ReviewerEvidenceError(
      502,
      'The frozen evidence manifest could not be read.',
    );
  }

  const rows:
    DatabaseRow[] =
    (data ?? []) as
      DatabaseRow[];

  const requirementIds:
    number[] = [
      ...new Set<number>(
        rows.map(
          (
            item:
              DatabaseRow,
          ): number =>
            positiveInteger(
              item.requirement_id,
              'An evidence requirement ID is invalid.',
            ),
        ),
      ),
    ];

  const titles =
    await requirementTitles(
      requirementIds,
    );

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
            titles,
          ),
      ),
  };
}

export async function downloadReviewerEvidence(
  accessToken: string,
  submissionId: number,
  evidenceId: number,
): Promise<
  ReviewerEvidenceDownload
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
        'verification_submission_evidence',
      )
      .select(
        [
          'verification_submission_evidence_id',
          'document_id',
          'requirement_id',
          'file_name',
          'file_type',
          'storage_path',
          'document_version_number',
          'uploaded_at',
          'captured_at',
        ].join(','),
      )
      .eq(
        'verification_submission_evidence_id',
        evidenceId,
      )
      .eq(
        'verification_submission_id',
        submissionId,
      )
      .eq(
        'submission_version',
        authorization
          .submissionVersion,
      )
      .maybeSingle();

  if (error) {
    throw new ReviewerEvidenceError(
      502,
      'The frozen evidence record could not be read.',
    );
  }

  if (!data) {
    throw new ReviewerEvidenceError(
      404,
      'The evidence file is not part of this frozen submission version.',
    );
  }

  const row =
    data as DatabaseRow;

  const requirementId =
    positiveInteger(
      row.requirement_id,
      'The evidence requirement ID is invalid.',
    );

  const titles =
    await requirementTitles(
      [
        requirementId,
      ],
    );

  const evidence =
    evidenceItem(
      row,
      titles,
    );

  const storagePath =
    requiredText(
      row.storage_path,
      'The frozen evidence storage path is unavailable.',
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
    throw new ReviewerEvidenceError(
      502,
      'The frozen evidence file could not be downloaded. Please try again.',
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