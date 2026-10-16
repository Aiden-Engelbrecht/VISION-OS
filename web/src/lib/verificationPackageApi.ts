import * as z from 'zod';

import { supabase } from './supabase';

const VERIFICATION_PACKAGES_BASE =
  '/api/verification-packages';

const id =
  z.number().int().positive();

const timestamp =
  z.string().refine(
    (value) =>
      Number.isFinite(
        Date.parse(value),
      ),
    'Invalid timestamp',
  );

export const VerificationPackageArtifactSchema =
  z.object({
    verification_package_document_id:
      id,
    file_name:
      z.string(),
    generated_at:
      timestamp,
    submission_version:
      z
        .number()
        .int()
        .positive(),
  });

const VerificationPackageResponseSchema =
  z.object({
    package:
      VerificationPackageArtifactSchema,
  });

export type VerificationPackageArtifact =
  z.infer<
    typeof VerificationPackageArtifactSchema
  >;

export class VerificationPackageApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(
      message,
      options,
    );

    this.name =
      'VerificationPackageApiError';
  }
}

async function authenticatedFetch(
  path: string,
  options:
    RequestInit = {},
): Promise<Response> {
  const {
    data,
    error,
  } =
    await supabase.auth.getSession();

  if (
    error ||
    !data.session
  ) {
    throw new VerificationPackageApiError(
      401,
      'Please sign out and sign in again.',
      error
        ? { cause: error }
        : undefined,
    );
  }

  let response: Response;

  try {
    response =
      await fetch(
        path,
        {
          ...options,
          headers: {
            Authorization:
              `Bearer ${data.session.access_token}`,
            ...(options.headers ??
              {}),
          },
          cache:
            'no-store',
        },
      );
  } catch (cause) {
    throw new VerificationPackageApiError(
      0,
      'Cannot reach the backend. Check that Express is running, then refresh.',
      { cause },
    );
  }

  if (!response.ok) {
    const payload: unknown =
      await response
        .json()
        .catch(
          () => null,
        );

    const parsed =
      z
        .object({
          error:
            z.string(),
        })
        .safeParse(
          payload,
        );

    throw new VerificationPackageApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : `Request failed with status ${response.status}.`,
    );
  }

  return response;
}

function fileNameFromDisposition(
  disposition:
    string | null,
): string {
  const encodedMatch =
    /filename\*=UTF-8''([^;]+)/i.exec(
      disposition ?? '',
    );

  if (
    encodedMatch?.[1]
  ) {
    try {
      return decodeURIComponent(
        encodedMatch[1],
      );
    } catch {
      return 'verification-document.pdf';
    }
  }

  const plainMatch =
    /filename="([^"]+)"/i.exec(
      disposition ?? '',
    );

  return (
    plainMatch?.[1] ??
    'verification-document.pdf'
  );
}

async function download(
  path: string,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const response =
    await authenticatedFetch(
      path,
    );

  return {
    blob:
      await response.blob(),
    fileName:
      fileNameFromDisposition(
        response.headers.get(
          'Content-Disposition',
        ),
      ),
  };
}

export function verificationPackageMessage(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'The verification document request could not be completed.';
}

export async function compileVerificationSubmissionPackage(
  submissionId: number,
): Promise<VerificationPackageArtifact> {
  const response =
    await authenticatedFetch(
      `${VERIFICATION_PACKAGES_BASE}/submissions/${submissionId}/package`,
      {
        method: 'POST',
        headers: {
          'Content-Type':
            'application/json',
        },
        body:
          JSON.stringify({}),
      },
    );

  const payload: unknown =
    await response
      .json()
      .catch(
        () => null,
      );

  const parsed =
    VerificationPackageResponseSchema.safeParse(
      payload,
    );

  if (!parsed.success) {
    throw new VerificationPackageApiError(
      0,
      'The backend returned an unexpected package response.',
      {
        cause:
          parsed.error,
      },
    );
  }

  return parsed.data.package;
}

export async function downloadVerificationSubmissionPackage(
  submissionId: number,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  return download(
    `${VERIFICATION_PACKAGES_BASE}/submissions/${submissionId}/package/download`,
  );
}

export async function downloadVerificationDecisionLetter(
  submissionId: number,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  return download(
    `${VERIFICATION_PACKAGES_BASE}/submissions/${submissionId}/decision-letter/download`,
  );
}