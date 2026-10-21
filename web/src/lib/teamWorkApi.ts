import { supabase } from './supabase';

const BASE = '/api/team-work';

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type TeamWorkOperation =
  | 'overview'
  | 'people.list'
  | 'relationship.list'
  | 'task.list'
  | 'task.get'
  | 'task.assign'
  | 'task.assign_to_manager'
  | 'submission.list'
  | 'submission.get'
  | 'submission.open'
  | 'submission.save'
  | 'submission.submit'
  | 'review.queue'
  | 'review.decide'
  | 'event.list';

export class TeamWorkApiError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
  ) {
    super(message);
    this.name = 'TeamWorkApiError';
    this.status = status;
  }
}

async function accessToken(): Promise<string> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new TeamWorkApiError(
      401,
      'Please sign in again.',
    );
  }

  return data.session.access_token;
}

async function responseBody(
  response: Response,
): Promise<unknown> {
  return response
    .json()
    .catch(() => null);
}

function evidenceFileType(
  file: File,
): string {
  const lowerName = file.name
    .trim()
    .toLowerCase();

  if (lowerName.endsWith('.docx')) {
    return DOCX_TYPE;
  }

  return file.type
    .trim()
    .toLowerCase();
}

export async function teamWorkOperation<T>(
  operation: TeamWorkOperation,
  input: Record<string, unknown> = {},
): Promise<T> {
  const token = await accessToken();

  let response: Response;

  try {
    response = await fetch(
      `${BASE}/operation`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          operation,
          input,
        }),
      },
    );
  } catch {
    throw new TeamWorkApiError(
      0,
      'Could not reach the backend. ' +
        'Check your connection and retry.',
    );
  }

  const body = await responseBody(response);

  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : `The request failed (${response.status}).`;

    throw new TeamWorkApiError(
      response.status,
      message,
    );
  }

  return body as T;
}

export async function uploadTeamWorkEvidence(
  submissionId: number,
  file: File,
  employeeNote: string,
): Promise<unknown> {
  const token = await accessToken();

  let response: Response;

  try {
    response = await fetch(
      `${BASE}/submissions/${submissionId}/evidence`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type':
            'application/octet-stream',
          'X-File-Name':
            encodeURIComponent(file.name),
          'X-File-Type':
            evidenceFileType(file),
          'X-Employee-Note':
            employeeNote,
        },
        body: file,
      },
    );
  } catch {
    throw new TeamWorkApiError(
      0,
      'Could not reach the backend. ' +
        'Check your connection and retry.',
    );
  }

  const body = await responseBody(response);

  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : `The upload failed (${response.status}).`;

    throw new TeamWorkApiError(
      response.status,
      message,
    );
  }

  return body;
}

export async function downloadTeamWorkEvidence(
  evidenceId: number,
  fileName: string,
): Promise<void> {
  const token = await accessToken();

  let response: Response;

  try {
    response = await fetch(
      `${BASE}/evidence/${evidenceId}/download`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
  } catch {
    throw new TeamWorkApiError(
      0,
      'Could not reach the backend. ' +
        'Check your connection and retry.',
    );
  }

  if (!response.ok) {
    const body = await responseBody(response);

    const message =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
        ? body.error
        : `The download failed (${response.status}).`;

    throw new TeamWorkApiError(
      response.status,
      message,
    );
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link =
    document.createElement('a');

  link.href = url;
  link.download = fileName;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}