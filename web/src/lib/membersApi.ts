import { ApiError } from './businessApi';
import { supabase } from './supabase';

export type BusinessBranch = {
  branch_id: number;
  branch_name: string;
};

export type BusinessMember = {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
  roles: string[];
  branches: BusinessBranch[];
};

export type RoleCount = {
  role_name: string;
  count: number;
};

export type MembersResponse = {
  business_id: number;
  members: BusinessMember[];
  role_counts: RoleCount[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

type GetBusinessMembersOptions = {
  limit: number;
  offset: number;
  role?: string;
  signal?: AbortSignal;
};

export async function getBusinessMembers({
  limit,
  offset,
  role,
  signal,
}: GetBusinessMembersOptions): Promise<MembersResponse> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ApiError(401, 'Please sign in again.');
  }

  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });

  if (role) {
    query.set('role', role);
  }

  let response: Response;

  try {
    response = await fetch(
      `/api/businesses/members?${query.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
        },
        signal,
      },
    );
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }

    throw new ApiError(
      0,
      'Cannot reach VISION-OS. Check your connection and try again.',
    );
  }

  const result: unknown = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    const message =
      result &&
      typeof result === 'object' &&
      'error' in result &&
      result.error &&
      typeof result.error === 'object' &&
      'message' in result.error &&
      typeof result.error.message === 'string'
        ? result.error.message
        : `Could not load users (${response.status}).`;

    throw new ApiError(response.status, message);
  }

  if (
    !result ||
    typeof result !== 'object' ||
    !('business_id' in result) ||
    !Number.isInteger(result.business_id) ||
    !('members' in result) ||
    !Array.isArray(result.members) ||
    !('role_counts' in result) ||
    !Array.isArray(result.role_counts) ||
    !('pagination' in result) ||
    !result.pagination ||
    typeof result.pagination !== 'object'
  ) {
    throw new ApiError(
      502,
      'The server returned an unexpected response.',
    );
  }

  const pagination = result.pagination;

  if (
    !('limit' in pagination) ||
    !('offset' in pagination) ||
    !('total' in pagination) ||
    typeof pagination.limit !== 'number' ||
    typeof pagination.offset !== 'number' ||
    typeof pagination.total !== 'number' ||
    !Number.isInteger(pagination.limit) ||
    !Number.isInteger(pagination.offset) ||
    !Number.isInteger(pagination.total) ||
    pagination.limit < 1 ||
    pagination.offset < 0 ||
    pagination.total < 0
  ) {
    throw new ApiError(
      502,
      'The server returned an unexpected response.',
    );
  }

  return result as MembersResponse;
}