import * as z from 'zod';

import {
  supabase,
} from './supabase';

const BASE =
  '/api/verification-hub';

const id =
  z.number()
    .int()
    .positive();

const timestamp =
  z.string()
    .refine(
      (value) =>
        Number.isFinite(
          Date.parse(value),
        ),
      'Invalid timestamp',
    );

export const CorrectiveEvidenceSchema =
  z.object({
    verification_corrective_evidence_id:
      id,
    verification_corrective_action_id:
      id,
    verification_submission_id:
      id,
    source_submission_version:
      z.number()
        .int()
        .positive(),
    frozen_submission_version:
      z.number()
        .int()
        .positive()
        .nullable(),
    file_name:
      z.string(),
    file_type:
      z.string(),
    byte_size:
      z.number()
        .int()
        .positive(),
    correction_note:
      z.string(),
    nerve_summary:
      z.string(),
    uploaded_at:
      timestamp,
  });

export type CorrectiveEvidence =
  z.infer<
    typeof CorrectiveEvidenceSchema
  >;

const ListSchema =
  z.object({
    evidence:
      z.array(
        CorrectiveEvidenceSchema,
      ),
  });

const ItemSchema =
  z.object({
    evidence:
      CorrectiveEvidenceSchema,
  });

const DeleteSchema =
  z.object({
    deleted:
      z.literal(true),
  });

export class CorrectiveEvidenceApiError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'CorrectiveEvidenceApiError';
  }
}

async function accessToken():
Promise<string> {
  const {
    data,
    error,
  } =
    await supabase.auth.getSession();

  if (
    error ||
    !data.session
  ) {
    throw new CorrectiveEvidenceApiError(
      401,
      'Please sign out and sign in again.',
    );
  }

  return data.session
    .access_token;
}

async function message(
  response: Response,
): Promise<string> {
  const payload: unknown =
    await response
      .json()
      .catch(
        () => null,
      );

  const parsed =
    z.object({
      error:
        z.string(),
    }).safeParse(payload);

  return parsed.success
    ? parsed.data.error
    : `Request failed with status ${response.status}.`;
}

async function authenticatedFetch(
  path: string,
  init:
    RequestInit = {},
): Promise<Response> {
  let response: Response;

  try {
    response =
      await fetch(
        path,
        {
          ...init,
          headers: {
            Authorization:
              `Bearer ${await accessToken()}`,
            ...init.headers,
          },
          cache:
            'no-store',
        },
      );
  } catch (cause) {
    throw new CorrectiveEvidenceApiError(
      0,
      'Cannot reach the backend. Check that Express is running.',
    );
  }

  if (!response.ok) {
    throw new CorrectiveEvidenceApiError(
      response.status,
      await message(
        response,
      ),
    );
  }

  return response;
}

export async function listCorrectiveEvidence(
  actionId: number,
  signal?: AbortSignal,
): Promise<CorrectiveEvidence[]> {
  const response =
    await authenticatedFetch(
      `${BASE}/corrective-actions/${actionId}/evidence`,
      {
        signal,
      },
    );

  const payload: unknown =
    await response.json();

  const parsed =
    ListSchema.safeParse(
      payload,
    );

  if (!parsed.success) {
    throw new CorrectiveEvidenceApiError(
      0,
      'The backend returned an unexpected evidence response.',
    );
  }

  return parsed.data
    .evidence;
}

export async function uploadCorrectiveEvidence(
  actionId: number,
  file: File,
  correctionNote: string,
): Promise<CorrectiveEvidence> {
  const response =
    await authenticatedFetch(
      `${BASE}/corrective-actions/${actionId}/evidence`,
      {
        method:
          'POST',
        headers: {
          'Content-Type':
            'application/octet-stream',
          'X-File-Name':
            encodeURIComponent(
              file.name,
            ),
          'X-File-Type':
            file.type,
          'X-Correction-Note':
            encodeURIComponent(
              correctionNote.trim(),
            ),
        },
        body:
          file,
      },
    );

  const payload: unknown =
    await response.json();

  const parsed =
    ItemSchema.safeParse(
      payload,
    );

  if (!parsed.success) {
    throw new CorrectiveEvidenceApiError(
      0,
      'The backend returned an unexpected upload response.',
    );
  }

  return parsed.data
    .evidence;
}

export async function deleteCorrectiveEvidence(
  actionId: number,
  evidenceId: number,
): Promise<void> {
  const response =
    await authenticatedFetch(
      `${BASE}/corrective-actions/${actionId}/evidence/${evidenceId}`,
      {
        method:
          'DELETE',
      },
    );

  const payload: unknown =
    await response.json();

  const parsed =
    DeleteSchema.safeParse(
      payload,
    );

  if (!parsed.success) {
    throw new CorrectiveEvidenceApiError(
      0,
      'The backend returned an unexpected delete response.',
    );
  }
}

export async function downloadCorrectiveEvidence(
  actionId: number,
  evidence:
    CorrectiveEvidence,
): Promise<void> {
  const response =
    await authenticatedFetch(
      `${BASE}/corrective-actions/${actionId}/evidence/${evidence.verification_corrective_evidence_id}/download`,
    );

  const blob =
    await response.blob();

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
    evidence.file_name;

  document.body.appendChild(
    link,
  );

  link.click();
  link.remove();

  URL.revokeObjectURL(
    url,
  );
}

export function correctiveEvidenceMessage(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'The corrective evidence request could not be completed.';
}