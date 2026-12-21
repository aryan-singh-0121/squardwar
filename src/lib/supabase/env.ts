/**
 * File: src/lib/supabase/env.ts
 * Kya Kam Hai (Job): Infrastructure library (supabase/env) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: getSupabasePublicConfig, getSupabaseServiceConfig.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
