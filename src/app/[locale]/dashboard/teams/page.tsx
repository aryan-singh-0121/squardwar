/**
 * File: src/app/[locale]/dashboard/teams/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/dashboard/teams.
 * Exports: dynamic, DashboardTeamsPage.
 * DB tables: tournaments, team_members, teams.
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
