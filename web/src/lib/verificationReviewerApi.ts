import * as z from 'zod';

import { supabase } from './supabase';

import {
  VerificationSubmissionDetailSchema,
} from './verificationHubApi';

export const VERIFICATION_REVIEWER_BASE =
  '/api/verification-reviewer';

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

export const ReviewerQueueItemSchema =
  z.object({
    verification_submission_id:
      id,
    verification_scheme_id:
      id,
    submission_reference:
      z.string(),
    status:
      z.enum([
        'submitted',
        'under_review',
        'returned_for_action',
        'verified',
        'not_verified',
      ]),
    current_version:
      z.number()
        .int()
        .positive(),
    scheme_name:
      z.string(),
    authority_name:
      z.string(),
    business_name:
      z.string(),
    submitted_at:
      timestamp.nullable(),
    review_status:
      z.enum([
        'in_review',
        'returned_for_action',
        'verified',
        'not_verified',
      ]).nullable(),
    reviewer_name:
      z.string().nullable(),
    started_at:
      timestamp.nullable(),
    decided_at:
      timestamp.nullable(),
  });

export type ReviewerQueueItem =
  z.infer<
    typeof ReviewerQueueItemSchema
  >;

export const ReviewerQueueSchema =
  z.object({
    queue:
      z.enum([
        'awaiting',
        'decided',
      ]),
    submissions:
      z.array(
        ReviewerQueueItemSchema,
      ),
    pagination:
      z.object({
        limit:
          z.number()
            .int()
            .min(1)
            .max(100),
        offset:
          z.number()
            .int()
            .nonnegative(),
        total:
          z.number()
            .int()
            .nonnegative(),
      }),
  });

export const ReviewerEvidenceItemSchema =
  z.object({
    verification_submission_evidence_id:
      id,
    document_id:
      id,
    requirement_id:
      id,
    requirement_title:
      z.string(),
    file_name:
      z.string(),
    file_type:
      z.string(),
    document_version_number:
      z.number()
        .int()
        .positive(),
    uploaded_at:
      timestamp,
    captured_at:
      timestamp,
  });

export type ReviewerEvidenceItem =
  z.infer<
    typeof ReviewerEvidenceItemSchema
  >;

export const ReviewerEvidenceResultSchema =
  z.object({
    submission_version:
      z.number()
        .int()
        .positive(),
    evidence:
      z.array(
        ReviewerEvidenceItemSchema,
      ),
  });

export const ReviewerCorrectiveEvidenceItemSchema =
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
        .positive(),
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

export type ReviewerCorrectiveEvidenceItem =
  z.infer<
    typeof ReviewerCorrectiveEvidenceItemSchema
  >;

export const ReviewerCorrectiveEvidenceResultSchema =
  z.object({
    submission_version:
      z.number()
        .int()
        .positive(),
    evidence:
      z.array(
        ReviewerCorrectiveEvidenceItemSchema,
      ),
  });

export const ReviewStatusSchema =
  z.enum([
    'in_review',
    'returned_for_action',
    'verified',
    'not_verified',
  ]);

export const ReviewResultSchema =
  z.object({
    review:
      z.object({
        verification_review_id:
          id,
        review_status:
          ReviewStatusSchema,
        reviewer_name:
          z.string(),
        decision_comment:
          z.string()
            .nullable()
            .optional(),
        resubmission_due_date:
          z.string()
            .nullable()
            .optional(),
        verification_reference:
          z.string()
            .nullable()
            .optional(),
        valid_from:
          z.string()
            .nullable()
            .optional(),
        valid_until:
          z.string()
            .nullable()
            .optional(),
        conditions:
          z.array(
            z.string(),
          ).optional(),
        started_at:
          timestamp.optional(),
        decided_at:
          timestamp
            .nullable()
            .optional(),
      }),
  });

export class VerificationReviewerApiError
  extends Error {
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
      'VerificationReviewerApiError';
  }
}

type RequestOptions = {
  method?:
    | 'GET'
    | 'POST';
  body?: unknown;
  signal?: AbortSignal;
};

async function authenticatedFetch(
  path: string,
  options:
    RequestOptions = {},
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
    throw new VerificationReviewerApiError(
      401,
      'Please sign out and sign in again.',
      error
        ? {
            cause:
              error,
          }
        : undefined,
    );
  }

  const headers:
    Record<
      string,
      string
    > = {
      Authorization:
        `Bearer ${data.session.access_token}`,
    };

  if (
    options.body !==
    undefined
  ) {
    headers['Content-Type'] =
      'application/json';
  }

  let response:
    Response;

  try {
    response =
      await fetch(
        path,
        {
          method:
            options.method ??
            'GET',
          headers,
          body:
            options.body ===
            undefined
              ? undefined
              : JSON.stringify(
                  options.body,
                ),
          signal:
            options.signal,
          cache:
            'no-store',
        },
      );
  } catch (cause) {
    if (
      options.signal
        ?.aborted
    ) {
      throw cause;
    }

    throw new VerificationReviewerApiError(
      0,
      'Cannot reach the backend. Check that Express is running, then refresh.',
      {
        cause,
      },
    );
  }

  if (
    !response.ok
  ) {
    const payload:
      unknown =
      await response
        .json()
        .catch(
          () => null,
        );

    const parsed =
      z.object({
        error:
          z.string(),
      }).safeParse(
        payload,
      );

    throw new VerificationReviewerApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : `Request failed with status ${response.status}.`,
    );
  }

  return response;
}

