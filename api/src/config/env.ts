import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing configuration: ${name}`);
  }

  return value;
}

export const env = {
  supabaseUrl: required('SUPABASE_URL'),
  publishableKey: required('SUPABASE_PUBLISHABLE_KEY'),
  supabaseServiceRoleKey: required(
    'SUPABASE_SERVICE_ROLE_KEY',
  ),
  webAppUrl: required('WEB_APP_URL'),
};