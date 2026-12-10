import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PushNotificationsManager } from '@/components/admin/push-notifications-manager';
import type { Tournament } from '@/types/database';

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
        supabase.from('tournaments').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, username, game_nickname').eq('account_status', 'active').limit(300),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <PushNotificationsManager
      tournaments={(tournaments ?? []) as Tournament[]}
      players={players ?? []}
    />
  );
}
