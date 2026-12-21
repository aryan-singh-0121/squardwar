/**
 * File: src/app/api/v1/admin/matches/seats/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST/DELETE) handling /api/v1/admin/matches/seats requests.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST, DELETE.
 * RPCs: get_tournament_room_seats.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import {
  getAdminAssignedRoomSeats,
  mergeRoomSeats,
  removeAdminAssignedRoomSeat,
} from '@/features/tournaments/room-seats';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { isUuid } from '@/lib/utilities/upload-security';

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId');
  if (!tournamentId || !isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId UUID is required' }, { status: 400 });
  }

  const client = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [{ data: seatRows }, adminSeats] = await Promise.all([
    client.rpc('get_tournament_room_seats', { p_tournament_id: tournamentId }),
    getAdminAssignedRoomSeats(tournamentId),
  ]);

  const merged = mergeRoomSeats((seatRows ?? []) as RoomSeatEntry[], adminSeats);
  return NextResponse.json({
    roomSeats: merged,
    adminSeats,
  });
}

export async function POST() {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  return NextResponse.json(
    {
      error:
        'Manual Admin UID assignment is disabled. Players enter their own 8–15 digit Free Fire UID and pick their seat when joining the match.',
    },
    { status: 403 }
  );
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
