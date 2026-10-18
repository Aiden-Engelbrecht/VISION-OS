import { z } from 'zod';

import { supabase } from './supabase';

const idSchema = z.number().int().positive();

export const employeeSchema = z.object({
  employee_id: idSchema,
  business_id: idSchema,
  first_name: z.string(),
  last_name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  job_title: z.string().nullable(),
  department: z.string().nullable(),
  employment_status: z.enum([
    'active',
    'on_leave',
    'terminated',
  ]),
  start_date: z.string().nullable(),
  manager_user_id: idSchema.nullable(),
  manager_name: z.string().nullable(),
  linked_user_id: idSchema.nullable(),
  created_by: idSchema,
  revision: idSchema,
  created_at: z.string(),
  updated_at: z.string(),
});

export const employeeDocumentSchema = z.object({
  employee_document_id: idSchema,
  business_id: idSchema,
  employee_id: idSchema,
  file_name: z.string(),
  file_type: z.string(),
  byte_size: z.number(),
  storage_path: z.string(),
  upload_state: z.enum([
    'pending',
    'ready',
    'cancelled',
  ]),
  uploaded_by: idSchema,
  created_at: z.string(),
  uploaded_at: z.string().nullable(),
});

export type Employee = z.infer<
  typeof employeeSchema
>;

export type EmployeeDocument = z.infer<
  typeof employeeDocumentSchema
>;

const employeesResultSchema = z.object({
  employees: z.array(employeeSchema),
});

const managersResultSchema = z.object({
  managers: z.array(
    z.object({
      user_id: idSchema,
      name: z.string(),
    }),
  ),
});

const documentsResultSchema = z.object({
  employee_id: idSchema,
  documents: z.array(employeeDocumentSchema),
});

export class EmployeesApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'EmployeesApiError';
  }
}

async function token(): Promise<string> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new EmployeesApiError(
      'Please sign in again.',
      401,
    );
  }

  return data.session.access_token;
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
  } = {},
): Promise<T> {
  const accessToken = await token();

  const response = await fetch(
    `/api/employees${path}`,
    {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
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

  const payload: unknown = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    const parsed = z
      .object({
        error: z.string().optional(),
      })
      .safeParse(payload);

    throw new EmployeesApiError(
      parsed.success && parsed.data.error
        ? parsed.data.error
        : `Employees request failed (${response.status}).`,
      response.status,
    );
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    console.error(
      'Employees response mismatch',
      parsed.error.issues,
      payload,
    );

    throw new EmployeesApiError(
      'The Employees response was invalid.',
      502,
    );
  }

  return parsed.data;
}

export async function listEmployees(
  query = '',
): Promise<Employee[]> {
  const suffix = query
    ? `?q=${encodeURIComponent(query)}`
    : '';

  const result = await request(
    suffix,
    employeesResultSchema,
  );

  return result.employees;
}

export async function listManagers(): Promise<
  Array<{
    user_id: number;
    name: string;
  }>
> {
  const result = await request(
    '/managers',
    managersResultSchema,
  );

  return result.managers;
}

export async function createEmployee(input: {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  job_title: string;
  department: string;
  employment_status:
    Employee['employment_status'];
  start_date: string;
  manager_user_id: number | null;
}): Promise<Employee> {
  const result = await request(
    '',
    z.object({
      employee: employeeSchema,
    }),
    {
      method: 'POST',
      body: input,
    },
  );

  return result.employee;
}

export async function updateEmployee(
  employee: Employee,
  input: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    job_title: string;
    department: string;
    employment_status:
      Employee['employment_status'];
    start_date: string;
    manager_user_id: number | null;
  },
): Promise<Employee> {
  const result = await request(
    `/${employee.employee_id}`,
    z.object({
      employee: employeeSchema,
    }),
    {
      method: 'PATCH',
      body: {
        ...input,
        expected_revision:
          employee.revision,
      },
    },
  );

  return result.employee;
}

export async function listEmployeeDocuments(
  employeeId: number,
): Promise<EmployeeDocument[]> {
  const result = await request(
    `/${employeeId}/documents`,
    documentsResultSchema,
  );

  return result.documents;
}

export async function uploadEmployeeDocument(
  employeeId: number,
  file: File,
): Promise<void> {
  const accessToken = await token();

  const response = await fetch(
    `/api/employees/${employeeId}/documents`,
    {
      method: 'POST',
      headers: {
        Authorization:
          `Bearer ${accessToken}`,
        'Content-Type':
          'application/octet-stream',
        'X-File-Name': file.name,
        'X-File-Type': file.type,
      },
      body: file,
    },
  );

  if (!response.ok) {
    const payload: unknown =
      await response
        .json()
        .catch(() => null);

    const parsed = z
      .object({
        error: z.string().optional(),
      })
      .safeParse(payload);

    throw new EmployeesApiError(
      parsed.success && parsed.data.error
        ? parsed.data.error
        : 'The contract could not be uploaded.',
      response.status,
    );
  }
}

export async function downloadEmployeeDocument(
  employeeId: number,
  document: EmployeeDocument,
): Promise<void> {
  const accessToken = await token();

  const response = await fetch(
    `/api/employees/${employeeId}/documents/${document.employee_document_id}/download`,
    {
      headers: {
        Authorization:
          `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new EmployeesApiError(
      'The contract could not be downloaded.',
      response.status,
    );
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link =
    window.document.createElement('a');

  link.href = url;
  link.download = document.file_name;

  window.document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(
    () => URL.revokeObjectURL(url),
    1000,
  );
}