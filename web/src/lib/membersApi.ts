import { supabase } from './supabase';
import { ApiError } from './businessApi';

export type BusinessMember = {
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
};

export type MembersResponse = {
  business_id: number;
  members: BusinessMember[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

export async function getBusinessMembers(
  limit: number,
  offset: number,
  signal: AbortSignal,
): Promise<MembersResponse> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ApiError(401, 'Please sign in again.');
  }

  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });

  let response: Response;

  try {
    response = await fetch(`/api/businesses/members?${query}`, {
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
      },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;

    throw new ApiError(
      0,
      'Cannot reach VISION-OS. Check your connection and try again.',
    );
  }

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      response.status,
      result?.error?.message ??
        `Could not load users (${response.status}).`,
    );
  }

  if (
    !result ||
    !Number.isInteger(result.business_id) ||
    !Array.isArray(result.members) ||
    !result.pagination ||
    !Number.isInteger(result.pagination.total) ||
    result.pagination.total < 0
  ) {
    throw new ApiError(502, 'The server returned an unexpected response.');
  }

  return result as MembersResponse;
}