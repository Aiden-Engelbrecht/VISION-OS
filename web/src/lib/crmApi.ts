import { z } from 'zod';

import { supabase } from './supabase';

const idSchema = z.number().int().positive();

const countSchema = z.number().int().nonnegative();

const timestampSchema = z.string().refine(
  (value) => Number.isFinite(Date.parse(value)),
  'Expected a valid timestamp.',
);

export const contractOptions = [
  'none',
  'pending',
  'active',
  'expired',
  'terminated',
] as const;

export const interactionOptions = [
  'call',
  'email',
  'meeting',
  'note',
  'other',
] as const;

export const customerSchema = z.object({
  customer_id: idSchema,
  business_id: idSchema,
  customer_name: z.string(),
  contact_person: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  contract_status: z.enum(contractOptions),
  is_active: z.boolean(),
  created_by: idSchema,
  revision: idSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
  interaction_count: countSchema,
  last_interaction_at: timestampSchema.nullable(),
  needs_follow_up: z.boolean(),
});

export const interactionSchema = z.object({
  interaction_id: idSchema,
  business_id: idSchema,
  customer_id: idSchema,
  user_id: idSchema,
  interaction_type: z.enum(interactionOptions),
  notes: z.string(),
  interaction_date: timestampSchema,
  voided_at: timestampSchema.nullable(),
  voided_by: idSchema.nullable(),
  void_reason: z.string().nullable(),
  revision: idSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
  customer_name: z.string(),
  customer_active: z.boolean(),
  recorded_by_name: z.string().nullable(),
});

export const paginationSchema = z.object({
  limit: idSchema,
  offset: countSchema,
  total: countSchema,
});

export const customerResultSchema = z.object({
  customer: customerSchema,
});

export const customersResultSchema = z.object({
  customers: z.array(customerSchema),
  pagination: paginationSchema,
});

export const interactionResultSchema = z.object({
  interaction: interactionSchema,
});

export const interactionsResultSchema = z.object({
  customer_id: idSchema,
  interactions: z.array(interactionSchema),
  pagination: paginationSchema,
});

export const clientDocumentSchema = z.object({
  client_document_id: idSchema,
  business_id: idSchema,
  customer_id: idSchema,
  file_name: z.string().min(1),
  file_type: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  byte_size: z.number().int().positive(),
  uploaded_by: idSchema.optional(),
  created_at: timestampSchema,
  completed_at: timestampSchema.nullable(),
  uploaded_by_name: z.string().nullable().optional(),
});

const clientDocumentUploadSchema = z.object({
  client_document_id: idSchema,
  business_id: idSchema,
  customer_id: idSchema,
  file_name: z.string().min(1),
  file_type: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  byte_size: z.number().int().positive(),
  storage_path: z.string().min(1),
  upload_state: z.string(),
  created_at: timestampSchema.optional(),
  completed_at: timestampSchema.nullable().optional(),
});

export const clientDocumentsResultSchema = z.object({
  customer_id: idSchema,
  documents: z.array(clientDocumentSchema),
});

const clientDocumentResultSchema = z.object({
  document: clientDocumentUploadSchema,
});

const clientDocumentUploadResultSchema = z.object({
  uploaded: z.literal(true),
});

const clientDocumentDeleteResultSchema = z.object({
  deleted: z.literal(true),
});

export const overviewSchema = z.object({
  business_id: idSchema,
  as_of: timestampSchema,

  customers: z.object({
    total_customers: countSchema,
    active_customers: countSchema,
    inactive_customers: countSchema,
    active_contracts: countSchema,
    pending_contracts: countSchema,
    needs_follow_up: countSchema,
  }),

  valid_interactions_last_30_days: countSchema,
  follow_up_rule: z.string(),
});

export const auditResultSchema = z.object({
  events: z.array(
    z.object({
      audit_log_id: z.string(),
      business_id: idSchema,
      user_id: idSchema.nullable(),
      action: z.enum(['CREATE', 'UPDATE', 'DELETE']),
      entity_name: z.enum([
        'customer',
        'customer_interaction',
      ]),
      entity_id: z.string(),
      description: z.string().nullable(),
      ip_address: z.string().nullable(),
      action_date: timestampSchema,
      actor_name: z.string().nullable(),
    }),
  ),

  pagination: paginationSchema,
});

