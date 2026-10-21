import * as z from 'zod';

import { supabase } from './supabase';

export const BASE = '/api/compliance-workspace';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const nullableText = z.string().nullable();

const timestamp = z.string().refine(
  (value) => Number.isFinite(Date.parse(value)),
  'Invalid timestamp',
);

export const PaginationSchema = z.object({
  limit: z.number().int().min(1).max(100),
  offset: count,
  total: count,
});

export type Pagination = z.infer<
  typeof PaginationSchema
>;

export const FrameworkSchema = z.object({
  framework_id: id,
  business_id: id,
  framework_name: z.string(),
  authority: nullableText,
  description: nullableText,
  is_active: z.boolean(),
  revision: id,
  template_version_id: id.nullable(),
});

export type Framework = z.infer<
  typeof FrameworkSchema
>;

export const RequirementSchema = z.object({
  requirement_id: id,
  framework_id: id,
  requirement_title: z.string(),
  description: nullableText,
  frequency: nullableText,
  next_due_date: nullableText,
  priority: z.enum([
    'low',
    'medium',
    'high',
    'critical',
  ]),
  revision: id,
  latest_status: z
    .enum([
      'compliant',
      'partially_compliant',
      'non_compliant',
    ])
    .nullable(),
  latest_score: z
    .number()
    .min(0)
    .max(100)
    .nullable(),
  last_assessed_at: timestamp.nullable(),
});

export type Requirement = z.infer<
  typeof RequirementSchema
>;

export const FrameworkListSchema = z.object({
  frameworks: z.array(FrameworkSchema),
  pagination: PaginationSchema,
});

export const RequirementListSchema = z.object({
  framework: FrameworkSchema,
  requirements: z.array(RequirementSchema),
  pagination: PaginationSchema,
});

export const OverviewSchema = z.object({
  business_id: id,
  as_of_date: z.string(),
  timezone: z.string(),
  scope: z.string(),
  assessment_summary: z.object({
    requirements: count,
    assessed: count,
    not_assessed: count,
    compliant: count,
    partially_compliant: count,
    non_compliant: count,
    internal_average_score: z
      .number()
      .min(0)
      .max(100)
      .nullable(),
    overdue_requirements: count,
    upcoming_requirements: count,
  }),
  open_actions: count,
  score_notice: z.string(),
});

export type Overview = z.infer<
  typeof OverviewSchema
>;

export const ActionStatusSchema = z.enum([
  'open',
  'in_progress',
  'completed',
]);

export type ActionStatus = z.infer<
  typeof ActionStatusSchema
>;

const ActionBaseSchema = z.object({
  action_id: id,
  check_id: id,
  assigned_user_id: id,
  action_title: z.string(),
  description: nullableText,
  due_date: z.string(),
  status: ActionStatusSchema,
  completed_at: timestamp.nullable(),
  revision: id,
});

export const ActionSchema =
  ActionBaseSchema.extend({
    requirement_id: id,
    requirement_title: z.string(),
    framework_id: id,
    framework_name: z.string(),
    framework_active: z.boolean(),
    assignee_name: z.string(),
  });

export type CorrectiveAction = z.infer<
  typeof ActionSchema
>;

export const ActionListSchema = z.object({
  actions: z.array(ActionSchema),
  pagination: PaginationSchema,
});

export const ActionMutationSchema = z.object({
  action: z.object({
    action_id: id,
    status: ActionStatusSchema,
    completed_at: timestamp.nullable(),
  }),
});

export const DocumentSchema = z.object({
  document_id: id,
  business_id: id,
  requirement_id: id,
  uploaded_by: id,
  file_name: z.string(),
  file_type: z.enum([
    'application/pdf',
    'image/png',
    'image/jpeg',
  ]),
  storage_path: z.string(),
  version_number: id,
  uploaded_at: timestamp.nullable(),
  root_document_id: id,
  request_id: z.string(),
  expected_bytes: z
    .number()
    .int()
    .positive(),
  upload_state: z.enum([
    'pending',
    'ready',
    'cancelled',
  ]),
  created_at: timestamp,
  expires_at: timestamp,
});

export type EvidenceDocument = z.infer<
  typeof DocumentSchema
>;

export const DocumentResultSchema = z.object({
  document: DocumentSchema,
});

export const DocumentListSchema = z.object({
  documents: z.array(DocumentSchema),
  pagination: PaginationSchema,
});

