import { supabase } from './supabase';

export type CurrentUserResponse = {
  user: {
    id: string;
    email: string | null;
  };
};

export async function getCurrentApiUser(): Promise<CurrentUserResponse> {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw error;
  }

  if (!data.session) {
    throw new Error('Sign in before checking the backend.');
  }

  const response = await fetch('/api/auth/me', {
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('Your session was rejected. Please sign in again.');
    }

    if (response.status === 503) {
      throw new Error('Authentication is temporarily unavailable.');
    }

    throw new Error(`Backend request failed: ${response.status}`);
  }

  return response.json();
}