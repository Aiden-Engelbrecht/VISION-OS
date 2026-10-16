import {
  createHash,
  randomUUID,
} from 'node:crypto';

import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

const BUCKET =
  'vision-compliance-evidence';

const MAX_BYTES =
  10 * 1024 * 1024;

const PDF_TYPE =
  'application/pdf';

const PNG_TYPE =
  'image/png';

const JPEG_TYPE =
  'image/jpeg';

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ALLOWED_TYPES =
  new Set([
    PDF_TYPE,
    PNG_TYPE,
    JPEG_TYPE,
    DOCX_TYPE,
  ]);

const database =
  supabaseAdmin as any;

export type CorrectiveEvidenceItem = {
  verification_corrective_evidence_id: number;
  verification_corrective_action_id: number;
  verification_submission_id: number;
  source_submission_version: number;
  frozen_submission_version: number | null;
  file_name: string;
  file_type: string;
  byte_size: number;
  correction_note: string;
  nerve_summary: string;
  uploaded_at: string;
};

type AuthorizedAction = {
  actionId: number;
  businessId: number;
  submissionId: number;
  submissionVersion: number;
  status:
    | 'open'
    | 'in_progress'
    | 'completed';
  userId: number;
};

export class VerificationCorrectiveEvidenceError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'VerificationCorrectiveEvidenceError';
  }
}

function record(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      message,
    );
  }

  return value as Record<
    string,
    unknown
  >;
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
    throw new VerificationCorrectiveEvidenceError(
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
    throw new VerificationCorrectiveEvidenceError(
      502,
      message,
    );
  }

  return value;
}

function nullablePositiveInteger(
  value: unknown,
): number | null {
  if (
    value === null ||
    value === undefined
  ) {
    return null;
  }

  return positiveInteger(
    value,
    'The frozen submission version is invalid.',
  );
}

function statusFor(
  code: string | undefined,
): number {
  if (
    code === 'PT400' ||
    code === '22001' ||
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

async function authorizeAction(
  accessToken: string,
  actionId: number,
): Promise<AuthorizedAction> {
  const {
    data: actionData,
    error: actionError,
  } = await database
    .from(
      'verification_corrective_action',
    )
    .select(
      [
        'verification_corrective_action_id',
        'business_id',
        'verification_submission_id',
        'submission_version',
        'status',
      ].join(','),
    )
    .eq(
      'verification_corrective_action_id',
      actionId,
    )
    .maybeSingle();

  if (
    actionError ||
    !actionData
  ) {
    throw new VerificationCorrectiveEvidenceError(
      actionError ? 502 : 404,
      actionError
        ? 'The corrective action could not be read.'
        : 'Verification corrective action not found.',
    );
  }

  const submissionId =
    positiveInteger(
      actionData.verification_submission_id,
      'The linked submission ID is invalid.',
    );

  const client =
    supabaseForUser(
      accessToken,
    );

  const {
    data: feedbackData,
    error: feedbackError,
  } = await client.rpc(
    'verification_corrective_workspace',
    {
      p_operation:
        'submission.feedback',
      p_input: {
        id: submissionId,
      },
    },
  );

  if (feedbackError) {
    throw new VerificationCorrectiveEvidenceError(
      statusFor(
        feedbackError.code,
      ),
      feedbackError.code?.startsWith(
        'PT',
      )
        ? feedbackError.message
        : 'Corrective evidence is temporarily unavailable.',
    );
  }

  const feedback =
    record(
      feedbackData,
      'The corrective-action response is invalid.',
    );

  const feedbackAction =
    record(
      feedback.action,
      'The corrective action is unavailable.',
    );

  if (
    positiveInteger(
      feedbackAction.verification_corrective_action_id,
      'The corrective action ID is invalid.',
    ) !== actionId
  ) {
    throw new VerificationCorrectiveEvidenceError(
      404,
      'Corrective action not found.',
    );
  }

  const {
    data: authData,
    error: authError,
  } = await supabaseAdmin.auth.getUser(
    accessToken,
  );

  if (
    authError ||
    !authData.user
  ) {
    throw new VerificationCorrectiveEvidenceError(
      401,
      'Please sign in again.',
    );
  }

  const {
    data: systemUser,
    error: userError,
  } = await database
    .from('system_user')
    .select(
      'user_id, business_id',
    )
    .eq(
      'auth_user_id',
      authData.user.id,
    )
    .eq(
      'is_active',
      true,
    )
    .maybeSingle();

  if (
    userError ||
    !systemUser
  ) {
    throw new VerificationCorrectiveEvidenceError(
      userError ? 502 : 403,
      userError
        ? 'The owner account could not be checked.'
        : 'The active owner account is unavailable.',
    );
  }

  const businessId =
    positiveInteger(
      actionData.business_id,
      'The corrective-action business is invalid.',
    );

  if (
    positiveInteger(
      systemUser.business_id,
      'The user business is invalid.',
    ) !== businessId
  ) {
    throw new VerificationCorrectiveEvidenceError(
      403,
      'This corrective action belongs to another business.',
    );
  }

  const actionStatus =
    requiredText(
      actionData.status,
      'The corrective-action status is invalid.',
    );

  if (
    actionStatus !== 'open' &&
    actionStatus !==
      'in_progress' &&
    actionStatus !==
      'completed'
  ) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The corrective-action status is invalid.',
    );
  }

  return {
    actionId,
    businessId,
    submissionId,
    submissionVersion:
      positiveInteger(
        actionData.submission_version,
        'The submission version is invalid.',
      ),
    status: actionStatus,
    userId:
      positiveInteger(
        systemUser.user_id,
        'The user ID is invalid.',
      ),
  };
}

