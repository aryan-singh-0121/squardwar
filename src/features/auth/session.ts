import { cache } from 'react';
import { cookies } from 'next/headers';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import type { AdminRole, Profile } from '@/types/database';

export interface AuthSessionContext {
  configured: boolean;
  ffadminUsername?: string | null;
  user: {
    id: string;
    email?: string;
    phone?: string;
    email_confirmed_at?: string;
    phone_confirmed_at?: string;
    identities?: Array<{ provider?: string; identity_id?: string }>;
  } | null;
  profile: Profile | null;
  roles: AdminRole[];
}

export const getAuthSessionContext = cache(async (): Promise<AuthSessionContext> => {
  const { configured } = getSupabasePublicConfig();
  const [cookieStore, ffSession] = await Promise.all([
    cookies(),
    getFfadminSessionFromCookies(),
  ]);

  const ffRoles: AdminRole[] = ffSession.valid
    ? ['super_admin', 'tournament_manager', 'moderator']
    : [];

  if (!configured) {
    return {
      configured: false,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      user: null,
      profile: null,
      roles: ffRoles,
    };
  }

  const hasAuthCookie = cookieStore.getAll().some((c) => c.name.startsWith('sb-'));
  if (!hasAuthCookie) {
    return {
      configured: true,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      user: null,
      profile: null,
      roles: ffRoles,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      user: null,
      profile: null,
      roles: ffRoles,
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      configured: true,
      ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
      user: null,
      profile: null,
      roles: ffRoles,
    };
  }

  const [{ data: profile }, { data: roleRows }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('user_roles').select('role').eq('user_id', user.id),
  ]);

  const combinedRoles = Array.from(
    new Set([...(roleRows ?? []).map((r) => r.role as AdminRole), ...ffRoles])
  );

  return {
    configured: true,
    ffadminUsername: ffSession.valid ? ffSession.username ?? 'Admin' : null,
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      email_confirmed_at: user.email_confirmed_at,
      phone_confirmed_at: user.phone_confirmed_at,
      identities: user.identities?.map((i) => ({ provider: i.provider, identity_id: i.identity_id })),
    },
    profile: (profile as Profile | null) ?? null,
    roles: combinedRoles,
  };
});
