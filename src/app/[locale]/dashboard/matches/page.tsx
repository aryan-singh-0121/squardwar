/**
 * File: src/app/[locale]/dashboard/matches/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/matches.
 * Controls Features: Encrypted Custom Room ID & Password reveal.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardMatchesPage.
 * Tables: team_members, match_teams.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { MatchRoomRevealList } from '@/components/dashboard/match-room-reveal';

export const dynamic = 'force-dynamic';

export default async function DashboardMatchesPage() {
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', session.user.id);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);

  const { data: matchTeams } =
    teamIds.length > 0
      ? await supabase
          .from('match_teams')
          .select(
            'match_id, team_id, teams(team_name, registrations(status)), matches(id, match_number, map, scheduled_at, room_release_at, status, tournaments(title_en, title_hi))'
          )
          .in('team_id', teamIds)
      : { data: [] };

  const items = (matchTeams ?? [])
    .map((mt) => {
      const m = Array.isArray(mt.matches) ? mt.matches[0] : mt.matches;
      const tm = Array.isArray(mt.teams) ? mt.teams[0] : mt.teams;
      const tr = Array.isArray(m?.tournaments) ? m?.tournaments[0] : m?.tournaments;
      const reg = Array.isArray(tm?.registrations) ? tm?.registrations[0] : tm?.registrations;
      if (!m || m.status === 'completed' || m.status === 'cancelled') return null;
      return {
        matchId: m.id,
        matchNumber: m.match_number,
        map: m.map,
        scheduledAt: m.scheduled_at,
        roomReleaseAt: m.room_release_at,
        status: m.status,
        tournamentTitleEn: tr?.title_en ?? 'Tournament',
        tournamentTitleHi: tr?.title_hi ?? 'टूर्नामेंट',
        teamName: tm?.team_name ?? 'Team',
        registrationStatus: reg?.status ?? 'pending',
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return <MatchRoomRevealList matches={items} />;
}
