import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_RESULT_EDIT_PASSCODE,
  computeDeclaredNetDelta,
  isValidResultEditPasscode,
} from '@/lib/tournaments/result-declaration';

const TOURNAMENT_ID = '550e8400-e29b-41d4-a716-446655440111';
const MATCH_ID = '550e8400-e29b-41d4-a716-446655440112';
const PLAYER_ID = '550e8400-e29b-41d4-a716-446655440113';
const TEAM_ID = '550e8400-e29b-41d4-a716-446655440114';

const mockDbState = vi.hoisted(() => ({
  tournamentStatus: 'live' as 'live' | 'completed',
  priorPaidAmount: 0,
  existingResultRows: [] as Array<Record<string, unknown>>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

function makeMockQuery(table: string) {
  const q = {
    select: () => q,
    eq: () => q,
    in: () => q,
    order: () => q,
    limit: () => q,
    maybeSingle: async () => {
      if (table === 'tournaments') {
        return {
          data: {
            id: TOURNAMENT_ID,
            title_en: '1v1 CLASH SQUAD',
            status: mockDbState.tournamentStatus,
            per_kill_tokens: 0,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
    then: (resolve: (val: { data: unknown; error: null }) => void) => {
      if (table === 'registrations') {
        resolve({
          data: [
            {
              team_id: TEAM_ID,
              teams: { captain_id: PLAYER_ID },
            },
          ],
          error: null,
        });
      } else if (table === 'match_results') {
        resolve({ data: mockDbState.existingResultRows, error: null });
      } else if (table === 'token_transactions') {
        resolve({
          data:
            mockDbState.priorPaidAmount > 0
              ? [
                  {
                    id: 'tx-1',
                    user_id: PLAYER_ID,
                    tx_type: 'win_reward_credited',
                    direction: 'credit',
                    amount: mockDbState.priorPaidAmount,
                    tournament_id: TOURNAMENT_ID,
                    idempotency_key: `win_decl_${MATCH_ID}_r1_${PLAYER_ID}`,
                  },
                ]
              : [],
          error: null,
        });
      } else {
        resolve({ data: [], error: null });
      }
    },
    insert: async () => ({ data: null, error: null }),
    update: () => ({ eq: async () => ({ data: null, error: null }) }),
    upsert: async () => ({ data: null, error: null }),
  };
  return q;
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
    from: (table: string) => makeMockQuery(table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      mockDbState.rpcCalls.push({ fn, args });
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

import { POST as postWinners } from '@/app/api/v1/admin/matches/winners/route';

describe('UI updates, split layout, and passcode 922915 result edit lock', () => {
  beforeEach(() => {
    mockDbState.tournamentStatus = 'live';
    mockDbState.priorPaidAmount = 0;
    mockDbState.existingResultRows = [];
    mockDbState.rpcCalls.length = 0;
  });

  it('validates passcode 922915 and net token deltas cleanly', () => {
    expect(ADMIN_RESULT_EDIT_PASSCODE).toBe('922915');
    expect(isValidResultEditPasscode('922915')).toBe(true);
    expect(isValidResultEditPasscode(' 922915 ')).toBe(true);
    expect(isValidResultEditPasscode('000000')).toBe(false);
    expect(isValidResultEditPasscode('')).toBe(false);

    expect(computeDeclaredNetDelta(25, 19)).toBe(6);
    expect(computeDeclaredNetDelta(0, 19)).toBe(-19);
    expect(computeDeclaredNetDelta(19, 19)).toBe(0);
  });

  it('allows first declaration without passcode, then requires passcode 922915 for edits and credits only net delta', async () => {
    const firstReq = new NextRequest('http://localhost/api/v1/admin/matches/winners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentId: TOURNAMENT_ID,
        matchId: MATCH_ID,
        winners: [
          {
            rank: 1,
            seatNumber: 1,
            kills: 0,
            userId: PLAYER_ID,
            playerIgn: 'TR AMAR',
            playerUid: '6941171059',
            tokens: 19,
            tokenCurrency: 'A',
          },
        ],
      }),
    });
    const firstRes = await postWinners(firstReq);
    expect(firstRes.status).toBe(200);
    expect(mockDbState.rpcCalls).toHaveLength(1);
    expect(mockDbState.rpcCalls[0].args.p_tokens).toBe(19);

    mockDbState.rpcCalls.length = 0;
    mockDbState.tournamentStatus = 'completed';
    mockDbState.priorPaidAmount = 19;
    mockDbState.existingResultRows = [
      { team_id: TEAM_ID, verification_status: 'verified', total_points: 19 },
    ];

    const unauthEditReq = new NextRequest('http://localhost/api/v1/admin/matches/winners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentId: TOURNAMENT_ID,
        matchId: MATCH_ID,
        winners: [
          {
            rank: 1,
            seatNumber: 1,
            kills: 0,
            userId: PLAYER_ID,
            playerIgn: 'TR AMAR',
            playerUid: '6941171059',
            tokens: 25,
            tokenCurrency: 'A',
          },
        ],
      }),
    });
    const blockedRes = await postWinners(unauthEditReq);
    expect(blockedRes.status).toBe(403);
    const blockedJson = await blockedRes.json();
    expect(blockedJson.code).toBe('RESULT_EDIT_PASSCODE_REQUIRED');
    expect(mockDbState.rpcCalls).toHaveLength(0);

    const authEditReq = new NextRequest('http://localhost/api/v1/admin/matches/winners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tournamentId: TOURNAMENT_ID,
        matchId: MATCH_ID,
        editPasscode: '922915',
        winners: [
          {
            rank: 1,
            seatNumber: 1,
            kills: 0,
            userId: PLAYER_ID,
            playerIgn: 'TR AMAR',
            playerUid: '6941171059',
            tokens: 25,
            tokenCurrency: 'A',
          },
        ],
      }),
    });
    const okEditRes = await postWinners(authEditReq);
    expect(okEditRes.status).toBe(200);
    expect(mockDbState.rpcCalls).toHaveLength(1);
    expect(mockDbState.rpcCalls[0].args.p_tokens).toBe(6);
  });

  it('keeps expected UI updates across cards, rules toggle, seats, player inspector, and 2-part admin workspace', () => {
    const cardSrc = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/tournament-card.tsx'),
      'utf8'
    );
    expect(cardSrc).toContain("'Join Match'");
    expect(cardSrc).not.toContain('Pick Seat & Join');

    const rulesSrc = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/tournament-rules-toggle.tsx'),
      'utf8'
    );
    expect(rulesSrc).toContain('px-3.5 py-2.5');
    expect(rulesSrc).toContain('text-[11px]');

    const seatSrc = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/match-room-seat-grid.tsx'),
      'utf8'
    );
    expect(seatSrc).toContain('Lv.{occupied.player_level}');
    expect(seatSrc).toContain('UID: {occupied.player_uid}');

    const playerSrc = readFileSync(
      resolve(process.cwd(), 'src/components/admin/player-manager.tsx'),
      'utf8'
    );
    expect(playerSrc).toContain('whitespace-nowrap');

    const managerSrc = readFileSync(
      resolve(process.cwd(), 'src/components/admin/tournament-manager.tsx'),
      'utf8'
    );
    expect(managerSrc).toContain('id="create-tournament-panel"');
    expect(managerSrc).toContain('id="created-tournaments-panel"');
    expect(managerSrc).toContain('xl:grid-cols-12');
  });

  it('preserves 100% of admin routes across rearranged sidebar and overview workspace', () => {
    const sidebarSrc = readFileSync(
      resolve(process.cwd(), 'src/components/admin/admin-sidebar-nav.tsx'),
      'utf8'
    );
    const overviewSrc = readFileSync(
      resolve(process.cwd(), 'src/app/[locale]/admin/page.tsx'),
      'utf8'
    );
    const requiredRoutes = [
      '/admin',
      '/admin/tournaments',
      '/admin/matches',
      '/admin/registrations',
      '/admin/results',
      '/admin/players',
      '/admin/disputes',
      '/admin/support',
      '/admin/staff',
      '/admin/media',
      '/admin/payments',
      '/admin/payouts',
      '/admin/tokens',
      '/admin/ledger',
      '/admin/controls',
      '/admin/notifications',
      '/admin/announcements',
      '/admin/cms',
      '/admin/logs',
    ];
    for (const route of requiredRoutes) {
      expect(sidebarSrc).toContain(`'${route}'`);
    }
    for (const route of [
      '/admin/tournaments',
      '/admin/matches',
      '/admin/registrations',
      '/admin/players',
      '/admin/payments',
      '/admin/controls',
      '/admin/cms',
    ]) {
      expect(overviewSrc).toContain(route);
    }
  });
});
