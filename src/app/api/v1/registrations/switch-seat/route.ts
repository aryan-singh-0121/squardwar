/**
 * File: src/app/api/v1/registrations/switch-seat/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/registrations/switch-seat requests.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Distributed rate limiting & Cloudflare D1 tracking, Player freeze, account pause & withdrawal pause toggles.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: profiles | RPCs: switch_tournament_room_seat.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { switchRoomSeatSchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { getAdminAssignedRoomSeats } from '@/features/tournaments/room-seats';
import { getUserAdminControl } from '@/features/admin/user-controls';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized — please sign in first' }, { status: 401 });

  const parsed = switchRoomSeatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid seat selection' },
      { status: 400 }
    );
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('switch_seat', `${user.id}:${ip}`);

  const [{ data: profileRow }, userCtrl, rl, adminAssigned] = await Promise.all([
    supabase.from('profiles').select('account_status').eq('id', user.id).maybeSingle(),
    getUserAdminControl(user.id),
    checkSharedRateLimit(rlKey, 15, 60_000),
    getAdminAssignedRoomSeats(parsed.data.tournamentId),
  ]);

  if (profileRow && profileRow.account_status !== 'active') {
    return NextResponse.json(
      { error: `Account is ${profileRow.account_status}. Seat changes are disabled.` },
      { status: 403 }
    );
  }
  if (userCtrl.is_frozen || userCtrl.is_paused) {
    return NextResponse.json(
      {
        error: userCtrl.is_frozen
          ? `Account is frozen by Admin${userCtrl.freeze_reason ? `: ${userCtrl.freeze_reason}` : ''}.`
          : 'Your account is temporarily paused by Admin.',
      },
      { status: 403 }
    );
  }
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many seat switch attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }
  if (adminAssigned.some((s) => s.seat_number === parsed.data.seatNumber)) {
    return NextResponse.json(
      { error: `Seat #${parsed.data.seatNumber} is already filled. Choose an empty seat.` },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('switch_tournament_room_seat', {
    p_tournament_id: parsed.data.tournamentId,
    p_target_seat_number: parsed.data.seatNumber,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);

  return NextResponse.json(
    {
      registration: data,
      seatNumber: parsed.data.seatNumber,
      message: `Switched to Seat #${parsed.data.seatNumber} cleanly!`,
    },
    { status: 200 }
  );
}
