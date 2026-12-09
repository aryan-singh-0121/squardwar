import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminAnnouncementsManager } from '@/components/admin/announcements-manager';
import type { Announcement, Tournament } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminAnnouncementsPage() {
  const supabase = await createServerSupabaseClient();
  const [{ data: announcements }, { data: tournaments }, { data: teams }] = supabase
    ? await Promise.all([
        supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(50),
        supabase.from('tournaments').select('*').order('created_at', { ascending: false }),
        supabase.from('teams').select('id, team_name').order('team_name'),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  return (
    <AdminAnnouncementsManager
      announcements={(announcements ?? []) as Announcement[]}
      tournaments={(tournaments ?? []) as Tournament[]}
      teams={teams ?? []}
    />
  );
}
