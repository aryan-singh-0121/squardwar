import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { MatchTicketsClient, type TicketViewItem } from '@/components/dashboard/match-tickets-client';

export const dynamic = 'force-dynamic';

export default async function DashboardTicketsPage() {
  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const { data: rows } = await supabase
    .from('match_tickets')
    .select(
      'id, status, match_id, tournaments(title_en, title_hi, map, game_mode, status), matches(id, match_number, map, game_mode, scheduled_at, room_release_at, status)'
    )
    .eq('user_id', session.user.id)
    .neq('status', 'cancelled')
    .order('issued_at', { ascending: false });

  const tickets: TicketViewItem[] = (rows ?? [])
    .map((r) => {
      const tr = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
      const m = Array.isArray(r.matches) ? r.matches[0] : r.matches;
      return {
        id: r.id,
        matchId: r.match_id,
        matchNumber: m?.match_number ?? null,
        tournamentTitleEn: tr?.title_en ?? 'Joined Match',
        tournamentTitleHi: tr?.title_hi ?? 'Joined Match',
        map: m?.map || tr?.map || 'Bermuda',
        gameMode: m?.game_mode || tr?.game_mode || 'battle_royale',
        scheduledAt: m?.scheduled_at ?? null,
        roomReleaseAt: m?.room_release_at ?? null,
        tournamentStatus: tr?.status ?? null,
        matchStatus: m?.status ?? null,
      };
    })
    .filter(
      (item) =>
        item.tournamentStatus !== 'completed' &&
        item.tournamentStatus !== 'cancelled' &&
        item.matchStatus !== 'completed' &&
        item.matchStatus !== 'cancelled'
    )
    .map(({ tournamentStatus: _ts, matchStatus: _ms, ...rest }) => rest);

  return <MatchTicketsClient tickets={tickets} />;
}
