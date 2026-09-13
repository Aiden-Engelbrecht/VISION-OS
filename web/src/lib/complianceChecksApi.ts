import { supabase } from './supabase';
import { ComplianceApiError } from './complianceApi';

export type AssessmentStatus =
  | 'compliant'
  | 'partially_compliant'
  | 'non_compliant';

export type AssessmentInput = {
  compliance_status: AssessmentStatus;
  findings: string;
};

export type Assessment = {
  check_id: number;
  requirement_id: number;
  performed_by: number;
  performed_at: string;
  compliance_status: AssessmentStatus;
  compliance_score: number;
  findings: string;
};

export type AssessmentHistory = {
  requirement_id: number;
  checks: Assessment[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

async function request<T>(
  path: string,
  options: {
    body?: AssessmentInput;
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
    if (options.signal?.aborted) throw error;

    throw new ComplianceApiError(
      isWrite
        ? 'The save could not be confirmed. Close this form and refresh history before submitting again.'
        : 'Cannot reach the backend. Check that Express is running, then retry.',
      0,
    );
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Your session was rejected. Please sign out and sign in again.',
      403: 'Assessment access is unavailable. Your permissions or account status may have changed.',
      404: 'This requirement could not be found in your business.',
      409: 'This framework is inactive. New assessments are blocked.',
    };

    const serverMessage =
      result !== null &&
      typeof result === 'object' &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : null;

    throw new ComplianceApiError(
      messages[response.status] ??
        (response.status >= 500
          ? isWrite
            ? 'The save could not be confirmed. Close this form and refresh history before submitting again.'
            : 'The server could not load assessment history.'
          : serverMessage ?? 'The assessment request failed.'),
      response.status,
    );
  }

  if (
    result === null ||
    typeof result !== 'object' ||
    Array.isArray(result)
  ) {
    throw new ComplianceApiError(
      isWrite
        ? 'Unexpected save response. Refresh history before submitting again.'
        : 'Unexpected assessment history response.',
      502,
    );
  }

  return result as T;
}

export async function getAssessmentHistory(
  requirementId: number,
  offset: number,
  signal?: AbortSignal,
): Promise<AssessmentHistory> {
  const result = await request<AssessmentHistory>(
    `/requirements/${requirementId}/checks?limit=10&offset=${offset}`,
    { signal },
  );

  if (
    result.requirement_id !== requirementId ||
    !Array.isArray(result.checks) ||
    !result.pagination ||
    !Number.isInteger(result.pagination.total) ||
    result.pagination.total < 0 ||
    result.pagination.limit !== 10 ||
    result.pagination.offset !== offset ||
    result.checks.some(
      (check) => check.requirement_id !== requirementId,
    )
  ) {
    throw new ComplianceApiError(
      'The server returned unexpected assessment history.',
      502,
    );
  }

  return result;
}

export async function recordAssessment(
  requirementId: number,
  input: AssessmentInput,
) {
  const result = await request<{ check: Assessment }>(
    `/requirements/${requirementId}/checks`,
    { body: input },
  );

  if (
    !result.check ||
    result.check.requirement_id !== requirementId ||
    !Number.isInteger(result.check.check_id)
  ) {
    throw new ComplianceApiError(
      'Unexpected save response. Refresh history before submitting again.',
      502,
    );
  }

  return result;
}