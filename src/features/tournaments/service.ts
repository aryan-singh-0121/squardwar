import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { getAdminAssignedRoomSeats, mergeRoomSeats } from '@/features/tournaments/room-seats';
import { getPauseState, type PauseStateEntry } from '@/features/tournaments/pause-state';
import { CURATED_ARENAX_TOURNAMENTS } from '@/features/tournaments/catalog';
import { sanitizePostgrestFilterTerm } from '@/lib/utilities/upload-security';
import {
  isActiveUserTournamentStatus,
  resolveEffectiveTournamentStatus,
  sortTournamentsBySoonest,
} from '@/lib/utilities/cn';
import type {
  Announcement,
  GameMode,
  Match,
  ScoringRules,
  TournamentMode,
  TournamentStatus,
  TournamentWithSlots,
} from '@/types/database';

function filterAndPaginateTournaments(
  source: TournamentWithSlots[],
  params: TournamentFilterParams = {}
): {
  items: TournamentWithSlots[];
  total: number;
} {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, params.pageSize ?? 9));
  let filtered = source.map((t) => ({
    ...t,
    status: resolveEffectiveTournamentStatus(t),
  }));

  if (params.activeOnly) {
    filtered = filtered.filter((t) => isActiveUserTournamentStatus(t.status));
  }

  if (params.mode && params.mode !== 'all') {
    filtered = filtered.filter((t) => t.mode === params.mode);
  }
  if (params.gameMode && params.gameMode !== 'all') {
    filtered = filtered.filter((t) => t.game_mode === params.gameMode);
  }
  if (params.status && params.status !== 'all') {
    filtered = filtered.filter((t) => t.status === params.status);
  }
  if (params.search && params.search.trim().length > 0) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (t) =>
        t.title_en.toLowerCase().includes(q) ||
        t.title_hi.toLowerCase().includes(q) ||
        t.map.toLowerCase().includes(q)
    );
  }

  if (params.sort === 'newest') {
    filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } else if (params.sort === 'slots') {
    filtered.sort((a, b) => b.remaining_slots - a.remaining_slots);
  } else {
    filtered = sortTournamentsBySoonest(filtered);
  }

  const from = (page - 1) * pageSize;
  return {
    items: filtered.slice(from, from + pageSize),
    total: filtered.length,
  };
}

function filterCuratedTournaments(params: TournamentFilterParams = {}): {
  items: TournamentWithSlots[];
  total: number;
} {
  return filterAndPaginateTournaments(CURATED_ARENAX_TOURNAMENTS, params);
}

async function fetchPublicTournamentSnapshotRaw(): Promise<{
  items: TournamentWithSlots[];
  total: number;
  fallbackCurated: boolean;
}> {
  const supabase = createPublicSupabaseClient();
  if (!supabase) {
    return {
      items: CURATED_ARENAX_TOURNAMENTS,
      total: CURATED_ARENAX_TOURNAMENTS.length,
      fallbackCurated: true,
    };
  }

  const { data: rows, count, error } = await supabase
    .from('tournaments')
    .select('*', { count: 'exact' })
    .neq('status', 'draft')
    .order('start_at', { ascending: true })
    .range(0, 59);

  if (error) {
    return {
      items: CURATED_ARENAX_TOURNAMENTS,
      total: CURATED_ARENAX_TOURNAMENTS.length,
      fallbackCurated: true,
    };
  }

  const list = rows ?? [];
  if (list.length === 0) {
    return {
      items: [],
      total: 0,
      fallbackCurated: false,
    };
  }

  const ids = list.map((t) => t.id);
  const slotMap = new Map<string, { reserved_slots: number; remaining_slots: number }>();

  const { data: slotRows } = await supabase
    .from('tournament_slot_counts')
    .select('*')
    .in('tournament_id', ids);

  (slotRows ?? []).forEach((row) => {
    slotMap.set(row.tournament_id, {
      reserved_slots: row.reserved_slots ?? 0,
      remaining_slots: row.remaining_slots ?? 0,
    });
  });

  const merged: TournamentWithSlots[] = list.map((t) => {
    const counts = slotMap.get(t.id);
    const reserved = counts?.reserved_slots ?? 0;
    const remaining = counts?.remaining_slots ?? t.maximum_slots;
    return {
      ...t,
      reserved_slots: reserved,
      remaining_slots: remaining,
      status: resolveEffectiveTournamentStatus({
        status: t.status,
        registration_end: t.registration_end,
        start_at: t.start_at,
        remaining_slots: remaining,
      }),
    };
  });

  return {
    items: merged,
    total: count ?? merged.length,
    fallbackCurated: false,
  };
}

