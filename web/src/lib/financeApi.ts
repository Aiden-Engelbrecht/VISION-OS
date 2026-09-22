import { z } from 'zod';
import { supabase } from './supabase';

const id = z.number().int().positive();
const nullableText = z.string().nullable();
const money = z.string().regex(/^-?\d+(?:\.\d+)?$/);

export const transactionSchema = z.object({
  transaction_id: id,
  business_id: id,
  customer_id: id.nullable(),
  branch_id: id,
  transaction_type_id: id,

  kind: z.enum(['invoice', 'payment', 'income', 'expense']),
  category: z.enum(['receivable', 'cash_in', 'cash_out']),

  recorded_by: id,
  reference_number: z.string(),
  amount: money,
  currency: z.literal('ZAR'),
  status: z.enum(['draft', 'issued', 'posted', 'void']),

  issue_date: nullableText,
  due_date: nullableText,
  transaction_date: z.string(),
  occurred_on: z.string(),

  invoice_id: id.nullable(),
  description: nullableText,

  issued_at: nullableText,
  voided_at: nullableText,
  void_reason: nullableText,

  revision: z.number().int().positive(),
  created_at: z.string(),
  updated_at: z.string(),
  request_id: z.string(),

  customer_name: nullableText,
  branch_name: z.string(),
  recorded_by_name: nullableText,

  paid_amount: money,
  outstanding_amount: money,
  payment_status: z.string(),
  overdue: z.boolean(),
});

export type FinanceTransaction =
  z.infer<typeof transactionSchema>;

export const paginationSchema = z.object({
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

export type FinancePagination =
  z.infer<typeof paginationSchema>;

export const transactionsSchema = z.object({
  transactions: z.array(transactionSchema),
  pagination: paginationSchema,
});

const lineSchema = z.object({
  line_id: id,
  position: z.number().int().positive(),
  description: z.string(),
  quantity: money,
  unit_price: money,
  line_total: money,
});

export const detailSchema = z.object({
  transaction: transactionSchema,
  lines: z.array(lineSchema),
  replayed: z.boolean().optional(),
});

export type FinanceDetail = z.infer<typeof detailSchema>;

export const optionsSchema = z.object({
  currency: z.literal('ZAR'),
  today: z.string(),

  customers: z.array(
    z.object({
      customer_id: id,
      customer_name: z.string(),
      email: nullableText,
    }),
  ),

  pagination: paginationSchema,

  branches: z.array(
    z.object({
      branch_id: id,
      branch_name: z.string(),
    }),
  ),
});

export const overviewSchema = z.object({
  business_id: id,
  currency: z.literal('ZAR'),
  from_date: z.string(),
  to_date: z.string(),

  cash: z.object({
    cash_in: money,
    cash_out: money,
    net_cash_movement: money,
  }),

  receivables_now: z.object({
    outstanding: money,
    overdue: money,
    open_invoice_count: z.number().int().nonnegative(),
  }),

  as_of: z.string(),
});

export const auditSchema = z.object({
  events: z.array(
    z.object({
      audit_log_id: z.union([z.string(), z.number()]),
      action: z.string(),
      entity_name: z.literal('financial_transaction'),
      entity_id: z.string(),
      description: nullableText,
      action_date: z.string(),
      actor_name: nullableText,
    }),
  ),

  pagination: paginationSchema,
});

export class FinanceError extends Error {
  readonly status: number;

  constructor(
    message: string,
    status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'FinanceError';
    this.status = status;
  }
}

export function financePath(
  path: string,
  values: Record<string, string | number | undefined> = {},
) {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      query.set(key, String(value));
    }
  }

  const suffix = query.toString();

  return `${path}${suffix ? `?${suffix}` : ''}`;
}

export async function financeRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    throw new FinanceError(
      'Could not read your session. Please sign in again.',
      401,
      { cause: error },
    );
  }

  if (!session) {
    throw new FinanceError('Please sign in again.', 401);
  }

  let response: Response;

  try {
    response = await fetch(`/api/finance${path}`, {
      method: options.method ?? 'GET',
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(options.body === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
      },
      body:
        options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
    });
  } catch (cause) {
    if (options.signal?.aborted) throw cause;

    throw new FinanceError(
      'Could not reach the API. Check your connection and that Express is running.',
      0,
      { cause },
    );
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch (cause) {
    throw new FinanceError(
      'The server returned an unreadable response. Check saved records before repeating a write.',
      response.status,
      { cause },
    );
  }

  if (!response.ok) {
    const parsed = z
      .object({ error: z.string() })
      .safeParse(body);

    throw new FinanceError(
      parsed.success
        ? parsed.data.error
        : `Finance request failed (${response.status}).`,
      response.status,
    );
  }

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    console.error('Finance response mismatch:', {
      path,
      issues: parsed.error.issues,
    });

    throw new FinanceError(
      'The server returned an unexpected response. Check saved records before repeating a write.',
      502,
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export function financeMoney(value: string) {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
  }).format(Number(value));
}

export function financeDate(value: string | null) {
  if (!value) return '—';

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-ZA', {
        timeZone: 'Africa/Johannesburg',
      });
}

export function financeToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function financeText(data: FormData, key: string) {
  return String(data.get(key) ?? '').trim();
}