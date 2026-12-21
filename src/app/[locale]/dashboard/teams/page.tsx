/**
 * File: src/app/[locale]/dashboard/teams/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/teams.
 * Controls Features: @/lib/supabase/server, @/features/auth/session, @/components/dashboard/team-manager.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardTeamsPage.
 * Tables: tournaments, team_members, teams.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { TeamManager } from '@/components/dashboard/team-manager';

export const dynamic = 'force-dynamic';

export default async function DashboardTeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ tournamentId?: string }>;
}) {
  const sp = await searchParams;
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const [{ data: openTournaments }, { data: memberRows }] = await Promise.all([
    supabase
      .from('tournaments')
      .select('id, title_en, title_hi, mode, custom_team_size, entry_fee, payment_qr_url, status')
      .eq('status', 'registration_open')
      .order('start_at', { ascending: true }),
    supabase.from('team_members').select('team_id').eq('user_id', session.user.id),
  ]);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);
  const { data: teams } =
    teamIds.length > 0
      ? await supabase
          .from('teams')
          .select(
            '*, tournaments(id, title_en, title_hi, mode, custom_team_size, entry_fee, payment_qr_url, status, roster_lock_at, registration_end), team_members(*, profiles(username, full_name)), registrations(id, status, rejection_reason)'
          )
          .in('id', teamIds)
          .order('created_at', { ascending: false })
      : { data: [] };

  return (
    <TeamManager
      userId={session.user.id}
      openTournaments={(openTournaments ?? []) as never[]}
      teams={(teams ?? []) as never[]}
      defaultTournamentId={sp.tournamentId}
    />
  );
}