function evidenceItem(
  value: unknown,
): CorrectiveEvidenceItem {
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
      nullablePositiveInteger(
        item.frozen_submission_version,
      ),
    file_name:
      requiredText(
        item.file_name,
        'The evidence file name is invalid.',
      ),
    file_type:
      requiredText(
        item.file_type,
        'The evidence file type is invalid.',
      ),
    byte_size:
      positiveInteger(
        item.byte_size,
        'The evidence file size is invalid.',
      ),
    correction_note:
      requiredText(
        item.correction_note,
        'The correction note is invalid.',
      ),
    nerve_summary:
      requiredText(
        item.nerve_summary,
        'The NERVE summary is invalid.',
      ),
    uploaded_at:
      requiredText(
        item.uploaded_at,
        'The evidence upload date is invalid.',
      ),
  };
}

function validateUpload(
  fileName: string,
  fileType: string,
  correctionNote: string,
  bytes: Buffer,
): void {
  if (
    fileName.trim().length < 1 ||
    fileName.trim().length > 255
  ) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'The file name must contain 1 to 255 characters.',
    );
  }

  if (
    !ALLOWED_TYPES.has(
      fileType,
    )
  ) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'Upload a PDF, PNG, JPEG or Microsoft Word document.',
    );
  }

  if (
    correctionNote.trim().length <
      20 ||
    correctionNote.trim().length >
      1500
  ) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'Explain the correction using 20 to 1500 characters.',
    );
  }

  if (
    bytes.length < 1 ||
    bytes.length > MAX_BYTES
  ) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'The evidence file must be no larger than 10 MiB.',
    );
  }

  const valid =
    fileType === PDF_TYPE
      ? bytes
          .subarray(0, 5)
          .toString('ascii') ===
        '%PDF-'
      : fileType === PNG_TYPE
        ? bytes
            .subarray(0, 8)
            .equals(
              Buffer.from([
                0x89,
                0x50,
                0x4e,
                0x47,
                0x0d,
                0x0a,
                0x1a,
                0x0a,
              ]),
            )
        : fileType === JPEG_TYPE
          ? bytes.length >= 3 &&
            bytes[0] === 0xff &&
            bytes[1] === 0xd8 &&
            bytes[2] === 0xff
          : bytes.length >= 4 &&
            bytes[0] === 0x50 &&
            bytes[1] === 0x4b &&
            bytes[2] === 0x03 &&
            bytes[3] === 0x04;

  if (!valid) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'The file content does not match its selected file type.',
    );
  }
}

function safeFileName(
  value: string,
): string {
  const result =
    value
      .trim()
      .replace(
        /[^a-zA-Z0-9._-]+/g,
        '-',
      )
      .replace(
        /-+/g,
        '-',
      )
      .slice(0, 120);

  return result || 'evidence';
}

function createNerveSummary(
  fileName: string,
  correctionNote: string,
): string {
  return [
    'VISION-OS NERVE recorded this file as corrective evidence.',
    `The owner states: ${correctionNote.trim()}`,
    `Supporting document: ${fileName.trim()}.`,
    'The external reviewer must still inspect the file and decide whether the correction is sufficient.',
  ].join(' ');
}

export async function listCorrectiveEvidence(
  accessToken: string,
  actionId: number,
): Promise<{
  evidence: CorrectiveEvidenceItem[];
}> {
  await authorizeAction(
    accessToken,
    actionId,
  );

  const {
    data,
    error,
  } = await database
    .from(
      'verification_corrective_evidence',
    )
    .select('*')
    .eq(
      'verification_corrective_action_id',
      actionId,
    )
    .order(
      'uploaded_at',
      {
        ascending: true,
      },
    );

  if (error) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'Corrective evidence could not be loaded.',
    );
  }

  return {
    evidence:
      (data ?? []).map(
        evidenceItem,
      ),
  };
}

