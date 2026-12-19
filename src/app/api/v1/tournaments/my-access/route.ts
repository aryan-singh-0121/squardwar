import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/utilities/upload-security';
import { getPlayerTournamentRoomAccess } from '@/features/tournaments/room-access';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const tournamentId = request.nextUrl.searchParams.get('tournamentId') ?? '';
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { isSignedIn: false, userId: null, profile: null, roomAccess: null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const user = await getFastAuthUser(supabase);
  if (!user) {
    return NextResponse.json(
      { isSignedIn: false, userId: null, profile: null, roomAccess: null },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const db = createServiceRoleSupabaseClient() ?? supabase;

  const [{ data: profile }, { data: matches }] = await Promise.all([
    supabase
      .from('profiles')
      .select('freefire_uid, game_nickname, ff_level')
      .eq('id', user.id)
      .maybeSingle(),
    db
      .from('matches')
      .select('id, match_number, status, scheduled_at, room_release_at')
      .eq('tournament_id', tournamentId)
      .order('match_number', { ascending: true }),
  ]);

  const roomAccess = await getPlayerTournamentRoomAccess({
    tournamentId,
    userId: user.id,
    matches: (matches ?? []) as Array<{
      id: string;
      match_number: number;
      status: string;
      scheduled_at: string;
      room_release_at: string;
    }>,
  });

  return NextResponse.json(
    {
      isSignedIn: true,
      userId: user.id,
      profile: {
        freefireUid: profile?.freefire_uid ?? '',
        gameNickname: profile?.game_nickname ?? '',
        ffLevel: typeof profile?.ff_level === 'number' ? profile.ff_level : null,
      },
      roomAccess,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    }
  );
}
