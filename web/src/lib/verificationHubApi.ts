import * as z from 'zod';

import { supabase } from './supabase';

export const VERIFICATION_HUB_BASE =
  '/api/verification-hub';

const id = z.number().int().positive();

const timestamp = z.string().refine(
  (value) => Number.isFinite(Date.parse(value)),
  'Invalid timestamp',
);

const nullableText = z.string().nullable();

export const VerificationModeSchema = z.enum([
  'external_review',
  'attestation',
  'acknowledgement',
]);

export const SubmissionStatusSchema = z.enum([
  'draft',
  'submitted',
  'under_review',
  'returned_for_action',
  'verified',
  'not_verified',
  'expired',
  'withdrawn',
]);

export const VerificationSchemeSchema = z.object({
  verification_scheme_id: id,
  business_id: id,
  framework_id: id,
  framework_name: z.string().optional(),
  scheme_name: z.string(),
  authority_name: z.string(),
  verification_mode: VerificationModeSchema,
  reference_prefix: z.string(),
  description: nullableText,
  is_simulated: z.boolean(),
  is_active: z.boolean(),
  revision: z.number().int().positive().optional(),
  created_at: timestamp.optional(),
  updated_at: timestamp.optional(),
});

export type VerificationScheme = z.infer<
  typeof VerificationSchemeSchema
>;

export const VerificationSchemeListSchema = z.object({
  schemes: z.array(VerificationSchemeSchema),
});

const ReadinessEvidenceSchema = z.object({
  document_id: id,
  file_name: z.string(),
  file_type: z.string(),
  version_number: z.number().int().positive(),
  uploaded_at: timestamp.nullable(),
});

const ReadinessRequirementSchema = z.object({
  requirement_id: id,
  requirement_title: z.string(),
  latest_status: z
    .enum([
      'compliant',
      'partially_compliant',
      'non_compliant',
    ])
    .nullable(),
  last_assessed_at: timestamp.nullable(),
  evidence: z.array(ReadinessEvidenceSchema),
});

export const VerificationReadinessSchema = z.object({
  framework_id: id,
  framework_name: z.string(),
  framework_active: z.boolean(),
  requirement_count: z.number().int().nonnegative(),
  compliant_requirement_count: z
    .number()
    .int()
    .nonnegative(),
  evidence_document_count: z.number().int().nonnegative(),
  ready_to_submit: z.boolean(),
  requirements: z.array(ReadinessRequirementSchema),
});

export type VerificationReadiness = z.infer<
  typeof VerificationReadinessSchema
>;

export const VerificationReadinessResultSchema = z.object({
  scheme: z.object({
    verification_scheme_id: id,
    framework_id: id,
    scheme_name: z.string(),
    authority_name: z.string(),
    verification_mode: VerificationModeSchema,
    is_simulated: z.boolean(),
    is_active: z.boolean(),
  }),
  readiness: VerificationReadinessSchema,
});

export const VerificationSubmissionSchema = z.object({
  verification_submission_id: id,
  verification_scheme_id: id,
  submission_reference: z.string(),
  status: SubmissionStatusSchema,
  current_version: z.number().int().nonnegative(),
  scheme_name: z.string().optional(),
  authority_name: z.string().optional(),
  is_simulated: z.boolean().optional(),
  declaration: z.string().nullable().optional(),
  declared_at: timestamp.nullable().optional(),
  submitted_at: timestamp.nullable(),
  withdrawn_at: timestamp.nullable().optional(),
  withdrawn_by: id.nullable().optional(),
  withdrawal_reason: z.string().nullable().optional(),
  created_at: timestamp,
  updated_at: timestamp.optional(),
});

export type VerificationSubmission = z.infer<
  typeof VerificationSubmissionSchema
>;

