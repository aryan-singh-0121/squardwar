/**
 * File: src/features/auth/session.ts
 * Kya Kam Hai (Job): Domain service (auth/session) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: AuthSessionContext, getAuthSessionContext.
 * Dependencies: react, @/lib/cache/user-data, next/headers, @/lib/supabase/server, @/lib/supabase/env (+2 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { cache } from 'react';
import { getCachedUserIdentityBundle } from '@/lib/cache/user-data';
import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import type { AdminRole, Profile } from '@/types/database';

type AuthSummaryUser = {
  id: string;
  email?: string;
  phone?: string;
  aal?: 'aal1' | 'aal2' | null;
  email_confirmed_at?: string;
  phone_confirmed_at?: string;
  app_metadata?: { provider?: string; providers?: string[] };
  identities?: Array<{ provider?: string; identity_id?: string }>;
  amrMethods?: string[];
};

export interface AuthSessionContext {
  configured: boolean;
  ffadminUsername?: string | null;
  ffadminRole?: 'super_admin' | 'staff_admin' | null;
  staffId?: string | null;
  staffFixedEmail?: string | null;
  user: AuthSummaryUser | null;
  profile: Profile | null;
  roles: AdminRole[];
  unreadNotifications: number;
}

export const getAuthSessionContext = cache(async (): Promise<AuthSessionContext> => {
  const { configured } = getSupabasePublicConfig();
  const [cookieStore, ffSession] = await Promise.all([
    cookies(),
    getFfadminSessionFromCookies(),
  ]);

  const ffRoles: AdminRole[] = ffSession.valid
    ? ffSession.role === 'staff_admin'
      ? ['staff_admin']
      : ['super_admin', 'tournament_manager', 'moderator']
    : [];
  const ffadminRole = ffSession.valid ? (ffSession.role ?? 'super_admin') : null;
  const staffId = ffSession.valid ? (ffSession.staffId ?? null) : null;
  const staffFixedEmail = ffSession.valid ? (ffSession.fixedEmail ?? null) : null;

  if (!configured) {
    return {
      configured: false,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      ffadminRole,
      staffId,
      staffFixedEmail,
      user: null,
      profile: null,
      roles: ffRoles,
      unreadNotifications: 0,
    };
  }

  const hasAuthCookie = cookieStore.getAll().some((c) => c.name.startsWith('sb-'));
  if (!hasAuthCookie) {
    return {
      configured: true,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      ffadminRole,
      staffId,
      staffFixedEmail,
      user: null,
      profile: null,
      roles: ffRoles,
      unreadNotifications: 0,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      ffadminRole,
      staffId,
      staffFixedEmail,
      user: null,
      profile: null,
      roles: ffRoles,
      unreadNotifications: 0,
    };
  }

  let authUser: AuthSummaryUser | null = null;

  try {
    const { data: claimsData } = await supabase.auth.getClaims();
    const claims = claimsData?.claims as Record<string, unknown> | undefined;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      claims &&
      typeof claims.sub === 'string' &&
      typeof claims.exp === 'number' &&
      claims.exp - nowSec > 60
    ) {
      const amrMethods = Array.isArray(claims.amr)
        ? (claims.amr as Array<{ method?: unknown }>)
            .map((entry) => (typeof entry?.method === 'string' ? entry.method : ''))
            .filter(Boolean)
        : undefined;
      authUser = {
        id: claims.sub,
        email: typeof claims.email === 'string' ? claims.email : undefined,
        phone: typeof claims.phone === 'string' ? claims.phone : undefined,
        aal: claims.aal === 'aal2' ? 'aal2' : claims.aal === 'aal1' ? 'aal1' : null,
        app_metadata:
          claims.app_metadata && typeof claims.app_metadata === 'object'
            ? (claims.app_metadata as { provider?: string; providers?: string[] })
            : undefined,
        amrMethods,
      };
    }
  } catch {
    // Fallback cleanly to getUser() below
  }

  if (!authUser) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      authUser = {
        id: user.id,
        email: user.email,
        phone: user.phone,
        email_confirmed_at: user.email_confirmed_at,
        phone_confirmed_at: user.phone_confirmed_at,
        app_metadata: user.app_metadata as { provider?: string; providers?: string[] } | undefined,
        identities: user.identities?.map((i) => ({ provider: i.provider, identity_id: i.identity_id })),
      };
    }
  }

  if (!authUser) {
    return {
      configured: true,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      ffadminRole,
      staffId,
      staffFixedEmail,
      user: null,
      profile: null,
      roles: ffRoles,
      unreadNotifications: 0,
    };
  }

  const identityBundle = await getCachedUserIdentityBundle(authUser.id, supabase);

  const combinedRoles = Array.from(
    new Set([...identityBundle.roles, ...ffRoles])
  );

  return {
    configured: true,
    ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
    ffadminRole,
    staffId,
    staffFixedEmail,
    user: authUser,
    profile: identityBundle.profile,
    roles: combinedRoles,
    unreadNotifications: identityBundle.unreadNotifications,
  };
});
