import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import {
  getAdminAssignedRoomSeats,
  mergeRoomSeats,
  removeAdminAssignedRoomSeat,
  upsertAdminAssignedRoomSeat,
} from '@/features/tournaments/room-seats';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { isUuid } from '@/lib/utilities/upload-security';

const seatAssignSchema = z.object({
  tournamentId: z.string().uuid(),
  matchId: z.string().uuid().nullable().optional(),
  seatNumber: z.number().int().min(1).max(64),
  teamSide: z.enum(['ally', 'enemy', 'auto']).default('auto'),
  playerIgn: z.string().trim().min(2, 'Enter Free Fire IGN (2-40 chars)').max(40),
  playerUid: z.string().trim().regex(/^[0-9]{6,15}$/, 'Enter valid 6-15 digit Free Fire UID'),
  teamName: z.string().trim().max(48).optional(),
  userId: z.string().uuid().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId');
  if (!tournamentId || !isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId UUID is required' }, { status: 400 });
  }

  const client = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [{ data: seatRows }, adminSeats, { data: profiles }] = await Promise.all([
    client.rpc('get_tournament_room_seats', { p_tournament_id: tournamentId }),
    getAdminAssignedRoomSeats(tournamentId),
    client
      .from('profiles')
      .select('id, username, game_nickname, freefire_uid')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const merged = mergeRoomSeats((seatRows ?? []) as RoomSeatEntry[], adminSeats);
  return NextResponse.json({
    roomSeats: merged,
    adminSeats,
    players: profiles ?? [],
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const body = await request.json().catch(() => null);
  const parsed = seatAssignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid seat assignment payload' },
      { status: 400 }
    );
  }

  const result = await upsertAdminAssignedRoomSeat({
    tournamentId: parsed.data.tournamentId,
    matchId: parsed.data.matchId ?? null,
    seatNumber: parsed.data.seatNumber,
    teamSide: parsed.data.teamSide,
    playerIgn: parsed.data.playerIgn,
    playerUid: parsed.data.playerUid,
    teamName: parsed.data.teamName,
    userId: parsed.data.userId ?? null,
    assignedBy: ctx.adminId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error ?? 'Failed to assign seat UID' }, { status: 400 });
  }

  const client = createServiceRoleSupabaseClient() ?? ctx.client;
  if (client) {
    await client.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'admin_assign_match_seat_uid',
      target_type: 'tournament',
      target_id: parsed.data.tournamentId,
      new_data: {
        seatNumber: parsed.data.seatNumber,
        teamSide: parsed.data.teamSide,
        playerIgn: parsed.data.playerIgn,
        playerUid: parsed.data.playerUid,
      },
    });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ ok: true, adminSeats: result.seats });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId');
  const seatNumber = Number(request.nextUrl.searchParams.get('seatNumber'));
  if (!tournamentId || !isUuid(tournamentId) || !Number.isInteger(seatNumber) || seatNumber < 1) {
    return NextResponse.json({ error: 'Valid tournamentId UUID and seatNumber are required' }, { status: 400 });
  }

  const result = await removeAdminAssignedRoomSeat(tournamentId, seatNumber);
  if (!result.ok) {
    return NextResponse.json({ error: result.error ?? 'Could not clear seat' }, { status: 400 });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ ok: true, adminSeats: result.seats });
}
