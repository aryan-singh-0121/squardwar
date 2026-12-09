import { createClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from './env';

/**
 * Cookie-less public Supabase client safe for Next.js `unstable_cache` / static /
 * public anonymous queries across tournaments, CMS settings, and leaderboards.
 */
export function createPublicSupabaseClient() {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
