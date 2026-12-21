/**
 * File: src/lib/supabase/client.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: createBrowserSupabaseClient.
 * Imports: @supabase/ssr, ./env.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicConfig } from './env';

export function createBrowserSupabaseClient() {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) {
    throw new Error('Supabase environment variables are not configured. Check .env.local.');
  }
  return createBrowserClient(url, anonKey);
}
