import { cache } from 'react';
import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import type { AdminRole, Profile } from '@/types/database';

export interface AuthSessionContext {
  configured: boolean;
  ffadminUsername?: string | null;
  ffadminRole?: 'super_admin' | 'staff_admin' | null;
  staffId?: string | null;
  staffFixedEmail?: string | null;
  user: {
    id: string;
    email?: string;
    phone?: string;
    email_confirmed_at?: string;
    phone_confirmed_at?: string;
    app_metadata?: { provider?: string; providers?: string[] };
    identities?: Array<{ provider?: string; identity_id?: string }>;
  } | null;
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

  let authUser: {
    id: string;
    email?: string;
    phone?: string;
    email_confirmed_at?: string;
    phone_confirmed_at?: string;
    app_metadata?: { provider?: string; providers?: string[] };
    identities?: Array<{ provider?: string; identity_id?: string }>;
  } | null = null;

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
      authUser = {
        id: claims.sub,
        email: typeof claims.email === 'string' ? claims.email : undefined,
        phone: typeof claims.phone === 'string' ? claims.phone : undefined,
        app_metadata:
          claims.app_metadata && typeof claims.app_metadata === 'object'
            ? (claims.app_metadata as { provider?: string; providers?: string[] })
            : undefined,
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

  const [{ data: profile }, { data: roleRows }, { count: unreadCount }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', authUser.id),
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', authUser.id)
      .is('read_at', null),
  ]);

  const combinedRoles = Array.from(
    new Set([...(roleRows ?? []).map((r) => r.role as AdminRole), ...ffRoles])
  );

  return {
    configured: true,
    ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
    ffadminRole,
    staffId,
    staffFixedEmail,
    user: authUser,
    profile: (profile as Profile | null) ?? null,
    roles: combinedRoles,
    unreadNotifications: unreadCount ?? 0,
  };
});
