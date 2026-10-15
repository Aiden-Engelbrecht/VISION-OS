import { z } from 'zod';

import { supabase } from './supabase';

export class NerveApiError extends Error {
  readonly status: number;
  readonly retryAt: number | null;

  constructor(
    status: number,
    message: string,
    retryAt: number | null = null,
    options?: ErrorOptions,
  ) {
    super(message, options);

    this.name = 'NerveApiError';
    this.status = status;
    this.retryAt = retryAt;
  }
}

export const nerveKinds = [
  'invoices',
  'cash',
  'projects',
  'tasks',
  'compliance',
  'actions',
  'verification',
  'customers',
  'interactions',
] as const;

export type NerveKind = typeof nerveKinds[number];

export const nerveLabels: Record<NerveKind, string> = {
  invoices: 'Invoices',
  cash: 'Cash movements',
  projects: 'Projects',
  tasks: 'Tasks',
  compliance: 'Compliance',
  actions: 'Corrective actions',
  verification: 'Verification Hub',
  customers: 'Clients',
  interactions: 'Client interactions',
};

const sourceSchema = z.record(
  z.string(),
  z.unknown(),
);

export const nerveAnswerSchema = z.object({
  answer: z.string(),

  source_ids: z.array(z.string()),

  recommendations: z.array(
    z.object({
      title: z.string(),
      reason: z.string(),
      source_ids: z.array(z.string()),

      action: z.object({
        label: z.string(),

        path: z.string().regex(
          /^\/(?:compliance\/frameworks\/\d+\/requirements\/\d+|actions\/\d+|projects\?(?:project|task)=\d+|verification-hub)$/,
        ),
      }).optional(),
    }),
  ),

  limitations: z.array(z.string()),
  sources: z.array(sourceSchema),
  as_of: z.string(),
  generated_at: z.string(),
  coverage: z.record(z.string(), z.string()),
  model: z.string(),
  provider: z.string().optional(),

  usage: z.object({
    provider_calls: z.number(),
    total_tokens: z.number(),
  }).optional(),
});

export type NerveAnswer = z.infer<
  typeof nerveAnswerSchema
>;

export const nerveDatasetSchema = z.object({
  kind: z.enum(nerveKinds),
  source_id: z.string(),
  as_of: z.string(),
  scope: z.string(),
  query: z.string(),
  offset: z.number().int(),
  limit: z.number().int().positive(),
  has_more: z.boolean(),
  summary: z.record(z.string(), z.unknown()),
  records: z.array(sourceSchema),
});

export const nervePulseSchema = z.object({
  business_id: z.number().int(),
  user_id: z.number().int(),
  business_name: z.string(),
  as_of: z.string(),
  timezone: z.string(),
  coverage: z.record(z.string(), z.string()),
  modules: z.record(
    z.string(),
    nerveDatasetSchema,
  ),

  signals: z.array(
    z.object({
      code: z.string(),
      severity: z.string(),
      kind: z.enum(nerveKinds),
      count: z.number(),
      source_id: z.string(),
    }),
  ),
});

export const nerveSettingsSchema = z.object({
  enabled: z.boolean(),
  can_manage: z.boolean(),
});

export const nerveConfiguredSchema = z.object({
  enabled: z.boolean(),
});

const conversationSchema = z.object({
  conversation_id: z.string().uuid(),
  title: z.string(),
  created_at: z.string(),
});

export const nerveCreatedSchema = z.object({
  conversation: conversationSchema,
});

export const nerveConversationsSchema = z.object({
  conversations: z.array(conversationSchema),
  offset: z.number().int(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});

export const nerveMessagesSchema = z.object({
  messages: z.array(
    z.object({
      ai_interaction_id: z.string(),
      request_id: z.string().uuid(),
      interaction_type: z.enum([
        'chat',
        'briefing',
      ]),
      prompt_summary: z.string(),
      response_summary: z.string().nullable(),
      state: z.enum([
        'pending',
        'completed',
        'failed',
      ]),
      created_at: z.string(),
      completed_at: z.string().nullable(),
      lease_until: z.string(),
      result: nerveAnswerSchema.nullable(),
    }),
  ),

  offset: z.number().int(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});

export const nerveSentSchema = z.object({
  request_id: z.string().uuid(),
  replayed: z.boolean(),
  result: nerveAnswerSchema,
});

export const nerveDeletedSchema = z.object({
  deleted: z.literal(true),
});

export type NerveChatInput = {
  request_id: string;
  kind: 'chat' | 'briefing';
  message: string;
};

export function nerveDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
}

export function nerveText(value: unknown): string {
  if (value === null || value === undefined) {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

export async function nerveRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new NerveApiError(
      401,
      'Your session could not be read. Sign in again.',
      null,
      { cause: error },
    );
  }

  if (!session) {
    throw new NerveApiError(
      401,
      'Please sign in again.',
    );
  }

  options.signal?.throwIfAborted();

  const controller = new AbortController();

  const abort = () => controller.abort();

  options.signal?.addEventListener(
    'abort',
    abort,
    { once: true },
  );

  const timer = window.setTimeout(
    abort,
    75000,
  );

  try {
    const response = await fetch(
      `/api/nerve${path}`,
      {
        method: options.method ?? 'GET',
        signal: controller.signal,

        headers: {
          Authorization:
            `Bearer ${session.access_token}`,

          ...(options.body === undefined
            ? {}
            : {
                'Content-Type':
                  'application/json',
              }),
        },

        ...(options.body === undefined
          ? {}
          : {
              body: JSON.stringify(
                options.body,
              ),
            }),
      },
    );

    const raw = await response.text();

    let data: unknown;

    try {
      data = JSON.parse(raw);
    } catch (cause) {
      throw new NerveApiError(
        response.ok ? 502 : response.status,
        'The server returned an unexpected response. ' +
          'Check saved history before repeating a request.',
        null,
        { cause },
      );
    }

    if (!response.ok) {
      const failure = z.object({
        error: z.string().optional(),
        retry_after_seconds: z.number().optional(),
      }).safeParse(data);

      const bodySeconds = failure.success
        ? failure.data.retry_after_seconds
        : undefined;

      const header = response.headers.get(
        'Retry-After',
      );

      let seconds = bodySeconds;

      if (
        seconds === undefined &&
        header !== null
      ) {
        const numeric = Number(header);

        seconds = Number.isFinite(numeric)
          ? numeric
          : (
              Date.parse(header) - Date.now()
            ) / 1000;
      }

      const retryAt =
        seconds !== undefined &&
        Number.isFinite(seconds) &&
        seconds > 0
          ? Date.now() + seconds * 1000
          : null;

      throw new NerveApiError(
        response.status,
        failure.success
          ? failure.data.error ??
              'NERVE request failed.'
          : 'NERVE request failed.',
        retryAt,
      );
    }

    const parsed = schema.safeParse(data);

    if (!parsed.success) {
      throw new NerveApiError(
        502,
        'The server response did not match this screen. ' +
          'Check saved history before repeating a request.',
        null,
        { cause: parsed.error },
      );
    }

    return parsed.data;
  } catch (cause) {
    if (cause instanceof NerveApiError) {
      throw cause;
    }

    throw new NerveApiError(
      0,
      controller.signal.aborted
        ? 'The request stopped or timed out. ' +
            'Check saved history before retrying.'
        : 'Could not reach the API. Check your connection ' +
            'and saved history.',
      null,
      { cause },
    );
  } finally {
    window.clearTimeout(timer);

    options.signal?.removeEventListener(
      'abort',
      abort,
    );
  }
}