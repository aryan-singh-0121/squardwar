import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicConfig } from './env';

export function createBrowserSupabaseClient() {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) {
    throw new Error('Supabase environment variables are not configured. Check .env.local.');
  }
  return createBrowserClient(url, anonKey);
}
