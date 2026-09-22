import { z } from 'zod';
import { supabase } from './supabase';

export const reportTypeSchema = z.enum([
  'invoices',
  'cash',
  'projects',
  'tasks',
  'compliance',
  'actions',
  'customers',
  'interactions',
]);

export type ReportType = z.infer<
  typeof reportTypeSchema
>;

const scalar = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const money = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/);

export const filtersSchema = z.object({
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  q: z.string().optional(),
  status: z.string().optional(),
});

export type ReportFilters = z.infer<
  typeof filtersSchema
>;

const paginationSchema = z.object({
  limit: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

export type ReportPagination = z.infer<
  typeof paginationSchema
>;

const summarySchema = z.object({
  total: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),

  by_status: z.record(
    z.string(),
    z.number().int().nonnegative(),
  ),

  paid_amount: money,
  outstanding_amount: money,
  cash_in: money,
  cash_out: money,
  net_cash_movement: money,
});

const monthlySchema = z.array(
  z.object({
    month: z.string(),
    records: z.number().int().nonnegative(),
    cash_in: money,
    cash_out: money,
  }),
);

const baseShape = {
  report_type: reportTypeSchema,
  filters: filtersSchema,
  as_of: z.string(),
  date_basis: z.string(),
  columns: z.array(z.string()),
  summary: summarySchema,
  monthly: monthlySchema,
};

export const previewSchema = z.object({
  ...baseShape,

  rows: z.array(
    z.record(z.string(), scalar),
  ),

  pagination: paginationSchema,
});

export type ReportData = z.infer<
  typeof previewSchema
>;

export const dashboardSchema = z.object({
  business_id: z.number().int().positive(),
  as_of: z.string(),

  modules: z.record(
    z.string(),
    z.object(baseShape),
  ),
});

export const catalogSchema = z.object({
  reports: z.array(
    z.object({
      report_type: reportTypeSchema,
      label: z.string(),
      date_basis: z.string(),
      columns: z.array(z.string()),
    }),
  ),

  max_snapshot_rows: z.number().int().positive(),
});

export type ReportTemplate =
  z.infer<typeof catalogSchema>['reports'][number];

const metadataSchema = z.object({
  report_id: z.number().int().positive(),
  business_id: z.number().int().positive(),
  requested_by: z.number().int().positive(),

  report_type: reportTypeSchema,
  title: z.string(),
  generated_at: z.string(),
  filters: filtersSchema,

  output_format: z.literal('json'),
  request_id: z.string(),
});

export const historySchema = z.object({
  reports: z.array(metadataSchema),
  pagination: paginationSchema,
});

export const savedSchema = z.object({
  report: metadataSchema.extend({
    snapshot: previewSchema.extend({
      business_id: z.number().int().positive(),
      business_name: z.string(),
    }),
  }),

  replayed: z.boolean().optional(),
});

export type SavedReport =
  z.infer<typeof savedSchema>['report'];

export const generationSchema = filtersSchema
  .extend({
    report_type: reportTypeSchema,

    title: z
      .string()
      .trim()
      .min(1)
      .max(160),

    request_id: z.string().uuid(),
  })
  .strict();

export type GenerationInput = z.infer<
  typeof generationSchema
>;

export class ReportsApiError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);

    this.name = 'ReportsApiError';
    this.status = status;
  }
}

export function reportPath(
  path: string,
  values: Record<
    string,
    string | number | undefined
  > = {},
) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }

  return path + (
    params.size ? `?${params}` : ''
  );
}

async function reportResponse(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
  } = {},
) {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new ReportsApiError(
      401,
      'Please sign in again.',
      { cause: error },
    );
  }

  if (!session) {
    throw new ReportsApiError(
      401,
      'Please sign in again.',
    );
  }

  let response: Response;

  try {
    response = await fetch(
      `/api/reports${path}`,
      {
        method: options.method ?? 'GET',
        signal: options.signal,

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

        body:
          options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
      },
    );
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    throw new ReportsApiError(
      0,
      'Could not reach Reports. Check your connection and that Express is running.',
      { cause },
    );
  }

  if (!response.ok) {
    let message =
      `Reports request failed (${response.status}).`;

    try {
      const parsed = z
        .object({ error: z.string() })
        .safeParse(await response.json());

      if (parsed.success) {
        message = parsed.data.error;
      }
    } catch {
      // Retain the HTTP error when its body is unreadable.
    }

    if (response.status === 401) {
      message += ' Sign out and sign in again.';
    }

    if (response.status === 429) {
      message += ' Wait before retrying.';
    }

    throw new ReportsApiError(
      response.status,
      message,
    );
  }

  return response;
}

function checkBusiness(
  value: unknown,
  businessId: number,
): void {
  if (!value || typeof value !== 'object') {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item) =>
      checkBusiness(item, businessId),
    );

    return;
  }

  const object =
    value as Record<string, unknown>;

  if (
    'business_id' in object &&
    object.business_id !== businessId
  ) {
    throw new ReportsApiError(
      502,
      'Unexpected business in report response.',
    );
  }

  Object.values(object).forEach((item) =>
    checkBusiness(item, businessId),
  );
}

export async function reportsRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  businessId: number,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const response = await reportResponse(
    path,
    options,
  );

  let body: unknown;

  try {
    body = await response.json();
  } catch (cause) {
    throw new ReportsApiError(
      502,
      'Reports returned an unreadable response. Check saved history before generating again.',
      { cause },
    );
  }

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    console.error(
      'Reports response mismatch:',
      {
        path,
        issues: parsed.error.issues,
      },
    );

    throw new ReportsApiError(
      502,
      'Reports returned an unexpected response. Check saved history before generating again.',
      { cause: parsed.error },
    );
  }

  checkBusiness(parsed.data, businessId);

  return parsed.data;
}

export async function downloadSavedReport(
  id: number,
  format: 'csv' | 'pdf',
  signal: AbortSignal,
) {
  const response = await reportResponse(
    `/${id}/export?format=${format}`,
    { signal },
  );

  const expected =
    format === 'pdf'
      ? 'application/pdf'
      : 'text/csv';

  if (
    !response.headers
      .get('content-type')
      ?.includes(expected)
  ) {
    throw new ReportsApiError(
      502,
      'Unexpected download format.',
    );
  }

  const blob = await response.blob();

  if (signal.aborted) return;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download =
    `vision-report-${id}.${format}`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function reportLabel(value: string) {
  return value.replaceAll('_', ' ');
}

export function reportTime(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-ZA', {
        timeZone: 'Africa/Johannesburg',
      });
}

export function reportMoney(
  value: string | number,
) {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
  }).format(Number(value));
}

export function reportCell(
  column: string,
  value: unknown,
) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (
    [
      'amount',
      'paid_amount',
      'outstanding_amount',
      'cash_in',
      'cash_out',
      'budget',
    ].includes(column)
  ) {
    return reportMoney(String(value));
  }

  if (
    column.endsWith('_at') ||
    column === 'interaction_date'
  ) {
    return reportTime(String(value));
  }

  return String(value);
}

export function readPendingReport(
  key: string,
): GenerationInput | null {
  const stored = sessionStorage.getItem(key);

  if (!stored) return null;

  const parsed = generationSchema.safeParse(
    JSON.parse(stored),
  );

  if (!parsed.success) {
    throw new Error(
      'Stored report request is invalid.',
    );
  }

  return parsed.data;
}