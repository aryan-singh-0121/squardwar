/**
 * File: src/app/[locale]/admin/notifications/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/admin/notifications.
 * Exports: dynamic, AdminNotificationsPage.
 * DB tables: tournaments, profiles.
 * Security: getAuthorizedAdminContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PushNotificationsManager } from '@/components/admin/push-notifications-manager';

export const dynamic = 'force-dynamic';

export default async function AdminNotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_announcements'),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin?restricted=staff`);
  const supabase = ctx.client ?? (await createServerSupabaseClient());
  const [{ data: tournaments }, { data: players }] = supabase
    ? await Promise.all([
        supabase.from('tournaments').select('id, title_en').order('created_at', { ascending: false }).limit(30),
        supabase.from('profiles').select('id, username, game_nickname').eq('account_status', 'active').limit(80),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <PushNotificationsManager
      tournaments={tournaments ?? []}
      players={players ?? []}
    />
  );
}