export const CancelResultSchema = z.object({
  document: DocumentSchema,
  cleanup_pending: z.boolean(),
});

export const UploadResultSchema = z.object({
  uploaded: z.literal(true),
});

export const RuleSchema = z.object({
  automation_rule_id: id,
  business_id: id,
  is_active: z.boolean(),
  reminder_days: z
    .number()
    .int()
    .min(0)
    .max(30),
  revision: id,
});

export type Rule = z.infer<
  typeof RuleSchema
>;

export const RuleResultSchema = z.object({
  rule: RuleSchema.nullable(),
});

export const NotificationSchema = z.object({
  notification_id: id,
  business_id: id,
  user_id: id,
  title: z.string(),
  message: z.string(),
  is_read: z.boolean(),
  sent_at: timestamp,
  entity_name: z.enum([
    'compliance_requirement',
    'corrective_action',
  ]),
  entity_id: id,
  due_date: z.string(),
  reminder_stage: z.enum([
    'upcoming',
    'due',
    'overdue',
  ]),
});

export type ComplianceNotification = z.infer<
  typeof NotificationSchema
>;

export const NotificationListSchema = z.object({
  notifications: z.array(
    NotificationSchema,
  ),
  pagination: PaginationSchema,
});

export const NotificationResultSchema = z.object({
  notification: NotificationSchema,
});

export const MemberSchema = z.object({
  user_id: id,
  first_name: z.string(),
  last_name: z.string(),
  email: z.string(),
  is_active: z.boolean(),
});

export type Member = z.infer<
  typeof MemberSchema
>;

export const MemberListSchema = z.object({
  business_id: id,
  members: z.array(MemberSchema),
  pagination: PaginationSchema,
});

export const FrameworkMutationSchema = z.object({
  framework: z.object({
    framework_id: id,
  }),
});

export const RequirementMutationSchema = z.object({
  requirement: z.object({
    requirement_id: id,
  }),
});

export class CompletionApiError extends Error {
  status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.status = status;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  body?: unknown;
  file?: File;
  signal?: AbortSignal;
};

async function authenticatedFetch(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new CompletionApiError(
      401,
      'Please sign out and sign in again.',
      error
        ? { cause: error }
        : undefined,
    );
  }

  const headers: Record<string, string> = {
    Authorization:
      `Bearer ${data.session.access_token}`,
  };

  let body: BodyInit | undefined;

  if (options.file) {
    headers['Content-Type'] =
      'application/octet-stream';
    body = options.file;
  } else if (options.body !== undefined) {
    headers['Content-Type'] =
      'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    throw new CompletionApiError(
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
      .object({
        error: z.string(),
      })
      .safeParse(payload);

    const message =
      response.status === 401
        ? 'Your session was rejected. Sign out and sign in again.'
        : response.status === 403
          ? 'You no longer have access to this operation.'
          : parsed.success
            ? parsed.data.error
            : `Request failed with status ${response.status}.`;

    throw new CompletionApiError(
      response.status,
      message,
    );
  }

  return response;
}

export async function send<
  S extends z.ZodType,
>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const response = await authenticatedFetch(
    path,
    options,
  );

  const payload: unknown = await response
    .json()
    .catch(() => null);

  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new CompletionApiError(
      0,
      'The backend returned an unexpected response. Refresh and check whether your change was saved before retrying.',
      { cause: result.error },
    );
  }

  return result.data;
}

export function query(
  path: string,
  values: Record<
    string,
    string | number | undefined
  >,
): string {
  const params = new URLSearchParams();

  for (
    const [key, value] of
    Object.entries(values)
  ) {
    if (
      value !== undefined &&
      value !== ''
    ) {
      params.set(key, String(value));
    }
  }

  const suffix = params.toString();

  return suffix
    ? `${path}?${suffix}`
    : path;
}

export function messageOf(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'The request could not be completed.';
}

export async function downloadEvidence(
  document: EvidenceDocument,
): Promise<void> {
  const response =
    await authenticatedFetch(
      `${BASE}/documents/${document.document_id}/download`,
    );

  const blob = await response.blob();
  const objectUrl =
    URL.createObjectURL(blob);

  const link =
    window.document.createElement('a');

  link.href = objectUrl;
  link.download = document.file_name;

  window.document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(
    () => URL.revokeObjectURL(objectUrl),
    10000,
  );
}