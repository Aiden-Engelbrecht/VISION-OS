import { supabase } from './supabase';

export type Framework = {
  framework_id: number;
  business_id: number;
  framework_name: string;
  authority: string | null;
  description: string | null;
  is_active: boolean;
};

export type Requirement = {
  requirement_id: number;
  framework_id: number;
  requirement_title: string;
  description: string | null;
  frequency: string | null;
  next_due_date: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical';
};

export type Pagination = {
  limit: number;
  offset: number;
  total: number;
};

export type FrameworkList = {
  frameworks: Framework[];
  pagination: Pagination;
};

export type FrameworkDetail = {
  framework: Framework;
  requirements: Requirement[];
  pagination: Pagination;
};

export type CreateFrameworkInput = {
  framework_name: string;
  authority: string | null;
  description: string | null;
};

export type CreateRequirementInput = {
  requirement_title: string;
  description: string | null;
  frequency: string | null;
  next_due_date: string | null;
  priority: Requirement['priority'];
};

export class ComplianceApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ComplianceApiError';
    this.status = status;
  }
}

export function complianceErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';
}

async function request<T>(
  path: string,
  options: {
    body?: CreateFrameworkInput | CreateRequirementInput;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ComplianceApiError(
      'Your session has ended. Please sign out and sign in again.',
      401,
    );
  }

  const isWrite = options.body !== undefined;
  let response: Response;

  try {
    response = await fetch(`/api/compliance${path}`, {
      method: isWrite ? 'POST' : 'GET',
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(isWrite ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(isWrite ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw error;
    }

    throw new ComplianceApiError(
      isWrite
        ? 'The server could not be reached. Check the list before submitting again, because the save may have completed.'
        : 'Cannot reach the backend. Check that Express is running, then try again.',
      0,
    );
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Your session was rejected. Please sign out and sign in again.',
      403: 'You do not have access, or your account or business is inactive.',
      404: 'This framework was not found in your business.',
      409: 'This framework is inactive. New requirements cannot be added.',
    };

    const serverMessage =
      result !== null &&
      typeof result === 'object' &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : null;

    const message =
      messages[response.status] ??
      (response.status >= 500
        ? isWrite
          ? 'The server could not confirm the save. Check the list before submitting again.'
          : 'The backend could not load this information. Please try again.'
        : serverMessage ?? 'The request failed.');

    throw new ComplianceApiError(message, response.status);
  }

  if (result === null || typeof result !== 'object') {
    throw new ComplianceApiError(
      isWrite
        ? 'The server returned an unexpected response. Check the list before submitting again.'
        : 'The server returned an unexpected response.',
      502,
    );
  }

  return result as T;
}

export function listFrameworks(
  limit: number,
  offset: number,
  signal?: AbortSignal,
) {
  return request<FrameworkList>(
    `/frameworks?limit=${limit}&offset=${offset}`,
    { signal },
  );
}

export function getFramework(
  frameworkId: number,
  limit: number,
  offset: number,
  signal?: AbortSignal,
) {
  return request<FrameworkDetail>(
    `/frameworks/${frameworkId}?limit=${limit}&offset=${offset}`,
    { signal },
  );
}

export function createFramework(input: CreateFrameworkInput) {
  return request<{ framework: Framework }>('/frameworks', {
    body: input,
  });
}

export function createRequirement(
  frameworkId: number,
  input: CreateRequirementInput,
) {
  return request<{ requirement: Requirement }>(
    `/frameworks/${frameworkId}/requirements`,
    { body: input },
  );
}