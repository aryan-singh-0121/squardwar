/**
 * File: src/app/[locale]/admin/announcements/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/announcements.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminAnnouncementsPage.
 * Tables: announcements, tournaments, teams.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