export const VerificationSubmissionListSchema = z.object({
  submissions: z.array(VerificationSubmissionSchema),
  pagination: z.object({
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
});

const SubmissionVersionSchema = z.object({
  version_number: z.number().int().positive(),
  declaration: z.string(),
  snapshot: z.record(z.string(), z.unknown()),
  submitted_by: id,
  created_at: timestamp,
});

const SubmissionEventSchema = z.object({
  event_type: z.enum([
    'draft_created',
    'submitted',
    'under_review',
    'returned_for_action',
    'resubmitted',
    'verified',
    'not_verified',
    'expired',
    'withdrawn',
    'package_compiled',
    'decision_letter_generated',
  ]),
  event_summary: z.string(),
  submission_version: z.number().int().positive().nullable(),
  actor_user_id: id.nullable(),
  created_at: timestamp,
});

export const VerificationSubmissionDetailSchema = z.object({
  submission: VerificationSubmissionSchema.extend({
    declaration: z.string().nullable(),
    declared_at: timestamp.nullable(),
    updated_at: timestamp,
    scheme: z.object({
      scheme_name: z.string(),
      authority_name: z.string(),
      verification_mode: VerificationModeSchema,
      is_simulated: z.boolean(),
    }),
  }),
  versions: z.array(SubmissionVersionSchema),
  events: z.array(SubmissionEventSchema),
});

export type VerificationSubmissionDetail = z.infer<
  typeof VerificationSubmissionDetailSchema
>;

export const VerificationReviewFeedbackSchema = z
  .object({
    verification_review_id: id,
    reviewer_name: z.string(),
    review_status: z.enum([
      'in_review',
      'returned_for_action',
      'verified',
      'not_verified',
      'withdrawn',
    ]),
    decision_comment: z.string().nullable(),
    resubmission_due_date: z.string().nullable(),
    verification_reference: z.string().nullable(),
    valid_from: z.string().nullable(),
    valid_until: z.string().nullable(),
    conditions: z.array(z.string()),
    started_at: timestamp,
    decided_at: timestamp.nullable(),
  })
  .nullable();

export type VerificationReviewFeedback = z.infer<
  typeof VerificationReviewFeedbackSchema
>;

const ActiveVerificationCorrectiveActionSchema = z.object({
  verification_corrective_action_id: id,
  action_title: z.string(),
  description: z.string(),
  due_date: z.string(),
  status: z.enum([
    'open',
    'in_progress',
    'completed',
  ]),
  completed_at: timestamp.nullable(),
  created_at: timestamp,
  updated_at: timestamp,
});

const CancelledVerificationCorrectiveActionSchema =
  z.object({
    verification_corrective_action_id: id,
    action_title: z.string(),
    description: z.string(),
    due_date: z.string(),
    status: z.literal('cancelled'),
    completed_at: timestamp.nullable(),
    cancelled_at: timestamp.nullable().optional(),
    cancelled_by: id.nullable().optional(),
    cancellation_reason: z.string().nullable().optional(),
    created_at: timestamp,
    updated_at: timestamp,
  });

type ActiveVerificationCorrectiveAction = z.infer<
  typeof ActiveVerificationCorrectiveActionSchema
>;

export const VerificationCorrectiveActionSchema = z
  .union([
    ActiveVerificationCorrectiveActionSchema,
    CancelledVerificationCorrectiveActionSchema,
  ])
  .nullable()
  .transform(
    (
      action,
    ): ActiveVerificationCorrectiveAction | null => {
      if (!action || action.status === 'cancelled') {
        return null;
      }

      return action;
    },
  );

export type VerificationCorrectiveAction = z.infer<
  typeof VerificationCorrectiveActionSchema
>;

export const VerificationFeedbackResultSchema = z.object({
  review: VerificationReviewFeedbackSchema,
  action: VerificationCorrectiveActionSchema,
});

export const VerificationCorrectiveActionResultSchema =
  z.object({
    action: z.object({
      verification_corrective_action_id: id,
      status: z.enum([
        'open',
        'in_progress',
        'completed',
      ]),
      completed_at: timestamp.nullable(),
      updated_at: timestamp,
    }),
  });

export const VerificationWithdrawalResultSchema = z.object({
  submission: z.object({
    verification_submission_id: id,
    submission_reference: z.string(),
    status: z.literal('withdrawn'),
    current_version: z.number().int().nonnegative(),
    withdrawn_at: timestamp,
    withdrawal_reason: z.string(),
  }),
});

export type VerificationWithdrawalResult = z.infer<
  typeof VerificationWithdrawalResultSchema
>;

export class VerificationHubApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'VerificationHubApiError';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
};

async function authenticatedFetch(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new VerificationHubApiError(
      401,
      'Please sign out and sign in again.',
      error ? { cause: error } : undefined,
    );
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${data.session.access_token}`,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    throw new VerificationHubApiError(
      0,
      'Cannot reach the backend. Check that Express is running, then refresh.',
      { cause },
    );
  }

  if (!response.ok) {
    const payload: unknown = await response
      .json()
      .catch(() => null);

    const parsed = z
      .object({ error: z.string() })
      .safeParse(payload);

    const message =
      response.status === 401
        ? 'Your session was rejected. Sign out and sign in again.'
        : response.status === 403
          ? 'Verification Hub is available to the Business Owner only.'
          : parsed.success
            ? parsed.data.error
            : `Request failed with status ${response.status}.`;

    throw new VerificationHubApiError(
      response.status,
      message,
    );
  }

  return response;
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const response = await authenticatedFetch(path, options);

  const payload: unknown = await response
    .json()
    .catch(() => null);

  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new VerificationHubApiError(
      0,
      'The backend returned an unexpected response. Refresh and check whether your change was saved.',
      { cause: result.error },
    );
  }

  return result.data;
}

export function verificationHubMessage(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'The Verification Hub request could not be completed.';
}

export function formatVerificationDate(
  value: string | null | undefined,
): string {
  if (!value) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export async function listVerificationSchemes(
  signal?: AbortSignal,
): Promise<z.output<typeof VerificationSchemeListSchema>> {
  return request(
    `${VERIFICATION_HUB_BASE}/schemes`,
    VerificationSchemeListSchema,
    { signal },
  );
}

export async function createVerificationScheme(input: {
  framework_id: number;
  scheme_name: string;
  authority_name: string;
  verification_mode: z.infer<
    typeof VerificationModeSchema
  >;
  reference_prefix: string;
  description?: string;
}): Promise<{
  scheme: VerificationScheme;
}> {
  return request(
    `${VERIFICATION_HUB_BASE}/schemes`,
    z.object({
      scheme: VerificationSchemeSchema,
    }),
    {
      method: 'POST',
      body: input,
    },
  );
}

export async function getVerificationReadiness(
  schemeId: number,
  signal?: AbortSignal,
): Promise<
  z.output<typeof VerificationReadinessResultSchema>
> {
  return request(
    `${VERIFICATION_HUB_BASE}/schemes/${schemeId}/readiness`,
    VerificationReadinessResultSchema,
    { signal },
  );
}

export async function listVerificationSubmissions(
  signal?: AbortSignal,
): Promise<
  z.output<typeof VerificationSubmissionListSchema>
> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions?limit=100&offset=0`,
    VerificationSubmissionListSchema,
    { signal },
  );
}

