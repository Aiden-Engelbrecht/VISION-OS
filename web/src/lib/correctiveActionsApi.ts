import { supabase } from './supabase';

export type ActionStatus = 'open' | 'in_progress' | 'completed';

export type CorrectiveAction = {
  action_id: number;
  check_id: number;
  assigned_user_id: number;
  action_title: string;
  description: string | null;
  due_date: string;
  status: ActionStatus;
  completed_at: string | null;
};

export type ListedAction = CorrectiveAction & {
  requirement_id: number;
  requirement_title: string;
  framework_id: number;
  framework_name: string;
  framework_active: boolean;
};

export type ActionList = {
  actions: ListedAction[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

export type ActionInput = {
  check_id: number;
  assigned_user_id: number;
  action_title: string;
  description: string | null;
  due_date: string;
};

export type Assignee = {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
};

export type AssigneePage = {
  business_id: number;
  members: Assignee[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

export class ActionApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ActionApiError';
    this.status = status;
  }
}

export function actionErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The request could not be completed.';
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    body?: ActionInput | {
      status: ActionStatus;
      expected_status: ActionStatus;
    };
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ActionApiError(
      'Please sign out and sign in again.',
      401,
    );
  }

  const method = options.method ?? 'GET';
  const isWrite = method !== 'GET';

  let response: Response;

  try {
    response = await fetch(path, {
      method,
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(isWrite ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;

    throw new ActionApiError(
      isWrite
        ? 'The save could not be confirmed. Refresh Corrective Actions and check the record before trying again.'
        : 'Cannot reach the backend. Check that Express is running, then retry.',
      0,
    );
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const serverMessage =
      result !== null &&
      typeof result === 'object' &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : null;

    let message = serverMessage ?? 'The request failed.';

    if (response.status === 401) {
      message = 'Your session was rejected. Please sign in again.';
    } else if (response.status === 403) {
      message = 'Access is unavailable. Your permissions or account status may have changed.';
    } else if (response.status === 404) {
      message = 'The requested record is unavailable in your current access scope.';
    } else if (response.status >= 500) {
      message = isWrite
        ? 'The server could not confirm the save. Refresh Corrective Actions before trying again.'
        : 'The server could not load this information.';
    }

    throw new ActionApiError(message, response.status);
  }

  if (
    result === null ||
    typeof result !== 'object' ||
    Array.isArray(result)
  ) {
    throw new ActionApiError(
      isWrite
        ? 'Unexpected save response. Refresh Corrective Actions before trying again.'
        : 'Unexpected server response.',
      502,
    );
  }

  return result as T;
}

export async function listCorrectiveActions(
  offset: number,
  signal?: AbortSignal,
): Promise<ActionList> {
  const result = await request<ActionList>(
    `/api/corrective-actions?limit=10&offset=${offset}`,
    { signal },
  );

  if (
    !Array.isArray(result.actions) ||
    !result.pagination ||
    result.pagination.limit !== 10 ||
    result.pagination.offset !== offset ||
    !Number.isInteger(result.pagination.total) ||
    result.pagination.total < 0
  ) {
    throw new ActionApiError('Unexpected action list response.', 502);
  }

  return result;
}

export async function getActionAssignees(
  offset: number,
  signal?: AbortSignal,
): Promise<AssigneePage> {
  const result = await request<AssigneePage>(
    `/api/businesses/members?limit=25&offset=${offset}`,
    { signal },
  );

  if (
    !Array.isArray(result.members) ||
    !result.pagination ||
    result.pagination.limit !== 25 ||
    result.pagination.offset !== offset ||
    !Number.isInteger(result.pagination.total) ||
    result.pagination.total < 0
  ) {
    throw new ActionApiError('Unexpected member list response.', 502);
  }

  return result;
}

export async function getAllActionAssignees(
  signal?: AbortSignal,
): Promise<Assignee[]> {
  const firstPage = await getActionAssignees(0, signal);
  const { limit, total } = firstPage.pagination;

  const remainingOffsets: number[] = [];

  for (let offset = limit; offset < total; offset += limit) {
    remainingOffsets.push(offset);
  }

  const remainingPages = await Promise.all(
    remainingOffsets.map((offset) =>
      getActionAssignees(offset, signal),
    ),
  );

  return [firstPage, ...remainingPages].flatMap(
    (page) => page.members,
  );
}

export async function createCorrectiveAction(input: ActionInput) {
  const result = await request<{ action: CorrectiveAction }>(
    '/api/corrective-actions',
    { method: 'POST', body: input },
  );

  if (
    !result.action ||
    !Number.isInteger(result.action.action_id) ||
    result.action.check_id !== input.check_id
  ) {
    throw new ActionApiError(
      'Unexpected save response. Check Corrective Actions before trying again.',
      502,
    );
  }

  return result.action;
}

export async function changeActionStatus(
  actionId: number,
  status: ActionStatus,
  expectedStatus: ActionStatus,
) {
  const result = await request<{ action: CorrectiveAction }>(
    `/api/corrective-actions/${actionId}/status`,
    {
      method: 'PATCH',
      body: {
        status,
        expected_status: expectedStatus,
      },
    },
  );

  if (!result.action || result.action.action_id !== actionId) {
    throw new ActionApiError(
      'Unexpected update response. Refresh Corrective Actions.',
      502,
    );
  }

  return result.action;
}