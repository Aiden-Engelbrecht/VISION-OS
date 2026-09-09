import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

export function supabaseForUser(accessToken: string) {
  return createClient(
    env.supabaseUrl,
    env.publishableKey,
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}