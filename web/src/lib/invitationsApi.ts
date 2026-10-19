import {
  ApiError,
} from './businessApi';

import type {
  BusinessBranch,
} from './membersApi';

import {
  supabase,
} from './supabase';

export type InvitationRole =
  | 'Manager'
  | 'Operations Staff';

export type SettingsInvitationRole =
  'Manager';

export type InvitationStatus =
  | 'pending'
  | 'accepted'
  | 'revoked'
  | 'expired';

export type BusinessInvitation = {
  invitation_id: number;
  employee_id:
    | number
    | null;
  email: string;
  role_name:
    InvitationRole;
  status:
    InvitationStatus;
  expires_at: string;
  created_at: string;
  invited_by: {
    user_id: number;
    first_name: string;
    last_name: string;
  };
  branches:
    BusinessBranch[];
};

export type CreateInvitationInput = {
  email: string;
  role_name:
    SettingsInvitationRole;
  branch_ids: number[];
};

type RequestOptions = {
  method?:
    | 'GET'
    | 'POST'
    | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
};

async function request<T>(
  path: string,
  options:
    RequestOptions = {},
): Promise<T> {
  const {
    data,
    error,
  } =
    await supabase.auth
      .getSession();

  if (
    error ||
    !data.session
  ) {
    throw new ApiError(
      401,
      'Please sign in again.',
    );
  }

  let response: Response;

  try {
    response =
      await fetch(
        `/api/invitations${path}`,
        {
          method:
            options.method ??
            'GET',
          signal:
            options.signal,
          cache:
            'no-store',
          headers: {
            Authorization:
              `Bearer ${data.session.access_token}`,
            ...(
              options.body ===
              undefined
                ? {}
                : {
                    'Content-Type':
                      'application/json',
                  }
            ),
          },
          body:
            options.body ===
            undefined
              ? undefined
              : JSON.stringify(
                  options.body,
                ),
        },
      );
  } catch (error) {
    if (
      options.signal
        ?.aborted
    ) {
      throw error;
    }

    throw new ApiError(
      0,
      'Cannot reach VISION-OS. Check your connection and try again.',
    );
  }

  const result: unknown =
    await response
      .json()
      .catch(
        () => null,
      );

  if (!response.ok) {
    const message =
      result &&
      typeof result ===
        'object' &&
      'error' in result &&
      result.error &&
      typeof result.error ===
        'object' &&
      'message' in
        result.error &&
      typeof result.error
        .message ===
        'string'
        ? result.error
            .message
        : `The request failed (${response.status}).`;

    throw new ApiError(
      response.status,
      message,
    );
  }

  if (
    !result ||
    typeof result !==
      'object'
  ) {
    throw new ApiError(
      502,
      'The server returned an unexpected response.',
    );
  }

  return result as T;
}

export function getBusinessInvitations(
  signal?: AbortSignal,
): Promise<{
  invitations:
    BusinessInvitation[];
}> {
  return request(
    '/',
    { signal },
  );
}

export function createBusinessInvitation(
  input:
    CreateInvitationInput,
): Promise<{
  invitation: {
    invitation_id: number;
    email: string;
    role_name:
      SettingsInvitationRole;
    status: 'pending';
    expires_at: string;
  };
}> {
  return request(
    '/',
    {
      method: 'POST',
      body: input,
    },
  );
}

export function revokeBusinessInvitation(
  invitationId: number,
): Promise<{
  invitation_id: number;
  status: 'revoked';
}> {
  return request(
    `/${invitationId}`,
    {
      method: 'DELETE',
    },
  );
}

export function acceptBusinessInvitation(
  invitationId: number,
  input: {
    first_name: string;
    last_name: string;
  },
): Promise<{
  business_id: number;
  user_id: number;
  invitation_id: number;
}> {
  return request(
    `/${invitationId}/accept`,
    {
      method: 'POST',
      body: input,
    },
  );
}