/**
 * File: src/app/[locale]/admin/notifications/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/notifications.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminNotificationsPage.
 * Tables: tournaments, profiles.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