const getCachedPublicTournamentSnapshot = unstable_cache(
  fetchPublicTournamentSnapshotRaw,
  ['arenax-public-tournaments-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.tournaments] }
);

export interface TournamentFilterParams {
  search?: string;
  mode?: TournamentMode | 'all';
  gameMode?: GameMode | 'all';
  status?: TournamentStatus | 'all';
  sort?: 'soonest' | 'newest' | 'slots';
  page?: number;
  pageSize?: number;
  activeOnly?: boolean;
}

export async function listPublicTournaments(params: TournamentFilterParams = {}): Promise<{
  items: TournamentWithSlots[];
  total: number;
}> {
  if (!process.env.VITEST) {
    const snapshot = await getCachedPublicTournamentSnapshot();
    if (snapshot.fallbackCurated || snapshot.total <= snapshot.items.length) {
      return filterAndPaginateTournaments(snapshot.items, params);
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return filterCuratedTournaments(params);

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, params.pageSize ?? 9));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('tournaments')
    .select('*', { count: 'exact' })
    .neq('status', 'draft');

  if (params.mode && params.mode !== 'all') {
    query = query.eq('mode', params.mode);
  }
  if (params.gameMode && params.gameMode !== 'all') {
    query = query.eq('game_mode', params.gameMode);
  }
  if (params.activeOnly) {
    query = query.in('status', ['registration_open', 'live', 'published']);
  }
  if (params.status && params.status !== 'all') {
    query = query.eq('status', params.status);
  }
  if (params.search && params.search.trim().length > 0) {
    const q = sanitizePostgrestFilterTerm(params.search);
    if (q.length > 0) {
      query = query.or(`title_en.ilike.%${q}%,title_hi.ilike.%${q}%,map.ilike.%${q}%`);
    }
  }

  if (params.sort === 'newest') {
    query = query.order('created_at', { ascending: false });
  } else {
    query = query.order('start_at', { ascending: true });
  }

  const { data: rows, count, error } = await query.range(from, to);
  if (error) {
    return filterCuratedTournaments(params);
  }

  const list = rows ?? [];
  if (list.length === 0) {
    return { items: [], total: count ?? 0 };
  }

  const ids = list.map((t) => t.id);
  const slotMap = new Map<string, { reserved_slots: number; remaining_slots: number }>();

  if (ids.length > 0) {
    const { data: slotRows } = await supabase
      .from('tournament_slot_counts')
      .select('*')
      .in('tournament_id', ids);

    (slotRows ?? []).forEach((row) => {
      slotMap.set(row.tournament_id, {
        reserved_slots: row.reserved_slots ?? 0,
        remaining_slots: row.remaining_slots ?? 0,
      });
    });
  }

  const merged: TournamentWithSlots[] = list.map((t) => {
    const counts = slotMap.get(t.id);
    const reserved = counts?.reserved_slots ?? 0;
    const remaining = counts?.remaining_slots ?? t.maximum_slots;
    return {
      ...t,
      reserved_slots: reserved,
      remaining_slots: remaining,
      status: resolveEffectiveTournamentStatus({
        status: t.status,
        registration_end: t.registration_end,
        start_at: t.start_at,
        remaining_slots: remaining,
      }),
    };
  });

  const visible = params.activeOnly
    ? merged.filter((t) => isActiveUserTournamentStatus(t.status))
    : merged;
  const visibleTotal = params.activeOnly ? visible.length : count ?? visible.length;

  if (params.sort === 'slots') {
    visible.sort((a, b) => b.remaining_slots - a.remaining_slots);
    return { items: visible, total: visibleTotal };
  }
  if (!params.sort || params.sort === 'soonest') {
    return { items: sortTournamentsBySoonest(visible), total: visibleTotal };
  }

  return { items: visible, total: visibleTotal };
}

export interface RoomSeatEntry {
  seat_number: number | null;
  registration_id: string;
  team_name: string;
  team_tag: string;
  player_ign: string;
  player_uid: string;
  roster_players: Array<{ ign: string; uid: string }>;
  status: string;
  captain_id: string;
  team_side?: 'ally' | 'enemy';
  is_admin_assigned?: boolean;
}

export const getTournamentDetailBySlug = cache(async (slug: string) => {
  const curatedMatch = CURATED_ARENAX_TOURNAMENTS.find((c) => c.slug === slug);
  const curatedResponse = (item: TournamentWithSlots) => ({
    tournament: item,
    matches: [
      {
        id: `${item.id.slice(0, 24)}000000000001`,
        tournament_id: item.id,
        title: `${item.title_en} — Match #1`,
        mode: item.mode,
        game_mode: item.game_mode,
        custom_team_size: item.custom_team_size ?? 4,
        entry_fee: item.entry_fee ?? 0,
        winning_prize_tokens: item.winning_prize_tokens ?? 0,
        payment_qr_url: item.payment_qr_url ?? null,
        poster_url: item.banner_url,
        icon_url: item.icon_url ?? null,
        rules_en: item.rules_en,
        rules_hi: item.rules_hi,
        highlights_en: item.highlights_en ?? '',
        highlights_hi: item.highlights_hi ?? '',
        match_number: 1,
        map: item.map,
        scheduled_at: item.start_at,
        room_release_at: new Date(new Date(item.start_at).getTime() - 15 * 60_000).toISOString(),
        status: 'scheduled',
        created_at: item.created_at,
      },
    ] as Match[],
    scoringRules: {
      id: `${item.id.slice(0, 24)}000000000002`,
      tournament_id: item.id,
      kill_point_value: 2,
      placement_points: { '1': 12, '2': 9, '3': 8, '4': 7, '5': 6, '6': 5, '7': 4, '8': 3 },
      tie_break_rules: ['total_points', 'booyahs', 'total_kills', 'best_placement'],
      created_at: item.created_at,
      updated_at: item.updated_at,
    } as ScoringRules,
    participants: [],
    roomSeats: [] as RoomSeatEntry[],
    leaderboard: [],
    pauseState: null as PauseStateEntry | null,
  });

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return curatedMatch ? curatedResponse(curatedMatch) : null;
  }

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('*')
    .eq('slug', slug)
    .neq('status', 'draft')
    .maybeSingle();

  if (!tournament) {
    return null;
  }

  const [
    { data: slotRow },
    { data: matches },
    { data: scoringRules },
    { data: approvedRegs },
    { data: leaderboard },
    { data: seatRows },
    adminSeats,
    tournamentPauseState,
  ] = await Promise.all([
    supabase.from('tournament_slot_counts').select('*').eq('tournament_id', tournament.id).maybeSingle(),
    supabase.from('matches').select('*').eq('tournament_id', tournament.id).order('match_number', { ascending: true }),
    supabase.from('scoring_rules').select('*').eq('tournament_id', tournament.id).maybeSingle(),
    supabase
      .from('registrations')
      .select('id, status, submitted_at, seat_number, teams(id, team_name, team_tag, logo_url)')
      .eq('tournament_id', tournament.id)
      .eq('status', 'approved'),
    supabase
      .from('leaderboard_tournament_view')
      .select('*')
      .eq('tournament_id', tournament.id)
      .order('total_points', { ascending: false })
      .order('total_kills', { ascending: false }),
    supabase.rpc('get_tournament_room_seats', { p_tournament_id: tournament.id }),
    getAdminAssignedRoomSeats(tournament.id),
    getPauseState('tournament', tournament.id),
  ]);

  const primaryMatchPauseState =
    matches && matches[0]?.id ? await getPauseState('match', String(matches[0].id)) : null;
  const activePauseState = tournamentPauseState ?? primaryMatchPauseState ?? null;

  const normalizedBaseSeats: RoomSeatEntry[] = ((seatRows ?? []) as RoomSeatEntry[]).map((row) => ({
    ...row,
    roster_players: Array.isArray(row.roster_players) ? row.roster_players : [],
  }));
  const mergedSeats = mergeRoomSeats(normalizedBaseSeats, adminSeats);
  const reservedSlots = Math.max(slotRow?.reserved_slots ?? 0, mergedSeats.length);
  const remainingSlots = Math.max(0, tournament.maximum_slots - reservedSlots);

  return {
    tournament: {
      ...tournament,
      reserved_slots: reservedSlots,
      remaining_slots: remainingSlots,
      status: resolveEffectiveTournamentStatus({
        status: tournament.status,
        registration_end: tournament.registration_end,
        start_at: tournament.start_at,
        remaining_slots: remainingSlots,
      }),
    } as TournamentWithSlots,
    matches: (matches ?? []) as Match[],
    scoringRules: (scoringRules as ScoringRules | null) ?? null,
    participants: approvedRegs ?? [],
    roomSeats: mergedSeats,
    leaderboard: leaderboard ?? [],
    pauseState: activePauseState,
  };
});