export async function createVerificationSubmission(
  schemeId: number,
): Promise<{
  submission: Pick<
    VerificationSubmission,
    | 'verification_submission_id'
    | 'submission_reference'
    | 'status'
    | 'current_version'
    | 'created_at'
  >;
}> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions`,
    z.object({
      submission: z.object({
        verification_submission_id: id,
        submission_reference: z.string(),
        status: SubmissionStatusSchema,
        current_version: z.number().int().nonnegative(),
        created_at: timestamp,
      }),
    }),
    {
      method: 'POST',
      body: {
        scheme_id: schemeId,
      },
    },
  );
}

export async function getVerificationSubmission(
  submissionId: number,
  signal?: AbortSignal,
): Promise<
  z.output<typeof VerificationSubmissionDetailSchema>
> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions/${submissionId}`,
    VerificationSubmissionDetailSchema,
    { signal },
  );
}

export async function submitVerificationSubmission(
  submissionId: number,
  declaration: string,
): Promise<{
  submission: Pick<
    VerificationSubmission,
    | 'verification_submission_id'
    | 'submission_reference'
    | 'status'
    | 'current_version'
    | 'submitted_at'
  >;
}> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions/${submissionId}/submit`,
    z.object({
      submission: z.object({
        verification_submission_id: id,
        submission_reference: z.string(),
        status: SubmissionStatusSchema,
        current_version: z.number().int().nonnegative(),
        submitted_at: timestamp,
      }),
    }),
    {
      method: 'POST',
      body: {
        declaration,
      },
    },
  );
}

export async function withdrawVerificationSubmission(
  submissionId: number,
  reason: string,
): Promise<VerificationWithdrawalResult> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions/${submissionId}/withdraw`,
    VerificationWithdrawalResultSchema,
    {
      method: 'POST',
      body: {
        reason,
      },
    },
  );
}

export async function getVerificationFeedback(
  submissionId: number,
  signal?: AbortSignal,
): Promise<
  z.output<typeof VerificationFeedbackResultSchema>
> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions/${submissionId}/feedback`,
    VerificationFeedbackResultSchema,
    { signal },
  );
}

export async function updateVerificationCorrectiveAction(
  actionId: number,
  status: 'open' | 'in_progress' | 'completed',
  expectedStatus: 'open' | 'in_progress' | 'completed',
): Promise<
  z.output<typeof VerificationCorrectiveActionResultSchema>
> {
  return request(
    `${VERIFICATION_HUB_BASE}/corrective-actions/${actionId}`,
    VerificationCorrectiveActionResultSchema,
    {
      method: 'PATCH',
      body: {
        status,
        expected_status: expectedStatus,
      },
    },
  );
}

export async function resubmitVerificationSubmission(
  submissionId: number,
  declaration: string,
): Promise<{
  submission: Pick<
    VerificationSubmission,
    | 'verification_submission_id'
    | 'submission_reference'
    | 'status'
    | 'current_version'
    | 'submitted_at'
  >;
}> {
  return request(
    `${VERIFICATION_HUB_BASE}/submissions/${submissionId}/resubmit`,
    z.object({
      submission: z.object({
        verification_submission_id: id,
        submission_reference: z.string(),
        status: SubmissionStatusSchema,
        current_version: z.number().int().nonnegative(),
        submitted_at: timestamp,
      }),
    }),
    {
      method: 'POST',
      body: {
        declaration,
      },
    },
  );
}