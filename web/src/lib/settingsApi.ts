import * as z from 'zod';

import { supabase } from './supabase';

const id = z.number().int().positive();

export const BusinessSettingsSchema = z.object({
  business_id: id,
  business_name: z.string(),
  registration_number: z.string().nullable(),
  vat_number: z.string().nullable(),
  industry: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  timezone: z.string(),
  currency: z.string(),
});

export type BusinessSettings = z.infer<
  typeof BusinessSettingsSchema
>;

export const SettingsUserSchema = z.object({
  user_id: id,
  first_name: z.string(),
  last_name: z.string(),
  email: z.string(),
});

export type SettingsUser = z.infer<
  typeof SettingsUserSchema
>;

export const BranchSchema = z.object({
  branch_id: id,
  branch_name: z.string(),
  address: z.string().nullable(),
  contact_number: z.string().nullable(),
  email: z.string().nullable(),
  is_active: z.boolean(),
});

export type Branch = z.infer<typeof BranchSchema>;

export const NotificationPreferencesSchema = z.object({
  in_app_enabled: z.boolean(),
  compliance_enabled: z.boolean(),
  actions_enabled: z.boolean(),
  projects_enabled: z.boolean(),
  finance_enabled: z.boolean(),
});

export type NotificationPreferences = z.infer<
  typeof NotificationPreferencesSchema
>;

export const SettingsAccessSchema = z.object({
  can_manage_business: z.boolean(),
  can_manage_branches: z.boolean(),
  can_view_users: z.boolean(),
  can_view_audit: z.boolean(),
});

export type SettingsAccess = z.infer<
  typeof SettingsAccessSchema
>;

export const SettingsWorkspaceSchema = z.object({
  business: BusinessSettingsSchema,
  current_user: SettingsUserSchema,
  branches: z.array(BranchSchema),
  notification_preferences:
    NotificationPreferencesSchema,
  access: SettingsAccessSchema,
});

export type SettingsWorkspace = z.infer<
  typeof SettingsWorkspaceSchema
>;

export type UpdateBusinessSettingsInput = Omit<
  BusinessSettings,
  'business_id'
>;

export type CreateBranchInput = {
  branch_name: string;
  address: string | null;
  contact_number: string | null;
  email: string | null;
};

export type UpdateBranchInput = CreateBranchInput & {
  is_active: boolean;
};

export class SettingsApiError extends Error {
  status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SettingsApiError';
    this.status = status;
  }
}

export function settingsErrorMessage(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
};

const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new SettingsApiError(
      401,
      'Your session has ended. Please sign out and sign in again.',
      error ? { cause: error } : undefined,
    );
  }

  let response: Response;

  try {
    response = await fetch(`/api/settings${path}`, {
      method: options.method ?? 'GET',
      signal: options.signal,
      cache: 'no-store',
      headers: {
        Authorization:
          `Bearer ${data.session.access_token}`,
        ...(options.body !== undefined
          ? {
              'Content-Type':
                'application/json',
            }
          : {}),
      },
      body:
        options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
    });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    throw new SettingsApiError(
      0,
      'Cannot reach the Settings service. Check that the API is running, then try again.',
      { cause },
    );
  }

  const payload: unknown = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    const parsedError =
      ErrorResponseSchema.safeParse(payload);

    const fallbackMessages: Record<number, string> = {
      401: 'Your session was rejected. Please sign out and sign in again.',
      403: 'You do not have permission to complete this action.',
      404: 'The requested Settings record could not be found.',
      409: 'This change conflicts with existing business data.',
    };

    throw new SettingsApiError(
      response.status,
      parsedError.success
        ? parsedError.data.error.message
        : fallbackMessages[response.status] ??
          (response.status >= 500
            ? 'The Settings service could not complete this request. Please try again.'
            : 'The Settings request failed.'),
    );
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new SettingsApiError(
      502,
      'The Settings service returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export function getSettingsWorkspace(
  signal?: AbortSignal,
): Promise<SettingsWorkspace> {
  return request(
    '',
    SettingsWorkspaceSchema,
    { signal },
  );
}

export async function updateBusinessSettings(
  input: UpdateBusinessSettingsInput,
): Promise<BusinessSettings> {
  const result = await request(
    '/business',
    z.object({
      business: BusinessSettingsSchema,
    }),
    {
      method: 'PATCH',
      body: input,
    },
  );

  return result.business;
}

export async function createBranch(
  input: CreateBranchInput,
): Promise<Branch> {
  const result = await request(
    '/branches',
    z.object({
      branch: BranchSchema,
    }),
    {
      method: 'POST',
      body: input,
    },
  );

  return result.branch;
}

export async function updateBranch(
  branchId: number,
  input: UpdateBranchInput,
): Promise<Branch> {
  const result = await request(
    `/branches/${branchId}`,
    z.object({
      branch: BranchSchema,
    }),
    {
      method: 'PATCH',
      body: input,
    },
  );

  return result.branch;
}

export async function updateNotificationPreferences(
  input: NotificationPreferences,
): Promise<NotificationPreferences> {
  const result = await request(
    '/notifications',
    z.object({
      notification_preferences:
        NotificationPreferencesSchema,
    }),
    {
      method: 'PATCH',
      body: input,
    },
  );

  return result.notification_preferences;
}