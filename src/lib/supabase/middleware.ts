/**
 * File: src/lib/supabase/middleware.ts
 * Purpose: Core library utility (supabase) providing security, caching, external API, or validation primitives.
 * Exports: updateSupabaseSession.
 * Imports: @supabase/ssr, next/server, ./env.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabasePublicConfig } from './env';

export async function updateSupabaseSession(request: NextRequest, response: NextResponse) {
  const { url, anonKey, configured } = getSupabasePublicConfig();
  if (!configured) {
    return { response, user: null };
  }

  // Skip remote auth verification for anonymous requests without Supabase session cookies
  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (!hasAuthCookie) {
    return { response, user: null };
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  try {
    const { data: claimsData } = await supabase.auth.getClaims();
    const claims = claimsData?.claims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims?.sub && typeof claims.exp === 'number' && claims.exp - nowSec > 60) {
      return {
        response,
        user: {
          id: claims.sub,
          email: typeof claims.email === 'string' ? claims.email : undefined,
        },
      };
    }
  } catch {
    // Fall back cleanly to remote session refresh check below
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user };
}
