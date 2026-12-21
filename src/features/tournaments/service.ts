/**
 * File: src/features/tournaments/service.ts
 * Kya Kam Hai (Job): Domain service (tournaments/service) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, Room seat booking, Team A/B selection & seat switching, Encrypted Custom Room ID & Password reveal.
 * Additional Controls: L1 + Cloudflare D1 + Next.js ISR caching.
 * Exports: filterAndPaginateTournaments, TournamentFilterParams, listPublicTournaments, RoomSeatEntry, getTournamentDetailBySlug, DailyTopWinner (+6 more).
 * Tables: tournaments, tournament_slot_counts, matches, scoring_rules, registrations (+6 more) | RPCs: get_public_tournaments_with_slots, get_tournament_room_seats.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createPublicSupabaseClient } from '@/lib/supabase/public';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { readCloudflareEdgeCache, writeCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';
import { scheduleBackgroundTask } from '@/lib/utilities/after-task';
import { getAdminAssignedRoomSeats, mergeRoomSeats } from '@/features/tournaments/room-seats';
import { getPauseState, type PauseStateEntry } from '@/features/tournaments/pause-state';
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
  Tournament,
  TournamentMode,
  TournamentStatus,
  TournamentWithSlots,
} from '@/types/database';

import { sanitizePostgrestFilterTerm, isUuid } from '@/lib/utilities/upload-security';
import {
  isValidFreeFireUid,
  lookupFreeFirePlayer,
  sanitizeFreeFireUid,
} from '@/lib/freefire/freefire-api';
import {
  clampFreeFireLevel,
  normalizeFreeFireNickname,
} from '@/lib/freefire/profile-lock';

export function filterAndPaginateTournaments(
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

function emptyTournamentResult(): {
  items: TournamentWithSlots[];
  total: number;
} {
  return { items: [], total: 0 };
}

const PUBLIC_TOURNAMENT_LIST_COLUMNS =
  'id, slug, title_en, title_hi, description_en, description_hi, mode, game_mode, map, status, maximum_slots, registration_start, registration_end, roster_lock_at, start_at, timezone, banner_url, icon_url, custom_team_size, is_team_vs_team, entry_fee, winning_prize_tokens, per_kill_tokens, highlights_en, highlights_hi, is_featured, created_by, created_at, updated_at';

type PublicTournamentRpcRow = Omit<TournamentWithSlots, 'rules_en' | 'rules_hi' | 'reward_description_en' | 'reward_description_hi'> & {
  total_count?: number | string | null;
};

async function fetchPublicTournamentSnapshotRaw(): Promise<{
  items: TournamentWithSlots[];
  total: number;
  fallbackCurated: boolean;
}> {
  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<{
      items: TournamentWithSlots[];
      total: number;
      fallbackCurated: boolean;
    }>('public_tournament_snapshot_v1', 'tournaments');
    if (edgeCached) {
      return {
        ...edgeCached,
        items: (edgeCached.items ?? []).map((item) => ({
          ...item,
          status: resolveEffectiveTournamentStatus({
            status: item.status,
            registration_end: item.registration_end,
            start_at: item.start_at,
            remaining_slots: item.remaining_slots,
          }),
        })),
      };
    }
  }

  const supabase = createPublicSupabaseClient();
  if (!supabase) {
    return {
      items: [],
      total: 0,
      fallbackCurated: false,
    };
  }

  const { data: rpcRows, error: rpcError } = await supabase.rpc('get_public_tournaments_with_slots', {
    p_limit: 100,
  });

  if (!rpcError && Array.isArray(rpcRows)) {
    const typedRows = rpcRows as PublicTournamentRpcRow[];
    const items: TournamentWithSlots[] = typedRows.map((row) => {
      const { total_count: _ignoredTotalCount, ...rest } = row;
      void _ignoredTotalCount;
      const reservedSlots = Number(rest.reserved_slots ?? 0);
      const remainingSlots = Number(rest.remaining_slots ?? rest.maximum_slots ?? 0);
      return {
        rules_en: '',
        rules_hi: '',
        reward_description_en: '',
        reward_description_hi: '',
        ...rest,
        reserved_slots: reservedSlots,
        remaining_slots: remainingSlots,
        status: resolveEffectiveTournamentStatus({
          status: rest.status,
          registration_end: rest.registration_end,
          start_at: rest.start_at,
          remaining_slots: remainingSlots,
        }),
      };
    });
    const total = typedRows[0]?.total_count != null ? Number(typedRows[0].total_count) : items.length;
    const snapshot = {
      items,
      total,
      fallbackCurated: false,
    };
    if (!process.env.VITEST) {
      scheduleBackgroundTask(() =>
        writeCloudflareEdgeCache('public_tournament_snapshot_v1', snapshot, 360, 'tournaments')
      );
    }
    return snapshot;
  }

  const { data: rows, error } = await supabase
    .from('tournaments')
    .select(PUBLIC_TOURNAMENT_LIST_COLUMNS)
    .neq('status', 'draft')
    .order('start_at', { ascending: true })
    .range(0, 99);

  if (error) {
    return {
      items: [],
      total: 0,
      fallbackCurated: false,
    };
  }

  const list = rows ?? [];
  if (list.length === 0) {
    const emptySnapshot = {
      items: [] as TournamentWithSlots[],
      total: 0,
      fallbackCurated: false,
    };
    if (!process.env.VITEST) {
      scheduleBackgroundTask(() =>
        writeCloudflareEdgeCache('public_tournament_snapshot_v1', emptySnapshot, 360, 'tournaments')
      );
    }
    return emptySnapshot;
  }

  const merged = await mergeTournamentSlots(supabase, list);

  const snapshot = {
    items: merged,
    total: merged.length,
    fallbackCurated: false,
  };
  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache('public_tournament_snapshot_v1', snapshot, 360, 'tournaments')
    );
  }
  return snapshot;
}

type TournamentSlotSource = Omit<
  Tournament,
  'rules_en' | 'rules_hi' | 'reward_description_en' | 'reward_description_hi'
> &
  Partial<Pick<Tournament, 'rules_en' | 'rules_hi' | 'reward_description_en' | 'reward_description_hi'>>;

async function mergeTournamentSlots(
  supabase: NonNullable<ReturnType<typeof createPublicSupabaseClient>>,
  list: TournamentSlotSource[]
): Promise<TournamentWithSlots[]> {
  const ids = list.map((t) => t.id);
  const slotMap = new Map<string, { reserved_slots: number; remaining_slots: number }>();

  if (ids.length > 0) {
    const { data: slotRows } = await supabase
      .from('tournament_slot_counts')
      .select('tournament_id, reserved_slots, remaining_slots')
      .in('tournament_id', ids);

    (slotRows ?? []).forEach((row) => {
      slotMap.set(row.tournament_id, {
        reserved_slots: row.reserved_slots ?? 0,
        remaining_slots: row.remaining_slots ?? 0,
      });
    });
  }

  return list.map((t) => {
    const counts = slotMap.get(t.id);
    const reserved = counts?.reserved_slots ?? 0;
    const remaining = counts?.remaining_slots ?? t.maximum_slots;
    return {
      rules_en: '',
      rules_hi: '',
      reward_description_en: '',
      reward_description_hi: '',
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
}

const getCachedPublicTournamentSnapshot = unstable_cache(
  fetchPublicTournamentSnapshotRaw,
  ['arenax-public-tournaments-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments] }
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

  const supabase = createPublicSupabaseClient() ?? (await createServerSupabaseClient());
  if (!supabase) return emptyTournamentResult();

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(60, Math.max(1, params.pageSize ?? 9));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('tournaments')
    .select(PUBLIC_TOURNAMENT_LIST_COLUMNS, { count: 'estimated' })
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
    return emptyTournamentResult();
  }

  const list = rows ?? [];
  if (list.length === 0) {
    return { items: [], total: count ?? 0 };
  }

  const merged = await mergeTournamentSlots(supabase, list);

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
  avatar_url?: string | null;
  username?: string;
  player_level?: number | null;
  team_side?: 'ally' | 'enemy';
  is_admin_assigned?: boolean;
}

async function fetchTournamentDetailBySlugRaw(slug: string) {
  const detailCacheKey = `tournament_detail_${slug}`;
  type TournamentDetailLeaderboardRow = {
    tournament_id?: string;
    team_id: string;
    team_name: string;
    team_tag?: string | null;
    total_kills: number;
    total_points: number;
    booyahs?: number;
  };

  type TournamentDetailPayload = {
    tournament: TournamentWithSlots;
    matches: Match[];
    scoringRules: ScoringRules | null;
    participants: Array<{
      id: string;
      status: string;
      submitted_at: string;
      seat_number: number | null;
      teams: unknown;
    }>;
    roomSeats: RoomSeatEntry[];
    leaderboard: TournamentDetailLeaderboardRow[];
    pauseState: PauseStateEntry | null;
  };

  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<TournamentDetailPayload>(
      detailCacheKey,
      'tournaments'
    );
    if (edgeCached?.tournament) {
      return {
        ...edgeCached,
        tournament: {
          ...edgeCached.tournament,
          status: resolveEffectiveTournamentStatus({
            status: edgeCached.tournament.status,
            registration_end: edgeCached.tournament.registration_end,
            start_at: edgeCached.tournament.start_at,
            remaining_slots: edgeCached.tournament.remaining_slots,
          }),
        },
      };
    }
  }

  const supabase = createPublicSupabaseClient() ?? createServiceRoleSupabaseClient();
  if (!supabase) {
    return null;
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
    supabase
      .from('tournament_slot_counts')
      .select('tournament_id, reserved_slots, remaining_slots')
      .eq('tournament_id', tournament.id)
      .maybeSingle(),
    supabase
      .from('matches')
      .select(
        'id, tournament_id, match_number, map, scheduled_at, room_release_at, status, created_at, title, mode, game_mode, custom_team_size, is_team_vs_team'
      )
      .eq('tournament_id', tournament.id)
      .order('match_number', { ascending: true }),
    supabase.from('scoring_rules').select('*').eq('tournament_id', tournament.id).maybeSingle(),
    supabase
      .from('registrations')
      .select('id, status, submitted_at, seat_number, teams(id, team_name, team_tag, logo_url)')
      .eq('tournament_id', tournament.id)
      .eq('status', 'approved'),
    supabase
      .from('leaderboard_tournament_view')
      .select('tournament_id, team_id, team_name, team_tag, logo_url, total_kills, placement_points, kill_points, total_points, best_placement, booyahs')
      .eq('tournament_id', tournament.id)
      .order('total_points', { ascending: false })
      .order('total_kills', { ascending: false }),
    supabase.rpc('get_tournament_room_seats', { p_tournament_id: tournament.id }),
    getAdminAssignedRoomSeats(tournament.id),
    getPauseState('tournament', tournament.id),
  ]);

  const normalizedBaseSeats: RoomSeatEntry[] = ((seatRows ?? []) as RoomSeatEntry[]).map((row) => ({
    ...row,
    roster_players: Array.isArray(row.roster_players) ? row.roster_players : [],
  }));
  const mergedSeats = mergeRoomSeats(normalizedBaseSeats, adminSeats);
  const captainIds = Array.from(new Set(mergedSeats.map((s) => s.captain_id).filter(Boolean)));

  const [primaryMatchPauseState, avatarRes] = await Promise.all([
    matches && matches[0]?.id ? getPauseState('match', String(matches[0].id)) : Promise.resolve(null),
    captainIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, avatar_url, ff_level, game_nickname, freefire_uid')
          .in('id', captainIds)
      : Promise.resolve({ data: null }),
  ]);

  const activePauseState = tournamentPauseState ?? primaryMatchPauseState ?? null;

  const missingLevelUids = new Set<string>();
  const profileByCaptain = new Map<
    string,
    {
      avatar_url: string | null;
      ff_level: number | null;
      game_nickname: string | null;
      freefire_uid: string | null;
    }
  >();

  if (avatarRes?.data) {
    for (const row of avatarRes.data) {
      profileByCaptain.set(String(row.id), {
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        ff_level: clampFreeFireLevel(row.ff_level as number | null | undefined),
        game_nickname: row.game_nickname ? normalizeFreeFireNickname(String(row.game_nickname)) : null,
        freefire_uid: row.freefire_uid ? sanitizeFreeFireUid(String(row.freefire_uid)) : null,
      });
    }
  }

  for (const seat of mergedSeats) {
    const prof = seat.captain_id ? profileByCaptain.get(seat.captain_id) : undefined;
    if (prof) {
      if (!seat.avatar_url && prof.avatar_url) {
        seat.avatar_url = prof.avatar_url;
      }
      if ((seat.player_level === null || seat.player_level === undefined) && prof.ff_level !== null) {
        seat.player_level = prof.ff_level;
      }
      if ((!seat.player_ign || seat.player_ign === 'Player') && prof.game_nickname) {
        seat.player_ign = prof.game_nickname;
      }
      if (!seat.player_uid && prof.freefire_uid) {
        seat.player_uid = prof.freefire_uid;
      }
    }
    const cleanSeatUid = sanitizeFreeFireUid(seat.player_uid);
    if (
      (seat.player_level === null || seat.player_level === undefined) &&
      isValidFreeFireUid(cleanSeatUid) &&
      missingLevelUids.size < 6
    ) {
      missingLevelUids.add(cleanSeatUid);
    }
  }

  if (!process.env.VITEST && missingLevelUids.size > 0) {
    const uidList = Array.from(missingLevelUids);
    const enrichedMap = new Map<string, { level: number | null; nickname: string | null }>();
    await Promise.race([
      Promise.allSettled(
        uidList.map(async (uid) => {
          const info = await lookupFreeFirePlayer(uid, 'IND');
          if (info.found && !info.isBanned) {
            enrichedMap.set(uid, {
              level: clampFreeFireLevel(info.level),
              nickname: normalizeFreeFireNickname(info.nickname) || null,
            });
          }
        })
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 650)),
    ]);

    const backfillUpdates: Array<{ userId: string; level: number | null; nickname: string | null }> = [];
    for (const seat of mergedSeats) {
      const cleanSeatUid = sanitizeFreeFireUid(seat.player_uid);
      const hit = enrichedMap.get(cleanSeatUid);
      if (!hit) continue;
      if ((seat.player_level === null || seat.player_level === undefined) && hit.level !== null) {
        seat.player_level = hit.level;
      }
      if ((!seat.player_ign || seat.player_ign === 'Player') && hit.nickname) {
        seat.player_ign = hit.nickname;
      }
      if (seat.captain_id && isUuid(seat.captain_id) && hit.level !== null) {
        const existingProf = profileByCaptain.get(seat.captain_id);
        if (existingProf && existingProf.ff_level === null) {
          backfillUpdates.push({
            userId: seat.captain_id,
            level: hit.level,
            nickname: !existingProf.game_nickname && hit.nickname ? hit.nickname : null,
          });
        }
      }
    }

    if (backfillUpdates.length > 0) {
      scheduleBackgroundTask(async () => {
        const serviceDb = createServiceRoleSupabaseClient();
        if (!serviceDb) return;
        for (const item of backfillUpdates) {
          const patch: Record<string, unknown> = {};
          if (item.level !== null) patch.ff_level = item.level;
          if (item.nickname) patch.game_nickname = item.nickname;
          if (Object.keys(patch).length > 0) {
            await serviceDb.from('profiles').update(patch).eq('id', item.userId);
          }
        }
      });
    }
  }
  const reservedSlots = Math.max(slotRow?.reserved_slots ?? 0, mergedSeats.length);
  const remainingSlots = Math.max(0, tournament.maximum_slots - reservedSlots);

  const detailPayload: TournamentDetailPayload = {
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
    leaderboard: (leaderboard ?? []) as TournamentDetailLeaderboardRow[],
    pauseState: activePauseState,
  };

  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache(detailCacheKey, detailPayload, 180, 'tournaments')
    );
  }

  return detailPayload;
}

const getCachedTournamentDetailBySlug = unstable_cache(
  async (slug: string) => fetchTournamentDetailBySlugRaw(slug),
  ['arenax-tournament-detail-v1'],
  { revalidate: 300, tags: [CACHE_TAGS.tournaments] }
);

export const getTournamentDetailBySlug = cache(async (slug: string) => {
  return process.env.VITEST
    ? fetchTournamentDetailBySlugRaw(slug)
    : getCachedTournamentDetailBySlug(slug);
});

export interface DailyTopWinner {
  player_id: string;
  username: string;
  game_nickname: string | null;
  avatar_url: string | null;
  wins: number;
  team_kills: number;
  total_points: number;
}

export const WEEKLY_HISTORY_DAYS = 7;

export function getIstTodayUtcRange(nowMs = Date.now()): { startIso: string; endIso: string } {
  const istOffsetMs = 330 * 60_000;
  const istNow = new Date(nowMs + istOffsetMs);
  const startUtcMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - istOffsetMs;
  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(startUtcMs + 86_400_000).toISOString(),
  };
}

function getIstDateKey(nowMs = Date.now()): string {
  const istOffsetMs = 330 * 60_000;
  const istNow = new Date(nowMs + istOffsetMs);
  const y = istNow.getUTCFullYear();
  const m = String(istNow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istNow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIstWeeklyUtcRange(nowMs = Date.now()): {
  startIso: string;
  endIso: string;
  rangeLabelIst: string;
  istDateKey: string;
} {
  const { startIso: todayStartIso, endIso } = getIstTodayUtcRange(nowMs);
  const startMs = Date.parse(todayStartIso) - (WEEKLY_HISTORY_DAYS - 1) * 86_400_000;
  const startIso = new Date(startMs).toISOString();
  const fmt = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  });
  return {
    startIso,
    endIso,
    rangeLabelIst: `${fmt.format(new Date(startMs))} – ${fmt.format(new Date(nowMs))}`,
    istDateKey: getIstDateKey(nowMs),
  };
}

export function resolveTopWinnerTxScope(tx: {
  note?: string | null;
  match_id?: string | null;
  tournament_id?: string | null;
  created_at?: string | null;
}): string | null {
  const note = String(tx.note ?? '');
  const isTopRank = /rank\s*#?1\b/i.test(note) || !/rank\s*#?[2-9]/i.test(note);
  if (!isTopRank) return null;
  return tx.match_id
    ? `match_${tx.match_id}`
    : tx.tournament_id
      ? `tourney_${tx.tournament_id}`
      : `tx_${tx.created_at}`;
}

export function computeDailyTopWinners(
  events: Array<{
    userId: string;
    scopeKey: string;
    wins: number;
    kills: number;
    points: number;
  }>,
  profileMap: Map<string, { username: string; game_nickname: string | null; avatar_url: string | null }>,
  limit = 3
): DailyTopWinner[] {
  const stats = new Map<
    string,
    { winScopes: Set<string>; wins: number; kills: number; points: number }
  >();

  for (const ev of events) {
    if (!ev.userId || ev.wins <= 0) continue;
    const prof = profileMap.get(ev.userId);
    if (!prof) continue;

    let entry = stats.get(ev.userId);
    if (!entry) {
      entry = { winScopes: new Set(), wins: 0, kills: 0, points: 0 };
      stats.set(ev.userId, entry);
    }

    if (!entry.winScopes.has(ev.scopeKey)) {
      entry.winScopes.add(ev.scopeKey);
      entry.wins += ev.wins;
      entry.kills += Math.max(0, ev.kills);
      entry.points += Math.max(0, ev.points);
    }
  }

  return Array.from(stats.entries())
    .filter(([, v]) => v.wins > 0)
    .map(([playerId, v]) => {
      const prof = profileMap.get(playerId)!;
      return {
        player_id: playerId,
        username: prof.username,
        game_nickname: prof.game_nickname,
        avatar_url: prof.avatar_url,
        wins: v.wins,
        team_kills: v.kills,
        total_points: Math.round(v.points * 100) / 100,
      };
    })
    .sort((a, b) => b.wins - a.wins || b.total_points - a.total_points || b.team_kills - a.team_kills)
    .slice(0, limit);
}

async function fetchTodayTop3Winners(
  readClient: NonNullable<ReturnType<typeof createPublicSupabaseClient>>
): Promise<DailyTopWinner[]> {
  const { startIso, endIso } = getIstTodayUtcRange();
  const events: Array<{
    userId: string;
    scopeKey: string;
    wins: number;
    kills: number;
    points: number;
  }> = [];

  const [{ data: todayResults }, { data: todayWinTxs }] = await Promise.all([
    readClient
      .from('match_results')
      .select('match_id, team_id, placement, kills, total_points, verification_status, verified_at, created_at')
      .eq('placement', 1)
      .in('verification_status', ['verified', 'corrected'])
      .gte('created_at', new Date(Date.parse(startIso) - 48 * 3_600_000).toISOString())
      .limit(120),
    readClient
      .from('token_transactions')
      .select('user_id, tournament_id, match_id, amount, note, created_at')
      .eq('tx_type', 'win_reward_credited')
      .gte('created_at', startIso)
      .lt('created_at', endIso)
      .limit(120),
  ]);

  const validResults = (todayResults ?? []).filter((r) => {
    const stamp = r.verified_at ?? r.created_at;
    return typeof stamp === 'string' && stamp >= startIso && stamp < endIso;
  });

  const candidateTeamIds = Array.from(new Set(validResults.map((r) => String(r.team_id))));
  const teamMembersByTeam = new Map<string, string[]>();
  if (candidateTeamIds.length > 0) {
    const { data: members } = await readClient
      .from('team_members')
      .select('team_id, user_id')
      .in('team_id', candidateTeamIds);
    for (const m of members ?? []) {
      const tid = String(m.team_id);
      const list = teamMembersByTeam.get(tid) ?? [];
      list.push(String(m.user_id));
      teamMembersByTeam.set(tid, list);
    }
  }

  for (const res of validResults) {
    const userIds = teamMembersByTeam.get(String(res.team_id)) ?? [];
    for (const uid of userIds) {
      events.push({
        userId: uid,
        scopeKey: `match_${res.match_id}`,
        wins: 1,
        kills: Number(res.kills) || 0,
        points: Number(res.total_points) || 0,
      });
    }
  }

  for (const tx of todayWinTxs ?? []) {
    const scope = resolveTopWinnerTxScope(tx);
    if (!scope) continue;
    events.push({
      userId: String(tx.user_id),
      scopeKey: scope,
      wins: 1,
      kills: 0,
      points: Number(tx.amount) || 0,
    });
  }

  const uniqueUserIds = Array.from(new Set(events.map((e) => e.userId)));
  if (uniqueUserIds.length === 0) return [];

  const { data: profiles } = await readClient
    .from('profiles')
    .select('id, username, game_nickname, avatar_url, account_status')
    .in('id', uniqueUserIds)
    .eq('account_status', 'active');

  const profileMap = new Map<string, { username: string; game_nickname: string | null; avatar_url: string | null }>();
  for (const p of profiles ?? []) {
    profileMap.set(String(p.id), {
      username: String(p.username),
      game_nickname: p.game_nickname ? String(p.game_nickname) : null,
      avatar_url: p.avatar_url ? String(p.avatar_url) : null,
    });
  }

  return computeDailyTopWinners(events, profileMap, 3);
}

async function fetchPlatformPublicTelemetryRaw() {
  if (!process.env.VITEST) {
    const edgeCached = await readCloudflareEdgeCache<{
      totalPlayers: number;
      totalTournaments: number;
      liveMatches: number;
      verifiedTeams: number;
      announcements: Announcement[];
      topPlayers: DailyTopWinner[];
      champions: Array<{
        tournament_id: string;
        team_id: string;
        team_name: string;
        team_tag: string;
        total_points: number;
        booyahs: number;
      }>;
    }>('public_platform_telemetry_v1', 'tournaments');
    if (edgeCached) return edgeCached;
  }

  const supabase = createPublicSupabaseClient();
  const serviceClient = createServiceRoleSupabaseClient();
  if (!supabase) {
    return {
      totalPlayers: 0,
      totalTournaments: 0,
      liveMatches: 0,
      verifiedTeams: 0,
      announcements: [] as Announcement[],
      topPlayers: [] as DailyTopWinner[],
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

  const [{ data: announcements }, topPlayers, { data: champions }] = await Promise.all([
    supabase
      .from('announcements')
      .select('*')
      .eq('is_published', true)
      .eq('target_type', 'global')
      .lte('publish_at', new Date().toISOString())
      .order('publish_at', { ascending: false })
      .limit(4),
    fetchTodayTop3Winners(serviceClient ?? supabase),
    supabase
      .from('leaderboard_tournament_view')
      .select('tournament_id, team_id, team_name, team_tag, total_points, booyahs')
      .gt('booyahs', 0)
      .order('total_points', { ascending: false })
      .limit(6),
  ]);

  const telemetry = {
    totalPlayers: 0,
    totalTournaments: 0,
    liveMatches: 0,
    verifiedTeams: 0,
    announcements: (announcements ?? []) as Announcement[],
    topPlayers,
    champions: champions ?? [],
  };
  if (!process.env.VITEST) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache('public_platform_telemetry_v1', telemetry, 360, 'tournaments')
    );
  }
  return telemetry;
}

const getCachedPlatformTelemetry = unstable_cache(
  fetchPlatformPublicTelemetryRaw,
  ['arenax-platform-telemetry-v2'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments] }
);

export const getPlatformPublicTelemetry = cache(async () => {
  return process.env.VITEST ? fetchPlatformPublicTelemetryRaw() : getCachedPlatformTelemetry();
});
