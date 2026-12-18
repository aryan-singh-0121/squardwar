import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import {
  isValidFreeFireUid,
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
  sanitizeFreeFireUid,
} from '@/lib/freefire/freefire-api';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Sign in required to look up Free Fire UIDs.' }, { status: 401 });
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('ff_player_lookup', `${auth.user.id}:${ip}`);
  const rl = await checkSharedRateLimit(rlKey, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many UID lookups. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const uid = sanitizeFreeFireUid(request.nextUrl.searchParams.get('uid'));
  const region = normalizeFreeFireRegion(request.nextUrl.searchParams.get('region'));

  if (!isValidFreeFireUid(uid)) {
    return NextResponse.json(
      { error: 'Valid 6-15 digit Free Fire UID is required.' },
      { status: 400 }
    );
  }

  const result = await lookupFreeFirePlayer(uid, region);

  if (!result.found) {
    // Only check the authenticated caller's own saved profile (prevent cross-player PII/ban enumeration)
    const { data: ownProfile } = await supabase
      .from('profiles')
      .select('username, game_nickname, freefire_uid, ff_level, account_status')
      .eq('id', auth.user.id)
      .eq('freefire_uid', uid)
      .maybeSingle();

    if (ownProfile) {
      return NextResponse.json(
        {
          ...result,
          found: true,
          nickname: ownProfile.game_nickname || ownProfile.username,
          level: typeof ownProfile.ff_level === 'number' ? ownProfile.ff_level : result.level,
          banStatus:
            ownProfile.account_status === 'banned'
              ? 'Banned on Squad War'
              : 'Verified in Your Squad War Profile',
          isBanned: ownProfile.account_status === 'banned',
          source: 'squad_war_registry' as const,
          message: 'Matched your saved Squad War player UID.',
        },
        { headers: { 'Cache-Control': 'private, max-age=60' } }
      );
    }
  }

  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'private, max-age=60' },
  });
}
