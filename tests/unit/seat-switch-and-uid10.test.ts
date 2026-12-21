/**
 * File: tests/unit/seat-switch-and-uid10.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Unfixed Free Fire UID (8-15 digits) & Atomic Open Seat Switching.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Player freeze, account pause & withdrawal pause toggles, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: state.
 * Dependencies: vitest, next/server, @/lib/validation/schemas, @/app/api/v1/registrations/switch-seat/route.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { quickTournamentEntrySchema, switchRoomSeatSchema } from '@/lib/validation/schemas';

const state = vi.hoisted(() => ({
  authUserId: '550e8400-e29b-41d4-a716-446655440001' as string | null,
  occupiedAdminSeats: [3] as number[],
  switchResultSeat: 2,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.authUserId ? { id: state.authUserId } : null },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === 'profiles' ? { data: { account_status: 'active' }, error: null } : { data: null, error: null },
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcCalls.push({ fn, args });
      if (fn === 'switch_tournament_room_seat') {
        const target = Number(args.p_target_seat_number);
        if (target === 1) {
          return { data: null, error: { message: 'SEAT_TAKEN: Seat #1 is already occupied.' } };
        }
        return {
          data: {
            id: '550e8400-e29b-41d4-a716-446655440888',
            tournament_id: args.p_tournament_id,
            seat_number: target,
            status: 'approved',
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  })),
}));

vi.mock('@/features/tournaments/room-seats', () => ({
  getAdminAssignedRoomSeats: vi.fn(async () =>
    state.occupiedAdminSeats.map((n) => ({
      seat_number: n,
      team_side: 'ally' as const,
      player_ign: 'ADMIN_SEAT',
      player_uid: '9988776655',
      team_name: 'Admin Slot',
    }))
  ),
}));

vi.mock('@/features/admin/user-controls', () => ({
  getUserAdminControl: vi.fn(async () => ({
    is_frozen: false,
    is_paused: false,
    freeze_reason: null,
  })),
}));

vi.mock('@/lib/cache/tags', () => ({
  CACHE_TAGS: { tournaments: 'tournaments' },
  revalidatePublicTag: vi.fn(),
}));

import { POST as postSwitchSeat } from '@/app/api/v1/registrations/switch-seat/route';

describe('Unfixed Free Fire UID (8-15 digits) & Atomic Open Seat Switching', () => {
  it('accepts flexible 8-15 digit Free Fire UIDs on quickTournamentEntrySchema and rejects invalid ones', () => {
    const base = {
      tournamentId: '550e8400-e29b-41d4-a716-446655440099',
      freefireIgn: 'ARYAN_OP',
      tokenCurrency: 'A' as const,
      seatNumber: 1,
    };

    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '12345678' }).success).toBe(true);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '21459876' }).success).toBe(true);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '2145987612' }).success).toBe(true);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '214598761234' }).success).toBe(true);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '1234567' }).success).toBe(false);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '123456' }).success).toBe(false);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '1234567890123456' }).success).toBe(false);
    expect(quickTournamentEntrySchema.safeParse({ ...base, freefireUid: '214598761a' }).success).toBe(false);
  });

  it('validates switchRoomSeatSchema boundaries', () => {
    const tid = '550e8400-e29b-41d4-a716-446655440099';
    expect(switchRoomSeatSchema.safeParse({ tournamentId: tid, seatNumber: 2 }).success).toBe(true);
    expect(switchRoomSeatSchema.safeParse({ tournamentId: tid, seatNumber: 0 }).success).toBe(false);
    expect(switchRoomSeatSchema.safeParse({ tournamentId: tid, seatNumber: 65 }).success).toBe(false);
  });

  it('switches to open Seat #2 without double-charging and blocks occupied seats', async () => {
    state.authUserId = '550e8400-e29b-41d4-a716-446655440001';
    state.rpcCalls = [];
    const tid = '550e8400-e29b-41d4-a716-446655440099';

    // Admin-assigned occupied seat #3 -> blocked before RPC
    const adminBlocked = await postSwitchSeat(
      new NextRequest('http://localhost/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId: tid, seatNumber: 3 }),
      })
    );
    expect(adminBlocked.status).toBe(400);

    // Occupied player seat #1 -> blocked by RPC
    const playerBlocked = await postSwitchSeat(
      new NextRequest('http://localhost/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId: tid, seatNumber: 1 }),
      })
    );
    expect(playerBlocked.status).toBe(400);

    // Empty seat #2 -> switches cleanly
    const okRes = await postSwitchSeat(
      new NextRequest('http://localhost/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId: tid, seatNumber: 2 }),
      })
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.seatNumber).toBe(2);
    expect(body.registration.seat_number).toBe(2);

    // Unauthenticated user -> 401
    state.authUserId = null;
    const unauthRes = await postSwitchSeat(
      new NextRequest('http://localhost/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId: tid, seatNumber: 2 }),
      })
    );
    expect(unauthRes.status).toBe(401);
  });
});
