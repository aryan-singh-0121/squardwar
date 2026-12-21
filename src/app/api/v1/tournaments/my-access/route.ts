/**
 * File: src/app/api/v1/tournaments/my-access/route.ts
 * Kya Kam Hai (Job): Backend API route (GET) handling /api/v1/tournaments/my-access requests.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, GET.
 * Tables: profiles, token_wallets.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { isUuid } from '@/lib/utilities/upload-security';
import {
  getCachedTournamentMatchesForAccess,
  getPlayerTournamentRoomAccess,
} from '@/features/tournaments/room-access';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const tournamentId = request.nextUrl.searchParams.get('tournamentId') ?? '';
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { isSignedIn: false, userId: null, profile: null, walletBalance: null, roomAccess: null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const user = await getFastAuthUser(supabase);
  if (!user) {
    return NextResponse.json(
      { isSignedIn: false, userId: null, profile: null, walletBalance: null, roomAccess: null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const [{ data: profile }, { data: wallet }, roomAccess] = await Promise.all([
    supabase
      .from('profiles')
      .select('freefire_uid, game_nickname, ff_level')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('token_wallets')
      .select('balance, ar_balance')
      .eq('user_id', user.id)
      .maybeSingle(),
    getCachedTournamentMatchesForAccess(tournamentId).then((matches) =>
      getPlayerTournamentRoomAccess({
        tournamentId,
        userId: user.id,
        matches,
      })
    ),
  ]);

  return NextResponse.json(
    {
      isSignedIn: true,
      userId: user.id,
      profile: {
        freefireUid: profile?.freefire_uid ?? '',
        gameNickname: profile?.game_nickname ?? '',
        ffLevel: typeof profile?.ff_level === 'number' ? profile.ff_level : null,
      },
      walletBalance: wallet
        ? {
            aBalance: Math.max(0, Number(wallet.balance ?? 0)),
            arBalance: Math.max(0, Number(wallet.ar_balance ?? 0)),
          }
        : null,
      roomAccess,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    }
  );
}
