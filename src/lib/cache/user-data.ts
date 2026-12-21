/**
 * File: src/lib/cache/user-data.ts
 * Purpose: Core library utility (cache) providing security, caching, external API, or validation primitives.
 * Exports: CachedUserIdentityBundle, getCachedUserIdentityBundle.
 * DB tables: profiles, user_roles, notifications.
 * Caching: unstable_cache.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { unstable_cache } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { userSessionTag } from '@/lib/cache/tags';
import type { AdminRole, Profile } from '@/types/database';

export interface CachedUserIdentityBundle {
  profile: Profile | null;
  roles: AdminRole[];
  unreadNotifications: number;
}

async function fetchUserIdentityFromDb(
  db: SupabaseClient,
  userId: string
): Promise<CachedUserIdentityBundle> {
  const [{ data: profile }, { data: roleRows }, { count: unreadCount }] = await Promise.all([
    db.from('profiles').select('*').eq('id', userId).maybeSingle(),
    db.from('user_roles').select('role').eq('user_id', userId),
    db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null),
  ]);

  return {
    profile: (profile as Profile | null) ?? null,
    roles: (roleRows ?? []).map((r) => r.role as AdminRole),
    unreadNotifications: unreadCount ?? 0,
  };
}

export async function getCachedUserIdentityBundle(
  userId: string,
  fallbackClient: SupabaseClient
): Promise<CachedUserIdentityBundle> {
  if (process.env.VITEST) {
    return fetchUserIdentityFromDb(fallbackClient, userId);
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return fetchUserIdentityFromDb(fallbackClient, userId);
  }

  return unstable_cache(
    async () => fetchUserIdentityFromDb(serviceDb, userId),
    ['arenax-user-identity-v1', userId],
    { revalidate: 45, tags: [userSessionTag(userId)] }
  )();
}
