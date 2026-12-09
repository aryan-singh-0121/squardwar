import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function getGlobalLeaderboards() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { players: [], teams: [], tournaments: [] };
  }

  const [{ data: players }, { data: teams }, { data: tournaments }] = await Promise.all([
    supabase
      .from('leaderboard_player_view')
      .select('*')
      .order('total_points', { ascending: false })
      .order('wins', { ascending: false })
      .limit(50),
    supabase
      .from('leaderboard_tournament_view')
      .select('*, tournaments(title_en, title_hi, slug)')
      .order('total_points', { ascending: false })
      .order('total_kills', { ascending: false })
      .limit(50),
    supabase
      .from('tournaments')
      .select('id, slug, title_en, title_hi, status')
      .neq('status', 'draft')
      .order('start_at', { ascending: false })
      .limit(20),
  ]);

  return {
    players: players ?? [],
    teams: teams ?? [],
    tournaments: tournaments ?? [],
  };
}
