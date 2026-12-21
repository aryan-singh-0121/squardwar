/**
 * File: src/app/[locale]/admin/announcements/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/admin/announcements.
 * Exports: dynamic, AdminAnnouncementsPage.
 * DB tables: announcements, tournaments, teams.
 * Security: getAuthorizedAdminContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminAnnouncementsManager } from '@/components/admin/announcements-manager';
import type { Announcement } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminAnnouncementsPage({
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
  const [{ data: announcements }, { data: tournaments }, { data: teams }] = supabase
    ? await Promise.all([
        supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(30),
        supabase.from('tournaments').select('id, title_en').order('created_at', { ascending: false }).limit(30),
        supabase.from('teams').select('id, team_name').order('team_name').limit(80),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  return (
    <AdminAnnouncementsManager
      announcements={(announcements ?? []) as Announcement[]}
      tournaments={tournaments ?? []}
      teams={teams ?? []}
    />
  );
}
