/**
 * File: src/lib/supabase/public.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: createPublicSupabaseClient.
 * Imports: @supabase/supabase-js, ./env.
 * Caching: unstable_cache.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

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