export type Customer = z.infer<typeof customerSchema>;

export type Interaction = z.infer<typeof interactionSchema>;

export type Pagination = z.infer<typeof paginationSchema>;

export type ClientDocument = z.infer<
  typeof clientDocumentSchema
>;

export class CrmError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'CrmError';
    this.status = status;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
};

function assertBusiness(
  value: unknown,
  businessId: number,
): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      assertBusiness(item, businessId);
    }

    return;
  }

  if (value === null || typeof value !== 'object') {
    return;
  }

  const record = value as Record<string, unknown>;

  if (
    'business_id' in record &&
    record.business_id !== businessId
  ) {
    throw new CrmError(
      502,
      'The response did not match your current business. Reload your workspace.',
    );
  }

  for (const item of Object.values(record)) {
    assertBusiness(item, businessId);
  }
}

export async function crmRequest<T>(
  businessId: number,
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const isWrite = method !== 'GET';

  const controller = new AbortController();
  const abort = () => controller.abort();

  options.signal?.addEventListener('abort', abort, {
    once: true,
  });

  if (options.signal?.aborted) {
    controller.abort();
  }

  const timeout = window.setTimeout(abort, 20000);

  try {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) {
      throw new CrmError(
        401,
        'Your session could not be read. Please sign in again.',
        { cause: sessionError },
      );
    }

    if (!sessionData.session) {
      throw new CrmError(
        401,
        'Please sign in again.',
      );
    }

    const response = await fetch(`/api/crm${path}`, {
      method,
      signal: controller.signal,

      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,

        ...(options.body === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
      },

      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });

    const text = await response.text();

    let json: unknown;

    try {
      json = JSON.parse(text);
    } catch (cause) {
      throw new CrmError(
        response.ok ? 502 : response.status,
        isWrite
          ? 'The server returned an unexpected response. Check saved records before repeating this change.'
          : 'The server returned an unexpected response. Check that Express is running.',
        { cause },
      );
    }

    if (!response.ok) {
      const errorBody = z.object({
        error: z.string().optional(),
        message: z.string().optional(),
      }).safeParse(json);

      const serverMessage = errorBody.success
        ? errorBody.data.error ?? errorBody.data.message
        : undefined;

      throw new CrmError(
        response.status,
        response.status === 401
          ? 'Your session was rejected. Please sign in again.'
          : serverMessage ??
            `CRM request failed (${response.status}).`,
      );
    }

    const result = schema.safeParse(json);

    if (!result.success) {
      throw new CrmError(
        502,
        isWrite
          ? 'The saved response did not match the CRM contract. Check saved records before trying again.'
          : 'The server response did not match the CRM contract.',
        { cause: result.error },
      );
    }

    assertBusiness(result.data, businessId);

    return result.data;
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    if (cause instanceof CrmError) {
      throw cause;
    }

    throw new CrmError(
      0,
      isWrite
        ? 'The connection was interrupted. Your change may have saved. Reload and check the records before repeating it.'
        : 'Could not reach CRM. Check your connection and that Express is running.',
      { cause },
    );
  } finally {
    window.clearTimeout(timeout);

    options.signal?.removeEventListener('abort', abort);
  }
}

const CLIENT_DOCUMENT_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

function clientDocumentType(file: File) {
  if (
    CLIENT_DOCUMENT_TYPES.includes(
      file.type as (typeof CLIENT_DOCUMENT_TYPES)[number],
    )
  ) {
    return file.type as (typeof CLIENT_DOCUMENT_TYPES)[number];
  }

  if (file.name.toLowerCase().endsWith('.pdf')) {
    return 'application/pdf';
  }

  if (file.name.toLowerCase().endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  throw new CrmError(
    400,
    'Choose a PDF or DOCX document.',
  );
}

async function crmAccessToken(): Promise<string> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new CrmError(
      401,
      'Please sign in again.',
    );
  }

  return data.session.access_token;
}

