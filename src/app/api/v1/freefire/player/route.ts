import { NextResponse, type NextRequest } from 'next/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  isValidFreeFireUid,
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
  sanitizeFreeFireUid,
} from '@/lib/freefire/freefire-api';

export async function GET(request: NextRequest) {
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
    const db = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
    if (db) {
      const { data: localProfile } = await db
        .from('profiles')
        .select('username, game_nickname, freefire_uid, account_status')
        .eq('freefire_uid', uid)
        .limit(1)
        .maybeSingle();

      if (localProfile) {
        return NextResponse.json(
          {
            ...result,
            found: true,
            nickname: localProfile.game_nickname || localProfile.username,
            banStatus:
              localProfile.account_status === 'banned'
                ? 'Banned on Squad War'
                : 'Verified in Squad War Registry',
            isBanned: localProfile.account_status === 'banned',
            source: 'squad_war_registry' as const,
            message: 'Matched registered Squad War player UID.',
          },
          { headers: { 'Cache-Control': 'private, max-age=60' } }
        );
      }
    }
  }

  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'private, max-age=60' },
  });
}