async function request<
  S extends z.ZodType,
>(
  path: string,
  schema: S,
  options:
    RequestOptions = {},
): Promise<
  z.output<S>
> {
  const response =
    await authenticatedFetch(
      path,
      options,
    );

  const payload:
    unknown =
    await response
      .json()
      .catch(
        () => null,
      );

  const result =
    schema.safeParse(
      payload,
    );

  if (
    !result.success
  ) {
    throw new VerificationReviewerApiError(
      0,
      'The backend returned an unexpected response. Refresh and check whether the change was saved.',
      {
        cause:
          result.error,
      },
    );
  }

  return result.data;
}

function fileNameFromDisposition(
  disposition:
    string | null,
  fallback: string,
): string {
  const encodedMatch =
    /filename\*=UTF-8''([^;]+)/i.exec(
      disposition ??
      '',
    );

  if (
    encodedMatch?.[1]
  ) {
    try {
      return decodeURIComponent(
        encodedMatch[1],
      );
    } catch {
      return fallback;
    }
  }

  const plainMatch =
    /filename="([^"]+)"/i.exec(
      disposition ??
      '',
    );

  return (
    plainMatch?.[1] ??
    fallback
  );
}

export function reviewerMessage(
  error: unknown,
): string {
  return error instanceof
    Error
    ? error.message
    : 'The reviewer action could not be completed.';
}

export async function listReviewerQueue(
  queue:
    | 'awaiting'
    | 'decided',
  signal?: AbortSignal,
): Promise<
  z.output<
    typeof ReviewerQueueSchema
  >
> {
  return request(
    `${VERIFICATION_REVIEWER_BASE}/queue?queue=${queue}&limit=100&offset=0`,
    ReviewerQueueSchema,
    {
      signal,
    },
  );
}

export async function getReviewerSubmission(
  submissionId:
    number,
  signal?: AbortSignal,
): Promise<
  z.output<
    typeof VerificationSubmissionDetailSchema
  >
> {
  return request(
    `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}`,
    VerificationSubmissionDetailSchema,
    {
      signal,
    },
  );
}

export async function listReviewerEvidence(
  submissionId:
    number,
  signal?: AbortSignal,
): Promise<
  z.output<
    typeof ReviewerEvidenceResultSchema
  >
> {
  return request(
    `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/evidence`,
    ReviewerEvidenceResultSchema,
    {
      signal,
    },
  );
}

export async function listReviewerCorrectiveEvidence(
  submissionId:
    number,
  signal?: AbortSignal,
): Promise<
  z.output<
    typeof ReviewerCorrectiveEvidenceResultSchema
  >
> {
  return request(
    `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/corrective-evidence`,
    ReviewerCorrectiveEvidenceResultSchema,
    {
      signal,
    },
  );
}

export async function downloadReviewerPackage(
  submissionId:
    number,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const response =
    await authenticatedFetch(
      `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/package/download`,
    );

  return {
    blob:
      await response.blob(),

    fileName:
      fileNameFromDisposition(
        response.headers.get(
          'Content-Disposition',
        ),
        'owner-submission-package.pdf',
      ),
  };
}

export async function downloadReviewerEvidence(
  submissionId:
    number,
  evidenceId:
    number,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const response =
    await authenticatedFetch(
      `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/evidence/${evidenceId}/download`,
    );

  return {
    blob:
      await response.blob(),

    fileName:
      fileNameFromDisposition(
        response.headers.get(
          'Content-Disposition',
        ),
        'verification-evidence',
      ),
  };
}

export async function downloadReviewerCorrectiveEvidence(
  submissionId:
    number,
  evidenceId:
    number,
): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const response =
    await authenticatedFetch(
      `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/corrective-evidence/${evidenceId}/download`,
    );

  return {
    blob:
      await response.blob(),

    fileName:
      fileNameFromDisposition(
        response.headers.get(
          'Content-Disposition',
        ),
        'corrective-evidence',
      ),
  };
}

export async function startReviewerReview(
  submissionId:
    number,
  reviewerName:
    string,
): Promise<
  z.output<
    typeof ReviewResultSchema
  >
> {
  return request(
    `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/start`,
    ReviewResultSchema,
    {
      method:
        'POST',
      body: {
        reviewer_name:
          reviewerName,
      },
    },
  );
}

export async function decideReviewerSubmission(
  input: {
    submissionId:
      number;
    decision:
      | 'returned_for_action'
      | 'verified'
      | 'not_verified';
    comment?:
      string;
    resubmission_due_date?:
      string;
    verification_reference?:
      string;
    valid_from?:
      string;
    valid_until?:
      string;
    conditions?:
      string[];
  },
): Promise<
  z.output<
    typeof ReviewResultSchema
  >
> {
  const {
    submissionId,
    ...body
  } =
    input;

  return request(
    `${VERIFICATION_REVIEWER_BASE}/submissions/${submissionId}/decision`,
    ReviewResultSchema,
    {
      method:
        'POST',
      body,
    },
  );
}