/**
 * File: src/lib/supabase/admin.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: createServiceRoleSupabaseClient.
 * Imports: @supabase/supabase-js, ./env.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createClient } from '@supabase/supabase-js';
import { getSupabaseServiceConfig } from './env';

/**
 * Server-only privileged client. NEVER import in client components.
 */
export function createServiceRoleSupabaseClient() {
  const { url, serviceRoleKey, configured } = getSupabaseServiceConfig();
  if (!configured) {
    return null;
  }
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
