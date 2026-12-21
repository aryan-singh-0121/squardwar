/**
 * File: src/lib/supabase/admin.ts
 * Kya Kam Hai (Job): Infrastructure library (supabase/admin) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: createServiceRoleSupabaseClient.
 * Dependencies: @supabase/supabase-js, ./env.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
