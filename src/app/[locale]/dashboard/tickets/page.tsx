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
      'id, ticket_code, status, issued_at, match_id, teams(team_name), tournaments(title_en, title_hi, map, game_mode, banner_url, icon_url, winning_prize_tokens, highlights_en), matches(id, match_number, map, game_mode, poster_url, icon_url, scheduled_at, room_release_at, winning_prize_tokens, highlights_en)'
    )
    .eq('user_id', session.user.id)
    .order('issued_at', { ascending: false });

  const tickets: TicketViewItem[] = (rows ?? []).map((r) => {
    const tr = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
    const m = Array.isArray(r.matches) ? r.matches[0] : r.matches;
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    return {
      id: r.id,
      ticketCode: r.ticket_code,
      status: r.status,
      issuedAt: r.issued_at,
      tournamentTitleEn: tr?.title_en ?? 'ArenaX Tournament',
      tournamentTitleHi: tr?.title_hi ?? 'ArenaX टूर्नामेंट',
      teamName: tm?.team_name ?? 'Team',
      matchId: r.match_id,
      matchNumber: m?.match_number ?? null,
      map: m?.map || tr?.map || 'Bermuda',
      gameMode: m?.game_mode || tr?.game_mode || 'battle_royale',
      posterUrl: m?.poster_url || tr?.banner_url || null,
      iconUrl: m?.icon_url || tr?.icon_url || null,
      scheduledAt: m?.scheduled_at ?? null,
      roomReleaseAt: m?.room_release_at ?? null,
      winningPrizeTokens: m?.winning_prize_tokens || tr?.winning_prize_tokens || 0,
      highlightsEn: m?.highlights_en || tr?.highlights_en || '',
    };
  });

  return <MatchTicketsClient tickets={tickets} />;
}
