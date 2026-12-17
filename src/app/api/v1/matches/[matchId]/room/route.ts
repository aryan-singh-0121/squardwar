import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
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

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('room_reveal', `${auth.user.id}:${ip}:${matchId}`);
  const rl = await checkSharedRateLimit(rlKey, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { data, error } = await supabase.rpc('get_match_room_credentials', {
    p_match_id: matchId,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 403, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json(
      { error: 'Room credentials unavailable' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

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
