/**
 * File: src/lib/supabase/env.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: getSupabasePublicConfig, getSupabaseServiceConfig.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export function getSupabasePublicConfig(): { url: string; anonKey: string; configured: boolean } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
  const configured =
    url.startsWith('https://') &&
    !url.includes('your-project-ref') &&
    anonKey.length > 20 &&
    !anonKey.includes('your-supabase-anon-key');

  return { url, anonKey, configured };
}

export function getSupabaseServiceConfig(): { url: string; serviceRoleKey: string; configured: boolean } {
  const { url } = getSupabasePublicConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  const configured =
    url.startsWith('https://') &&
    serviceRoleKey.length > 20 &&
    !serviceRoleKey.includes('your-supabase-service-role-key');

  return { url, serviceRoleKey, configured };
}
