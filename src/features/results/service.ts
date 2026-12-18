import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { readCloudflareEdgeCache, writeCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';
import { getIstTodayUtcRange, resolveTopWinnerTxScope } from '@/features/tournaments/service';

export interface DailyLeaderboardPlayerRow {
  player_id: string;
  username: string;
  game_nickname: string | null;
  avatar_url: string | null;
  tournaments_joined: number;
  matches_played: number;
  wins: number;
  team_kills: number;
  total_points: number;
}

async function fetchDailyAllPlayersLeaderboardRaw(
  limit = 200
): Promise<{ players: DailyLeaderboardPlayerRow[]; dateLabelIst: string }> {
  const { startIso, endIso } = getIstTodayUtcRange();
  const istDateLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  if (!process.env.VITEST && limit === 200) {
    const edgeCached = await readCloudflareEdgeCache<{
      players: DailyLeaderboardPlayerRow[];
      dateLabelIst: string;
    }>('daily_leaderboard_v1', 'leaderboard');
    if (edgeCached) return edgeCached;
  }

  const serviceDb = createServiceRoleSupabaseClient();
  const pubDb = createPublicSupabaseClient();
  const readDb = serviceDb ?? pubDb;
  if (!readDb) {
    return { players: [], dateLabelIst: istDateLabel };
  }

  const [{ data: profiles }, { data: todayResults }, { data: todayWinTxs }] = await Promise.all([
    readDb
      .from('profiles')
      .select('id, username, game_nickname, avatar_url')
      .eq('account_status', 'active')
      .order('created_at', { ascending: false })
      .limit(limit),
    readDb
      .from('match_results')
      .select('match_id, team_id, placement, kills, total_points, verification_status, verified_at, created_at')
      .in('verification_status', ['verified', 'corrected'])
      .gte('created_at', new Date(Date.parse(startIso) - 48 * 3_600_000).toISOString())
      .limit(500),
    readDb
      .from('token_transactions')
      .select('user_id, tournament_id, match_id, amount, note, created_at')
      .eq('tx_type', 'win_reward_credited')
      .gte('created_at', startIso)
      .lt('created_at', endIso)
      .limit(200),
  ]);

  const statsMap = new Map<
    string,
    {
      matchScopes: Set<string>;
      winScopes: Set<string>;
      tournamentScopes: Set<string>;
      wins: number;
      matches: number;
      kills: number;
      points: number;
    }
  >();

  const ensureStat = (uid: string) => {
    let row = statsMap.get(uid);
    if (!row) {
      row = {
        matchScopes: new Set(),
        winScopes: new Set(),
        tournamentScopes: new Set(),
        wins: 0,
        matches: 0,
        kills: 0,
        points: 0,
      };
      statsMap.set(uid, row);
    }
    return row;
  };

  const validResults = (todayResults ?? []).filter((r) => {
    const stamp = r.verified_at ?? r.created_at;
    return typeof stamp === 'string' && stamp >= startIso && stamp < endIso;
  });

  const teamIds = Array.from(new Set(validResults.map((r) => String(r.team_id))));
  const teamMembersByTeam = new Map<string, Array<{ userId: string; tournamentId: string }>>();
  if (teamIds.length > 0) {
    const { data: members } = await readDb
      .from('team_members')
      .select('team_id, user_id, tournament_id')
      .in('team_id', teamIds);
    for (const m of members ?? []) {
      const tid = String(m.team_id);
      const list = teamMembersByTeam.get(tid) ?? [];
      list.push({ userId: String(m.user_id), tournamentId: String(m.tournament_id) });
      teamMembersByTeam.set(tid, list);
    }
  }

  for (const res of validResults) {
    const members = teamMembersByTeam.get(String(res.team_id)) ?? [];
    for (const m of members) {
      const st = ensureStat(m.userId);
      const matchScope = `match_${res.match_id}`;
      if (!st.matchScopes.has(matchScope)) {
        st.matchScopes.add(matchScope);
        st.matches += 1;
        st.kills += Number(res.kills) || 0;
        st.points += Number(res.total_points) || 0;
      }
      if (res.placement === 1 && !st.winScopes.has(matchScope)) {
        st.winScopes.add(matchScope);
        st.wins += 1;
      }
      if (m.tournamentId) {
        st.tournamentScopes.add(m.tournamentId);
      }
    }
  }

  for (const tx of todayWinTxs ?? []) {
    const scope = resolveTopWinnerTxScope(tx);
    if (!scope) continue;
    const st = ensureStat(String(tx.user_id));
    if (!st.winScopes.has(scope)) {
      st.winScopes.add(scope);
      st.wins += 1;
      st.matches = Math.max(st.matches, st.winScopes.size);
      st.points += Number(tx.amount) || 0;
    }
    if (tx.tournament_id) {
      st.tournamentScopes.add(String(tx.tournament_id));
    }
  }

  const players: DailyLeaderboardPlayerRow[] = (profiles ?? []).map((p) => {
    const st = statsMap.get(String(p.id));
    return {
      player_id: String(p.id),
      username: String(p.username),
      game_nickname: p.game_nickname ? String(p.game_nickname) : null,
      avatar_url: p.avatar_url ? String(p.avatar_url) : null,
      tournaments_joined: st ? st.tournamentScopes.size : 0,
      matches_played: st ? st.matches : 0,
      wins: st ? st.wins : 0,
      team_kills: st ? st.kills : 0,
      total_points: st ? Math.round(st.points * 100) / 100 : 0,
    };
  });

  players.sort(
    (a, b) =>
      b.wins - a.wins ||
      b.total_points - a.total_points ||
      b.team_kills - a.team_kills ||
      a.username.localeCompare(b.username)
  );

  const result = { players, dateLabelIst: istDateLabel };
  if (!process.env.VITEST && limit === 200) {
    void writeCloudflareEdgeCache('daily_leaderboard_v1', result, 300, 'leaderboard');
  }
  return result;
}

const getCachedDailyPlayersLeaderboard = unstable_cache(
  async (limit: number) => fetchDailyAllPlayersLeaderboardRaw(limit),
  ['arenax-daily-players-leaderboard-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments, CACHE_TAGS.leaderboards] }
);

export const getDailyAllPlayersLeaderboard = cache(async (limit = 200) => {
  return process.env.VITEST
    ? fetchDailyAllPlayersLeaderboardRaw(limit)
    : getCachedDailyPlayersLeaderboard(limit);
});

async function fetchGlobalLeaderboardsRaw() {
  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<{
      players: unknown[];
      teams: unknown[];
      tournaments: unknown[];
    }>('global_leaderboards_v1', 'leaderboard');
    if (edgeCached) return edgeCached;
  }

  const supabase = createPublicSupabaseClient() ?? createServiceRoleSupabaseClient();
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

  const payload = {
    players: players ?? [],
    teams: teams ?? [],
    tournaments: tournaments ?? [],
  };
  if (!process.env.VITEST) {
    void writeCloudflareEdgeCache('global_leaderboards_v1', payload, 360, 'leaderboard');
  }
  return payload;
}

const getCachedGlobalLeaderboards = unstable_cache(
  fetchGlobalLeaderboardsRaw,
  ['arenax-global-leaderboards-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments, CACHE_TAGS.leaderboards] }
);

export const getGlobalLeaderboards = cache(async () => {
  return process.env.VITEST ? fetchGlobalLeaderboardsRaw() : getCachedGlobalLeaderboards();
});
