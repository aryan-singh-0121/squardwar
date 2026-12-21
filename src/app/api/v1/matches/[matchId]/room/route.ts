/**
 * File: src/app/api/v1/matches/[matchId]/room/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/matches/[matchId]/room requests.
 * Controls Features: Encrypted Custom Room ID & Password reveal, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: matches | RPCs: get_match_room_credentials.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getPlayerTournamentRoomAccess } from '@/features/tournaments/room-access';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { isUuid } from '@/lib/utilities/upload-security';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ matchId: string }> }
) {
  const { matchId } = await context.params;
  if (!isUuid(matchId)) {
    return NextResponse.json({ error: 'Invalid match ID format' }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('room_reveal', `${user.id}:${ip}:${matchId}`);
  const rl = await checkSharedRateLimit(rlKey, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { data, error } = await supabase.rpc('get_match_room_credentials', {
    p_match_id: matchId,
  });

  const row = Array.isArray(data) ? data[0] : data;
  if (!error && row) {
    return NextResponse.json(
      {
        matchId: row.match_id,
        roomId: row.room_id,
        roomPassword: row.room_password,
        releaseAt: row.release_at,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
        },
      }
    );
  }

  // Fallback check via service-role for approved captain/team-member registrations & mirror credentials
  const admin = createServiceRoleSupabaseClient();
  if (admin) {
    const { data: matchRow } = await admin
      .from('matches')
      .select('id, tournament_id, match_number, status, scheduled_at, room_release_at')
      .eq('id', matchId)
      .maybeSingle();

    if (matchRow) {
      const access = await getPlayerTournamentRoomAccess({
        tournamentId: matchRow.tournament_id,
        userId: user.id,
        matches: [matchRow],
      });

      if (access.isJoined && access.roomVisible && access.roomId && access.roomPassword) {
        return NextResponse.json(
          {
            matchId: matchRow.id,
            roomId: access.roomId,
            roomPassword: access.roomPassword,
            releaseAt: access.releaseAt,
          },
          {
            headers: {
              'Cache-Control': 'no-store, no-cache, must-revalidate, private',
              Pragma: 'no-cache',
            },
          }
        );
      }

      if (access.isJoined && !access.roomConfigured) {
        return NextResponse.json(
          { error: 'Room ID & Password have not been set by Admin yet.' },
          { status: 404, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }
  }

  return NextResponse.json(
    { error: error?.message || 'Room credentials are not released yet.' },
    { status: error ? 403 : 404, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}
