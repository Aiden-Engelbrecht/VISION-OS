import { z } from 'zod';
import { supabase } from './supabase';

const idSchema = z.number().int().positive();

const payslipSchema = z.object({
  payslip_id: idSchema,
  employee_id: idSchema,
  employee_name: z.string(),
  pay_period: z.string(),
  file_name: z.string(),
  byte_size: z.number(),
  uploaded_at: z.string(),
});

const payslipsResultSchema = z.object({
  payslips: z.array(payslipSchema),
});

const accountDataSchema = z.object({
  accounts: z.array(z.object({
    user_id: idSchema,
    name: z.string(),
    email: z.string(),
  })),
  employees: z.array(z.object({
    employee_id: idSchema,
    name: z.string(),
    linked_user_id: idSchema.nullable(),
    linked_user_name: z.string().nullable(),
    linked_user_email: z.string().nullable(),
  })),
});

export type EmployeePayslip = z.infer<typeof payslipSchema>;
export type PayslipAccountData = z.infer<typeof accountDataSchema>;

export class PayslipsApiError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
    this.name = 'PayslipsApiError';
  }
}

async function token(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new PayslipsApiError('Please sign in again.', 401);
  }

  return data.session.access_token;
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: 'GET' | 'PATCH';
    body?: unknown;
  } = {},
): Promise<T> {
  const accessToken = await token();

  const response = await fetch(`/api/employee-payslips${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
    },
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = z.object({ error: z.string().optional() }).safeParse(payload);
    throw new PayslipsApiError(
      parsed.success && parsed.data.error
        ? parsed.data.error
        : `Payslips request failed (${response.status}).`,
      response.status,
    );
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new PayslipsApiError('The Payslips response was invalid.', 502);
  }

  return parsed.data;
}

export async function listPayslips(): Promise<EmployeePayslip[]> {
  const result = await request('/', payslipsResultSchema);
  return result.payslips;
}

export async function listPayslipAccounts(): Promise<PayslipAccountData> {
  return request('/accounts', accountDataSchema);
}

export async function linkEmployeeAccount(
  employeeId: number,
  linkedUserId: number | null,
): Promise<void> {
  await request(
    `/employees/${employeeId}/account`,
    z.object({ linked: z.boolean() }),
    {
      method: 'PATCH',
      body: { linked_user_id: linkedUserId },
    },
  );
}

export async function uploadPayslip(
  employeeId: number,
  payPeriod: string,
  file: File,
): Promise<void> {
  const accessToken = await token();

  const response = await fetch('/api/employee-payslips', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'X-Employee-Id': String(employeeId),
      'X-Pay-Period': payPeriod,
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  });

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const parsed = z.object({ error: z.string().optional() }).safeParse(payload);
    throw new PayslipsApiError(
      parsed.success && parsed.data.error
        ? parsed.data.error
        : 'The payslip could not be uploaded.',
      response.status,
    );
  }
}

export async function downloadPayslip(
  payslip: EmployeePayslip,
): Promise<void> {
  const accessToken = await token();

  const response = await fetch(
    `/api/employee-payslips/${payslip.payslip_id}/download`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new PayslipsApiError(
      'The payslip could not be downloaded.',
      response.status,
    );
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');

  link.href = url;
  link.download = payslip.file_name;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}