async function rawCrmDocumentRequest(
  path: string,
  file: File,
): Promise<void> {
  const accessToken = await crmAccessToken();

  const response = await fetch(`/api/crm${path}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
    },
    body: file,
  });

  const text = await response.text();

  let payload: unknown = null;

  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // The status below still gives the user a useful error.
  }

  if (!response.ok) {
    const parsed = z.object({
      error: z.string().optional(),
    }).safeParse(payload);

    throw new CrmError(
      response.status,
      parsed.success && parsed.data.error
        ? parsed.data.error
        : 'Document upload failed. Please try again.',
    );
  }

  const valid =
    clientDocumentUploadResultSchema.safeParse(payload);

  if (!valid.success) {
    throw new CrmError(
      502,
      'The document upload response was invalid.',
    );
  }
}

export async function uploadClientDocument(
  businessId: number,
  customerId: number,
  file: File,
): Promise<ClientDocument> {
  if (file.size < 1) {
    throw new CrmError(
      400,
      'Choose a document that is not empty.',
    );
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new CrmError(
      400,
      'Document files must be 10 MB or smaller.',
    );
  }

  const fileType = clientDocumentType(file);

  const prepared = await crmRequest(
    businessId,
    `/customers/${customerId}/documents/prepare`,
    clientDocumentResultSchema,
    {
      method: 'POST',
      body: {
        file_name: file.name,
        file_type: fileType,
        byte_size: file.size,
      },
    },
  );

  const documentId =
    prepared.document.client_document_id;

  try {
    await rawCrmDocumentRequest(
      `/customers/${customerId}/documents/${documentId}/content`,
      file,
    );

    const completed = await crmRequest(
      businessId,
      `/customers/${customerId}/documents/${documentId}/complete`,
      clientDocumentResultSchema,
      {
        method: 'POST',
        body: {},
      },
    );

    return {
      client_document_id:
        completed.document.client_document_id,
      business_id: completed.document.business_id,
      customer_id: completed.document.customer_id,
      file_name: completed.document.file_name,
      file_type: completed.document.file_type,
      byte_size: completed.document.byte_size,
      created_at:
        completed.document.created_at ??
        new Date().toISOString(),
      completed_at:
        completed.document.completed_at ??
        new Date().toISOString(),
    };
  } catch (cause) {
    try {
      await crmRequest(
        businessId,
        `/customers/${customerId}/documents/${documentId}/cancel`,
        z.object({
          cancelled: z.literal(true),
          cleanup_pending: z.boolean(),
        }),
        {
          method: 'POST',
          body: {},
        },
      );
    } catch {
      // The original upload error is more useful.
    }

    throw cause;
  }
}

export async function downloadClientDocument(
  customerId: number,
  document: ClientDocument,
): Promise<void> {
  const accessToken = await crmAccessToken();

  const response = await fetch(
    `/api/crm/customers/${customerId}/documents/${document.client_document_id}/download`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new CrmError(
      response.status,
      'Document download failed. Please try again.',
    );
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  const link = window.document.createElement('a');

  link.href = url;
  link.download = document.file_name;
  link.style.display = 'none';

  window.document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

export async function deleteClientDocument(
  businessId: number,
  customerId: number,
  document: ClientDocument,
): Promise<void> {
  await crmRequest(
    businessId,
    `/customers/${customerId}/documents/${document.client_document_id}`,
    clientDocumentDeleteResultSchema,
    {
      method: 'DELETE',
    },
  );
}

export function crmPath(
  path: string,
  values: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }

  const query = params.toString();

  return query ? `${path}?${query}` : path;
}

export function crmDate(value: string | null): string {
  if (!value) return '—';

  return new Intl.DateTimeFormat('en-ZA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Johannesburg',
  }).format(new Date(value));
}

export function localDateInput(
  value: string | null,
): string {
  if (!value) return '';

  const date = new Date(value);

  date.setMinutes(
    date.getMinutes() - date.getTimezoneOffset(),
  );

  return date.toISOString().slice(0, 16);
}

export function formText(
  form: FormData,
  name: string,
): string {
  return String(form.get(name) ?? '').trim();
}