async function fetchPlatformPublicTelemetryRaw() {
  const supabase = createPublicSupabaseClient();
  if (!supabase) {
    return {
      totalPlayers: 1240,
      totalTournaments: CURATED_ARENAX_TOURNAMENTS.length,
      liveMatches: 2,
      verifiedTeams: 148,
      announcements: [] as Announcement[],
      topPlayers: [] as Array<{
        player_id: string;
        username: string;
        game_nickname: string | null;
        avatar_url: string | null;
        wins: number;
        team_kills: number;
        total_points: number;
      }>,
      champions: [] as Array<{
        tournament_id: string;
        team_id: string;
        team_name: string;
        team_tag: string;
        total_points: number;
        booyahs: number;
      }>,
    };
  }

  const [
    { count: totalPlayers },
    { count: totalTournaments },
    { count: liveMatches },
    { count: verifiedTeams },
    { data: announcements },
    { data: topPlayers },
    { data: champions },
  ] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('account_status', 'active'),
    supabase.from('tournaments').select('id', { count: 'exact', head: true }).neq('status', 'draft'),
    supabase.from('matches').select('id', { count: 'exact', head: true }).eq('status', 'live'),
    supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
    supabase
      .from('announcements')
      .select('*')
      .eq('is_published', true)
      .eq('target_type', 'global')
      .lte('publish_at', new Date().toISOString())
      .order('publish_at', { ascending: false })
      .limit(4),
    supabase
      .from('leaderboard_player_view')
      .select('player_id, username, game_nickname, avatar_url, wins, team_kills, total_points')
      .order('total_points', { ascending: false })
      .limit(6),
    supabase
      .from('leaderboard_tournament_view')
      .select('tournament_id, team_id, team_name, team_tag, total_points, booyahs')
      .gt('booyahs', 0)
      .order('total_points', { ascending: false })
      .limit(6),
  ]);

  return {
    totalPlayers: totalPlayers ?? 0,
    totalTournaments: totalTournaments ?? 0,
    liveMatches: liveMatches ?? 0,
    verifiedTeams: verifiedTeams ?? 0,
    announcements: (announcements ?? []) as Announcement[],
    topPlayers: topPlayers ?? [],
    champions: champions ?? [],
  };
}

const getCachedPlatformTelemetry = unstable_cache(
  fetchPlatformPublicTelemetryRaw,
  ['arenax-platform-telemetry-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.tournaments] }
);

export const getPlatformPublicTelemetry = cache(async () => {
  return process.env.VITEST ? fetchPlatformPublicTelemetryRaw() : getCachedPlatformTelemetry();
});
