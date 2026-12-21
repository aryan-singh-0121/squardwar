/**
 * File: src/features/results/service.ts
 * Kya Kam Hai (Job): Domain service (results/service) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: L1 + Cloudflare D1 + Next.js ISR caching, Rolling 7-day winners & daily IST leaderboard standings.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: DailyLeaderboardPlayerRow, GlobalLeaderboardTeamRow, filterWeeklyWinnersPlayers, getDailyAllPlayersLeaderboard, getGlobalLeaderboards, getWeeklyWinnersLeaderboard.
 * Tables: profiles, match_results, token_transactions, team_members, leaderboard_player_view (+3 more) | RPCs: get_daily_players_leaderboard.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { readCloudflareEdgeCache, writeCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';
import { scheduleBackgroundTask } from '@/lib/utilities/after-task';
import {
  getIstTodayUtcRange,
  getIstWeeklyUtcRange,
  resolveTopWinnerTxScope,
} from '@/features/tournaments/service';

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

type GlobalLeaderboardPlayerRow = DailyLeaderboardPlayerRow;

export interface GlobalLeaderboardTeamRow {
  tournament_id: string;
  team_id: string;
  team_name: string;
  team_tag: string | null;
  booyahs: number;
  total_kills: number;
  total_points: number;
  tournaments:
    | { title_en: string; title_hi: string | null; slug: string }
    | Array<{ title_en: string; title_hi: string | null; slug: string }>
    | null;
}

interface GlobalLeaderboardTournamentRow {
  id: string;
  slug: string;
  title_en: string;
  title_hi: string | null;
  status: string;
}

interface GlobalLeaderboardsPayload {
  players: GlobalLeaderboardPlayerRow[];
  teams: GlobalLeaderboardTeamRow[];
  tournaments: GlobalLeaderboardTournamentRow[];
}

interface WeeklyWinnerChampionRow {
  tournament_id: string;
  team_id: string;
  team_name: string;
  team_tag: string | null;
  total_points: number;
  booyahs: number;
}

interface WeeklyWinnersBundle {
  players: DailyLeaderboardPlayerRow[];
  champions: WeeklyWinnerChampionRow[];
  teams: GlobalLeaderboardTeamRow[];
  rangeLabelIst: string;
  istDateKey: string;
}

export function filterWeeklyWinnersPlayers(
  players: DailyLeaderboardPlayerRow[],
  limit = 50
): DailyLeaderboardPlayerRow[] {
  return [...players]
    .filter((p) => p.wins > 0)
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.total_points - a.total_points ||
        b.team_kills - a.team_kills ||
        a.username.localeCompare(b.username)
    )
    .slice(0, limit);
}

async function fetchWindowedPlayersLeaderboard(params: {
  startIso: string;
  endIso: string;
  limit: number;
  onlyWinners?: boolean;
}): Promise<DailyLeaderboardPlayerRow[]> {
  const { startIso, endIso, limit, onlyWinners = false } = params;
  const serviceDb = createServiceRoleSupabaseClient();
  const pubDb = createPublicSupabaseClient();
  const readDb = serviceDb ?? pubDb;
  if (!readDb) return [];

  try {
    const rpcLimit = onlyWinners ? Math.max(150, limit) : limit;
    const { data: rpcRows, error: rpcErr } = await readDb.rpc('get_daily_players_leaderboard', {
      p_start_iso: startIso,
      p_end_iso: endIso,
      p_limit: rpcLimit,
    });
    if (!rpcErr && Array.isArray(rpcRows)) {
      const mapped: DailyLeaderboardPlayerRow[] = rpcRows.map((row) => {
        const r = row as Record<string, unknown>;
        return {
          player_id: String(r.player_id ?? ''),
          username: String(r.username ?? ''),
          game_nickname: r.game_nickname ? String(r.game_nickname) : null,
          avatar_url: r.avatar_url ? String(r.avatar_url) : null,
          tournaments_joined: Number(r.tournaments_joined ?? 0),
          matches_played: Number(r.matches_played ?? 0),
          wins: Number(r.wins ?? 0),
          team_kills: Number(r.team_kills ?? 0),
          total_points: Math.round(Number(r.total_points ?? 0) * 100) / 100,
        };
      });
      return onlyWinners ? filterWeeklyWinnersPlayers(mapped, limit) : mapped;
    }
  } catch {
    // Fall back to direct JS aggregation if RPC is unavailable
  }

  const [{ data: profiles }, { data: todayResults }, { data: todayWinTxs }] = await Promise.all([
    readDb
      .from('profiles')
      .select('id, username, game_nickname, avatar_url')
      .eq('account_status', 'active')
      .order('created_at', { ascending: false })
      .limit(onlyWinners ? 250 : limit),
    readDb
      .from('match_results')
      .select('match_id, team_id, placement, kills, total_points, verification_status, verified_at, created_at')
      .in('verification_status', ['verified', 'corrected'])
      .gte('created_at', new Date(Date.parse(startIso) - 48 * 3_600_000).toISOString())
      .limit(800),
    readDb
      .from('token_transactions')
      .select('user_id, tournament_id, match_id, amount, note, created_at')
      .eq('tx_type', 'win_reward_credited')
      .gte('created_at', startIso)
      .lt('created_at', endIso)
      .limit(400),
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

  return onlyWinners ? filterWeeklyWinnersPlayers(players, limit) : players.slice(0, limit);
}

async function fetchDailyAllPlayersLeaderboardRaw(
  limit = 50
): Promise<{ players: DailyLeaderboardPlayerRow[]; dateLabelIst: string }> {
  const { startIso, endIso } = getIstTodayUtcRange();
  const istDateLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const cacheKey = limit === 50 ? 'daily_leaderboard_v1' : `daily_leaderboard_v1_${limit}`;
  if (!process.env.VITEST && (limit === 50 || limit === 200)) {
    const edgeCached = await readCloudflareEdgeCache<{
      players: DailyLeaderboardPlayerRow[];
      dateLabelIst: string;
    }>(cacheKey, 'leaderboard');
    if (edgeCached) return edgeCached;
  }

  const players = await fetchWindowedPlayersLeaderboard({
    startIso,
    endIso,
    limit,
    onlyWinners: false,
  });

  const result = { players, dateLabelIst: istDateLabel };
  if (!process.env.VITEST && (limit === 50 || limit === 200)) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache(cacheKey, result, 300, 'leaderboard')
    );
  }
  return result;
}

const getCachedDailyPlayersLeaderboard = unstable_cache(
  async (limit: number) => fetchDailyAllPlayersLeaderboardRaw(limit),
  ['arenax-daily-players-leaderboard-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments, CACHE_TAGS.leaderboards] }
);

export const getDailyAllPlayersLeaderboard = cache(async (limit = 50) => {
  return process.env.VITEST
    ? fetchDailyAllPlayersLeaderboardRaw(limit)
    : getCachedDailyPlayersLeaderboard(limit);
});

async function fetchGlobalLeaderboardsRaw(): Promise<GlobalLeaderboardsPayload> {
  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<GlobalLeaderboardsPayload>(
      'global_leaderboards_v1',
      'leaderboard'
    );
    if (edgeCached) return edgeCached;
  }

  const supabase = createPublicSupabaseClient() ?? createServiceRoleSupabaseClient();
  if (!supabase) {
    return { players: [], teams: [], tournaments: [] };
  }

  const [{ data: players }, { data: teams }, { data: tournaments }] = await Promise.all([
    supabase
      .from('leaderboard_player_view')
      .select('player_id, username, avatar_url, game_nickname, tournaments_joined, matches_played, wins, team_kills, total_points')
      .order('total_points', { ascending: false })
      .order('wins', { ascending: false })
      .limit(50),
    supabase
      .from('leaderboard_tournament_view')
      .select('tournament_id, team_id, team_name, team_tag, booyahs, total_kills, total_points, tournaments(title_en, title_hi, slug)')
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

  const payload: GlobalLeaderboardsPayload = {
    players: (players ?? []) as GlobalLeaderboardPlayerRow[],
    teams: (teams ?? []) as GlobalLeaderboardTeamRow[],
    tournaments: (tournaments ?? []) as GlobalLeaderboardTournamentRow[],
  };
  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache('global_leaderboards_v1', payload, 360, 'leaderboard')
    );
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

async function fetchWeeklyTeamStandings(params: {
  startIso: string;
  endIso: string;
}): Promise<{ champions: WeeklyWinnerChampionRow[]; teams: GlobalLeaderboardTeamRow[] }> {
  const { startIso, endIso } = params;
  const db = createServiceRoleSupabaseClient() ?? createPublicSupabaseClient();
  if (!db) return { champions: [], teams: [] };

  const lookbackIso = new Date(Date.parse(startIso) - 48 * 3_600_000).toISOString();
  const { data: resultRows } = await db
    .from('match_results')
    .select(
      'team_id, placement, kills, total_points, verification_status, verified_at, created_at, teams(id, tournament_id, team_name, team_tag, tournaments(title_en, title_hi, slug))'
    )
    .in('verification_status', ['verified', 'corrected'])
    .gte('created_at', lookbackIso)
    .lt('created_at', endIso)
    .limit(800);

  const validRows = (resultRows ?? []).filter((r) => {
    const stamp = r.verified_at ?? r.created_at;
    return typeof stamp === 'string' && stamp >= startIso && stamp < endIso;
  });

  if (validRows.length === 0) return { champions: [], teams: [] };

  const teamById = new Map<
    string,
    {
      tournament_id: string;
      team_name: string;
      team_tag: string | null;
      tournaments: GlobalLeaderboardTeamRow['tournaments'];
    }
  >();
  const missingTeamIds: string[] = [];

  for (const r of validRows) {
    const tid = String(r.team_id);
    if (teamById.has(tid)) continue;
    const rawTeam = Array.isArray((r as Record<string, unknown>).teams)
      ? ((r as Record<string, unknown>).teams as unknown[])[0]
      : (r as Record<string, unknown>).teams;
    const tm = rawTeam as
      | {
          id?: string;
          tournament_id?: string;
          team_name?: string;
          team_tag?: string | null;
          tournaments?: GlobalLeaderboardTeamRow['tournaments'];
        }
      | null
      | undefined;
    if (tm?.tournament_id) {
      teamById.set(tid, {
        tournament_id: String(tm.tournament_id),
        team_name: String(tm.team_name ?? 'Squad'),
        team_tag: tm.team_tag ? String(tm.team_tag) : null,
        tournaments: (tm.tournaments ?? null) as GlobalLeaderboardTeamRow['tournaments'],
      });
    } else if (!missingTeamIds.includes(tid)) {
      missingTeamIds.push(tid);
    }
  }

  if (missingTeamIds.length > 0 && teamById.size === 0) {
    const { data: teamMeta } = await db
      .from('teams')
      .select('id, tournament_id, team_name, team_tag, tournaments(title_en, title_hi, slug)')
      .in('id', missingTeamIds);
    for (const tm of teamMeta ?? []) {
      teamById.set(String(tm.id), {
        tournament_id: String(tm.tournament_id),
        team_name: String(tm.team_name ?? 'Squad'),
        team_tag: tm.team_tag ? String(tm.team_tag) : null,
        tournaments: (tm.tournaments ?? null) as GlobalLeaderboardTeamRow['tournaments'],
      });
    }
  }

  const aggMap = new Map<string, GlobalLeaderboardTeamRow>();
  for (const r of validRows) {
    const tid = String(r.team_id);
    const meta = teamById.get(tid);
    if (!meta) continue;
    const key = `${meta.tournament_id}:${tid}`;
    let cur = aggMap.get(key);
    if (!cur) {
      cur = {
        tournament_id: meta.tournament_id,
        team_id: tid,
        team_name: meta.team_name,
        team_tag: meta.team_tag,
        booyahs: 0,
        total_kills: 0,
        total_points: 0,
        tournaments: meta.tournaments,
      };
      aggMap.set(key, cur);
    }
    if (r.placement === 1) cur.booyahs += 1;
    cur.total_kills += Number(r.kills) || 0;
    cur.total_points = Math.round((cur.total_points + (Number(r.total_points) || 0)) * 100) / 100;
  }

  const teams = Array.from(aggMap.values())
    .sort(
      (a, b) =>
        b.booyahs - a.booyahs || b.total_points - a.total_points || b.total_kills - a.total_kills
    )
    .slice(0, 50);

  const champions: WeeklyWinnerChampionRow[] = teams
    .filter((t) => t.booyahs > 0)
    .map((t) => ({
      tournament_id: t.tournament_id,
      team_id: t.team_id,
      team_name: t.team_name,
      team_tag: t.team_tag,
      total_points: t.total_points,
      booyahs: t.booyahs,
    }));

  return { champions, teams };
}

async function fetchWeeklyWinnersBundleRaw(limit = 50): Promise<WeeklyWinnersBundle> {
  const { startIso, endIso, rangeLabelIst, istDateKey } = getIstWeeklyUtcRange();
  const cacheKey = `weekly_winners_v1_${istDateKey}_${limit}`;

  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<WeeklyWinnersBundle>(cacheKey, 'leaderboard');
    if (edgeCached) return edgeCached;
  }

  const [players, { champions, teams }] = await Promise.all([
    fetchWindowedPlayersLeaderboard({ startIso, endIso, limit, onlyWinners: true }),
    fetchWeeklyTeamStandings({ startIso, endIso }),
  ]);

  const bundle: WeeklyWinnersBundle = {
    players,
    champions,
    teams,
    rangeLabelIst,
    istDateKey,
  };

  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache(cacheKey, bundle, 180, 'leaderboard')
    );
  }
  return bundle;
}

const getCachedWeeklyWinnersLeaderboard = unstable_cache(
  async (limit: number, istDateKey: string) => {
    void istDateKey;
    return fetchWeeklyWinnersBundleRaw(limit);
  },
  ['arenax-weekly-winners-v1'],
  { revalidate: 120, tags: [CACHE_TAGS.tournaments, CACHE_TAGS.leaderboards] }
);

export const getWeeklyWinnersLeaderboard = cache(async (limit = 50) => {
  const { istDateKey } = getIstWeeklyUtcRange();
  return process.env.VITEST
    ? fetchWeeklyWinnersBundleRaw(limit)
    : getCachedWeeklyWinnersLeaderboard(limit, istDateKey);
});