export async function uploadCorrectiveEvidence(
  accessToken: string,
  actionId: number,
  input: {
    fileName: string;
    fileType: string;
    correctionNote: string;
    bytes: Buffer;
  },
): Promise<{
  evidence: CorrectiveEvidenceItem;
}> {
  const action =
    await authorizeAction(
      accessToken,
      actionId,
    );

  if (
    action.status ===
    'completed'
  ) {
    throw new VerificationCorrectiveEvidenceError(
      409,
      'Completed corrective actions cannot accept more evidence.',
    );
  }

  validateUpload(
    input.fileName,
    input.fileType,
    input.correctionNote,
    input.bytes,
  );

  const storagePath = [
    `business-${action.businessId}`,
    `submission-${action.submissionId}`,
    `corrective-action-${action.actionId}`,
    randomUUID(),
    safeFileName(
      input.fileName,
    ),
  ].join('/');

  const hash =
    createHash('sha256')
      .update(input.bytes)
      .digest('hex');

  const {
    error: uploadError,
  } = await database
    .storage
    .from(BUCKET)
    .upload(
      storagePath,
      input.bytes,
      {
        cacheControl: '0',
        contentType:
          input.fileType,
        upsert: false,
      },
    );

  if (uploadError) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      `The evidence upload failed: ${uploadError.message}`,
    );
  }

  const {
    data,
    error,
  } = await database
    .from(
      'verification_corrective_evidence',
    )
    .insert({
      business_id:
        action.businessId,
      verification_submission_id:
        action.submissionId,
      verification_corrective_action_id:
        action.actionId,
      source_submission_version:
        action.submissionVersion,
      file_name:
        input.fileName.trim(),
      file_type:
        input.fileType,
      byte_size:
        input.bytes.length,
      storage_path:
        storagePath,
      content_sha256:
        hash,
      correction_note:
        input.correctionNote.trim(),
      nerve_summary:
        createNerveSummary(
          input.fileName,
          input.correctionNote,
        ),
      uploaded_by:
        action.userId,
    })
    .select('*')
    .single();

  if (
    error ||
    !data
  ) {
    await database
      .storage
      .from(BUCKET)
      .remove([
        storagePath,
      ]);

    throw new VerificationCorrectiveEvidenceError(
      502,
      'The corrective evidence record could not be saved.',
    );
  }

  await database
    .from(
      'verification_submission_event',
    )
    .insert({
      verification_submission_id:
        action.submissionId,
      submission_version:
        action.submissionVersion,
      event_type:
        'returned_for_action',
      event_summary:
        `Corrective evidence attached: ${input.fileName.trim()}.`,
      actor_user_id:
        action.userId,
    });

  return {
    evidence:
      evidenceItem(data),
  };
}

export async function downloadCorrectiveEvidence(
  accessToken: string,
  actionId: number,
  evidenceId: number,
): Promise<{
  evidence: CorrectiveEvidenceItem;
  bytes: Buffer;
}> {
  await authorizeAction(
    accessToken,
    actionId,
  );

  const {
    data,
    error,
  } = await database
    .from(
      'verification_corrective_evidence',
    )
    .select('*')
    .eq(
      'verification_corrective_evidence_id',
      evidenceId,
    )
    .eq(
      'verification_corrective_action_id',
      actionId,
    )
    .maybeSingle();

  if (error) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The evidence record could not be read.',
    );
  }

  if (!data) {
    throw new VerificationCorrectiveEvidenceError(
      404,
      'Corrective evidence not found.',
    );
  }

  const {
    data: storedFile,
    error: downloadError,
  } = await database
    .storage
    .from(BUCKET)
    .download(
      requiredText(
        data.storage_path,
        'The evidence storage path is invalid.',
      ),
    );

  if (
    downloadError ||
    !storedFile
  ) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The evidence file could not be downloaded.',
    );
  }

  return {
    evidence:
      evidenceItem(data),
    bytes:
      Buffer.from(
        await storedFile.arrayBuffer(),
      ),
  };
}

export async function deleteCorrectiveEvidence(
  accessToken: string,
  actionId: number,
  evidenceId: number,
): Promise<void> {
  const action =
    await authorizeAction(
      accessToken,
      actionId,
    );

  if (
    action.status ===
    'completed'
  ) {
    throw new VerificationCorrectiveEvidenceError(
      409,
      'Completed corrective-action evidence cannot be deleted.',
    );
  }

  const {
    data,
    error,
  } = await database
    .from(
      'verification_corrective_evidence',
    )
    .select(
      'storage_path, frozen_submission_version',
    )
    .eq(
      'verification_corrective_evidence_id',
      evidenceId,
    )
    .eq(
      'verification_corrective_action_id',
      actionId,
    )
    .maybeSingle();

  if (error) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The evidence record could not be read.',
    );
  }

  if (!data) {
    throw new VerificationCorrectiveEvidenceError(
      404,
      'Corrective evidence not found.',
    );
  }

  if (
    data.frozen_submission_version !==
    null
  ) {
    throw new VerificationCorrectiveEvidenceError(
      409,
      'Frozen corrective evidence cannot be deleted.',
    );
  }

  const storagePath =
    requiredText(
      data.storage_path,
      'The evidence storage path is invalid.',
    );

  const {
    error: storageError,
  } = await database
    .storage
    .from(BUCKET)
    .remove([
      storagePath,
    ]);

  if (storageError) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The evidence file could not be removed.',
    );
  }

  const {
    error: deleteError,
  } = await database
    .from(
      'verification_corrective_evidence',
    )
    .delete()
    .eq(
      'verification_corrective_evidence_id',
      evidenceId,
    )
    .eq(
      'verification_corrective_action_id',
      actionId,
    );

  if (deleteError) {
    throw new VerificationCorrectiveEvidenceError(
      502,
      'The evidence record could not be removed.',
    );
  }
}