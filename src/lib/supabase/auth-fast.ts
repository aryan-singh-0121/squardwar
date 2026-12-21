/**
 * File: src/lib/supabase/auth-fast.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: FastAuthUser, getFastAuthUser.
 * Imports: @supabase/supabase-js.
 * Security: getFastAuthUser.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

export interface FastAuthUser {
  id: string;
  email?: string;
  phone?: string;
}

/**
 * Resolves the authenticated Supabase user from local cryptographically verified JWT claims
 * (`getClaims()`) when >60s validity remains, eliminating the 150-350ms remote GoTrue `/user`
 * network hop on interactive API routes while safely falling back to `getUser()`.
 */
export async function getFastAuthUser(
  supabase: SupabaseClient
): Promise<FastAuthUser | null> {
  const authApi = supabase.auth as unknown as {
    getClaims?: () => Promise<{ data?: { claims?: Record<string, unknown> | null } | null }>;
    getUser: () => Promise<{
      data: { user: { id: string; email?: string; phone?: string } | null };
    }>;
  };

  if (typeof authApi.getClaims === 'function') {
    try {
      const { data: claimsData } = await authApi.getClaims();
      const claims = claimsData?.claims;
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        claims &&
        typeof claims.sub === 'string' &&
        typeof claims.exp === 'number' &&
        claims.exp - nowSec > 60
      ) {
        return {
          id: claims.sub,
          email: typeof claims.email === 'string' ? claims.email : undefined,
          phone: typeof claims.phone === 'string' ? claims.phone : undefined,
        };
      }
    } catch {
      // Fall back cleanly to remote verification below
    }
  }

  const { data } = await authApi.getUser();
  if (!data?.user) return null;
  return {
    id: data.user.id,
    email: data.user.email,
    phone: data.user.phone,
  };
}
