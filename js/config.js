/**
 * Supabase Project Configuration
 *
 * Replace SUPABASE_URL and SUPABASE_ANON_KEY with your own Supabase project's
 * public credentials from: Project Settings -> API -> Project URL & anon/public key.
 *
 * SECURITY NOTE:
 * Never place your `service_role` key in frontend code. Only use the public `anon` key.
 */
export const SUPABASE_CONFIG = {
  url: 'YOUR_SUPABASE_URL',
  anonKey: 'YOUR_SUPABASE_ANON_KEY'
};

export function isSupabaseConfigured() {
  const { url, anonKey } = SUPABASE_CONFIG;
  return (
    typeof url === 'string' &&
    url.startsWith('https://') &&
    !url.includes('YOUR_SUPABASE_URL') &&
    typeof anonKey === 'string' &&
    anonKey.length > 20 &&
    !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}
