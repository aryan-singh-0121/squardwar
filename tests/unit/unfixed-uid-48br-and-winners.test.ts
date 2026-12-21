/**
 * File: tests/unit/unfixed-uid-48br-and-winners.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing 48-Player 1/2/4 Team Join, Per-Kill Pool & Match-Scoped Winners.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: TOURNAMENT_ID, MATCH_ID, JOINED_USER_ID, NON_PARTICIPANT_ID, TEAM_ID, mockState (+1 more).
 * Dependencies: vitest, next/server, @/lib/tournaments/prize-calculator, @/lib/utilities/cn, @/lib/validation/schemas (+1 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  calculatePrizeRecommendation,
  getRecommendedRoomSlots,
} from '@/lib/tournaments/prize-calculator';
import { isTournamentPostStartLocked } from '@/lib/utilities/cn';
import { tournamentUpsertSchema } from '@/lib/validation/schemas';

const TOURNAMENT_ID = '550e8400-e29b-41d4-a716-446655440077';
const MATCH_ID = '550e8400-e29b-41d4-a716-446655440088';
const JOINED_USER_ID = '550e8400-e29b-41d4-a716-446655440001';
const NON_PARTICIPANT_ID = '550e8400-e29b-41d4-a716-446655440999';
const TEAM_ID = '550e8400-e29b-41d4-a716-446655440055';

const mockState = vi.hoisted(() => ({
  upsertedResults: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

function makeQuery(table: string) {
  const obj = {
    select: () => obj,
    eq: () => obj,
    in: () => obj,
    order: () => obj,
    limit: () => obj,
    maybeSingle: async () => {
      if (table === 'tournaments') {
        return {
          data: {
            id: TOURNAMENT_ID,
            title_en: '48P Squad BR Cup',
            mode: 'squad',
            game_mode: 'br_rank',
            maximum_slots: 12,
            custom_team_size: 4,
            is_team_vs_team: false,
            entry_fee: 80,
            winning_prize_tokens: 922,
            per_kill_tokens: 15,
            status: 'live',
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
    then: (resolve: (value: { data: unknown; error: null }) => void) => {
      if (table === 'registrations') {
        resolve({
          data: [
            {
              id: 'reg-1',
              seat_number: 1,
              submitted_ff_ign: 'CAPTAIN_ONE',
              submitted_ff_uid: '87654321',
              roster_players: [
                { ign: 'CAPTAIN_ONE', uid: '87654321' },
                { ign: 'MATE_TWO', uid: '1234567' },
              ],
              payment_amount: 80,
              payment_status: 'verified',
              status: 'approved',
              team_id: TEAM_ID,
              teams: { captain_id: JOINED_USER_ID, team_name: 'Alpha Squad' },
            },
          ],
          error: null,
        });
      } else if (table === 'profiles') {
        resolve({
          data: [
            {
              id: JOINED_USER_ID,
              username: 'captain_one',
              game_nickname: 'CAPTAIN_ONE',
              freefire_uid: '87654321',
            },
          ],
          error: null,
        });
      } else if (table === 'match_tickets') {
        resolve({ data: [], error: null });
      } else {
        resolve({ data: [], error: null });
      }
    },
    insert: async () => ({ data: null, error: null }),
    update: () => ({ eq: async () => ({ data: null, error: null }) }),
    upsert: async (row: Record<string, unknown>) => {
      mockState.upsertedResults.push(row);
      return { data: row, error: null };
    },
  };
  return obj;
}

vi.mock('@/features/auth/admin-access', () => ({
  getAuthorizedAdminContext: async () => ({
    authorized: true,
    adminId: 'admin-1',
    client: null,
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: () => ({
    from: (table: string) => makeQuery(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      mockState.rpcCalls.push({ fn, args });
      return { data: { ok: true }, error: null };
    },
  }),
}));

vi.mock('@/features/tournaments/room-seats', () => ({
  getAdminAssignedRoomSeats: async () => [],
}));

vi.mock('@/features/wallet/treasury', () => ({
  assertTreasuryCanIssue: async () => ({ allowed: true }),
}));

vi.mock('@/lib/notifications/push-sender', () => ({
  sendWebPushToUsers: async () => undefined,
}));

vi.mock('@/lib/cache/tags', () => ({
  CACHE_TAGS: { tournaments: 'tournaments', siteSettings: 'site-settings' },
  revalidatePublicTag: () => undefined,
}));

import { GET as getWinners, POST as postWinners } from '@/app/api/v1/admin/matches/winners/route';

describe('48-Player 1/2/4 Team Join, Per-Kill Pool & Match-Scoped Winners', () => {
  beforeEach(() => {
    mockState.upsertedResults.length = 0;
    mockState.rpcCalls.length = 0;
  });

  it('computes 46-player Solo (46x1), Duo (23x2), and Squad (12x4 capped 46) team capacities and per-kill rate', () => {
    expect(getRecommendedRoomSlots('solo', 'br_rank', false)).toBe(46);
    expect(getRecommendedRoomSlots('duo', 'br_rank', false)).toBe(23);
    expect(getRecommendedRoomSlots('squad', 'br_rank', false)).toBe(12);

    const soloAdvice = calculatePrizeRecommendation({
      entryFee: 20,
      maximumSlots: 46,
      mode: 'solo',
      gameMode: 'br_rank',
      customTeamSize: 1,
      marginPercent: 4,
      perKillTokens: 15,
    });
    expect(soloAdvice.payingSlots).toBe(46);
    expect(soloAdvice.totalPlayers).toBe(46);
    expect(soloAdvice.totalCollected).toBe(920);
    expect(soloAdvice.perKillTokens).toBe(15);
    expect(soloAdvice.estimatedMaxKillPool).toBe(45 * 15);

    const duoAdvice = calculatePrizeRecommendation({
      entryFee: 40,
      maximumSlots: 23,
      mode: 'duo',
      gameMode: 'br_rank',
      customTeamSize: 2,
      marginPercent: 4,
    });
    expect(duoAdvice.payingSlots).toBe(23);
    expect(duoAdvice.totalPlayers).toBe(46);
    expect(duoAdvice.totalCollected).toBe(920);

    const squadAdvice = calculatePrizeRecommendation({
      entryFee: 80,
      maximumSlots: 12,
      mode: 'squad',
      gameMode: 'br_rank',
      customTeamSize: 4,
      marginPercent: 4,
    });
    expect(squadAdvice.payingSlots).toBe(12);
    expect(squadAdvice.totalPlayers).toBe(46);
    expect(squadAdvice.totalCollected).toBe(960);
  });

  it('enforces the 8-minute post-start lock on tournament settings while allowing result settlement', () => {
    const startAt = '2026-12-15T10:00:00.000Z';
    const base = { status: 'live', start_at: startAt };
    expect(isTournamentPostStartLocked(base, Date.parse('2026-12-15T10:07:59.000Z'))).toBe(false);
    expect(isTournamentPostStartLocked(base, Date.parse('2026-12-15T10:08:00.000Z'))).toBe(true);
    expect(
      isTournamentPostStartLocked({ status: 'completed', start_at: startAt }, Date.parse('2026-12-15T12:00:00.000Z'))
    ).toBe(false);
  });

  it('validates per_kill_tokens on tournamentUpsertSchema', () => {
    const parsed = tournamentUpsertSchema.safeParse({
      slug: 'br-48-squad',
      title_en: 'BR 48 Squad',
      title_hi: 'BR 48 Squad',
      description_en: '48 players 12 squads',
      description_hi: '48 players 12 squads',
      mode: 'squad',
      custom_team_size: 4,
      is_team_vs_team: false,
      game_mode: 'br_rank',
      entry_fee: 80,
      winning_prize_tokens: 922,
      per_kill_tokens: 15,
      map: 'Bermuda',
      status: 'registration_open',
      maximum_slots: 12,
      registration_start: new Date().toISOString(),
      registration_end: new Date(Date.now() + 3_600_000).toISOString(),
      start_at: new Date(Date.now() + 7_200_000).toISOString(),
      rules_en: 'Valid FF UID required.',
      rules_hi: 'Valid FF UID required.',
      reward_description_en: '15 A per kill + pool',
      reward_description_hi: '15 A per kill + pool',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.per_kill_tokens).toBe(15);
    }
  });

  it('returns only joined match participants from GET /api/v1/admin/matches/winners without global profiles', async () => {
    const req = new NextRequest(
      `http://localhost/api/v1/admin/matches/winners?tournamentId=${TOURNAMENT_ID}`
    );
    const res = await getWinners(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.registeredPlayers).toBeUndefined();
    expect(json.tournament?.per_kill_tokens).toBe(15);
    expect(json.participants).toHaveLength(1);
    expect(json.participants[0].userId).toBe(JOINED_USER_ID);
    expect(json.participants[0].playerUid).toBe('87654321');
  });

  it('rejects declaring a non-participant userId and records kills for joined match winners', async () => {
    const rejectReq = new NextRequest('http://localhost/api/v1/admin/matches/winners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentId: TOURNAMENT_ID,
        matchId: MATCH_ID,
        winners: [
          {
            rank: 1,
            seatNumber: 1,
            kills: 5,
            userId: NON_PARTICIPANT_ID,
            playerIgn: 'STRANGER',
            tokens: 150,
            tokenCurrency: 'A',
          },
        ],
      }),
    });
    const rejectRes = await postWinners(rejectReq);
    expect(rejectRes.status).toBe(400);
    expect(mockState.rpcCalls).toHaveLength(0);

    const okReq = new NextRequest('http://localhost/api/v1/admin/matches/winners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentId: TOURNAMENT_ID,
        matchId: MATCH_ID,
        winners: [
          {
            rank: 1,
            seatNumber: 1,
            kills: 4,
            userId: JOINED_USER_ID,
            playerIgn: 'CAPTAIN_ONE',
            playerUid: '87654321',
            tokens: 160,
            tokenCurrency: 'A',
          },
        ],
      }),
    });
    const okRes = await postWinners(okReq);
    expect(okRes.status).toBe(200);
    expect(mockState.rpcCalls).toHaveLength(1);
    expect(mockState.rpcCalls[0].fn).toBe('approve_win_reward_tokens');
    expect(mockState.upsertedResults).toHaveLength(1);
    expect(mockState.upsertedResults[0].kills).toBe(4);
    expect(mockState.upsertedResults[0].prize_tokens_awarded).toBe(160);
  });
});
