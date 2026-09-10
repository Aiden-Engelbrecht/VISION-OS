import { supabase } from './supabase';

export type BusinessContext =
  | {
      onboarding_required: true;
      business: null;
      user: null;
      roles: string[];
      permissions: string[];
    }
  | {
      onboarding_required: false;
      business: {
        business_id: number;
        business_name: string;
      };
      user: {
        user_id: number;
        first_name: string;
        last_name: string;
        email: string;
      };
      roles: string[];
      permissions: string[];
    };

export type OnboardingInput = {
  business_name: string;
  first_name: string;
  last_name: string;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(path: string, body?: OnboardingInput) {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ApiError(401, 'Please sign in again.');
  }

  let response: Response;

  try {
    response = await fetch(`/api/businesses/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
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
        `The request failed (${response.status}). Please try again.`,
    );
  }

  if (!result || typeof result !== 'object') {
    throw new ApiError(502, 'The server returned an unexpected response.');
  }

  return result;
}

export async function getBusinessContext(): Promise<BusinessContext> {
  return request('context');
}

export async function onboardBusiness(input: OnboardingInput) {
  return request('onboard', input);
}