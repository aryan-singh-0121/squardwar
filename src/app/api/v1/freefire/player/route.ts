/**
 * File: src/app/api/v1/freefire/player/route.ts
 * Kya Kam Hai (Job): Backend API route (GET) handling /api/v1/freefire/player requests.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET.
 * Tables: profiles.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { signFreeFireVerificationToken } from '@/lib/utilities/token-security';
import {
  isValidFreeFireUid,
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
  sanitizeFreeFireUid,
} from '@/lib/freefire/freefire-api';
import {
  clampFreeFireLevel,
  findExistingFreeFireUidOwner,
  getFreeFireUidChangeWindow,
  lockVerifiedFreeFireUidOnProfile,
  normalizeFreeFireNickname,
} from '@/lib/freefire/profile-lock';
import { getUserAdminControl } from '@/features/admin/user-controls';

export async function GET(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const user = await getFastAuthUser(supabase);
  if (!user) {
    return NextResponse.json({ error: 'Sign in required to look up Free Fire UIDs.' }, { status: 401 });
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('ff_player_lookup', `${user.id}:${ip}`);
  const rl = await checkSharedRateLimit(rlKey, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many UID lookups. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const uid = sanitizeFreeFireUid(request.nextUrl.searchParams.get('uid'));
  const region = normalizeFreeFireRegion(request.nextUrl.searchParams.get('region'));
  const intent = request.nextUrl.searchParams.get('intent')?.trim().toLowerCase() ?? '';
  const isProfileChangeIntent = intent === 'profile_change';

  if (!isValidFreeFireUid(uid)) {
    return NextResponse.json(
      { error: 'Valid 8-15 digit Free Fire UID is required.' },
      { status: 400 }
    );
  }

  // Step 1: Check caller's own profile FIRST — if 1 UID is already bound, enforce lock unless Profile Edit requested a verified weekly change
  const { data: ownProfile } = await supabase
    .from('profiles')
    .select('username, game_nickname, freefire_uid, ff_level, ff_uid_updated_at, account_status')
    .eq('id', user.id)
    .maybeSingle();

  const savedUid = typeof ownProfile?.freefire_uid === 'string' ? ownProfile.freefire_uid.trim() : '';
  if (ownProfile && (!savedUid || isProfileChangeIntent) && ownProfile.account_status && ownProfile.account_status !== 'active') {
    return NextResponse.json(
      { error: `Account is ${ownProfile.account_status}. UID verification is disabled.` },
      { status: 403 }
    );
  }
  if (!savedUid || isProfileChangeIntent) {
    const userCtrl = await getUserAdminControl(user.id);
    if (userCtrl.is_frozen || userCtrl.is_paused) {
      return NextResponse.json(
        {
          error: userCtrl.is_frozen
            ? 'Your account is frozen by Admin. UID verification is disabled.'
            : 'Your account is temporarily paused by Admin. UID verification is disabled.',
        },
        { status: 403 }
      );
    }
  }
  const uidChangeWindow = getFreeFireUidChangeWindow(
    typeof ownProfile?.ff_uid_updated_at === 'string' ? ownProfile.ff_uid_updated_at : null,
    savedUid
  );
  if (ownProfile && savedUid) {
    const isBannedAccount = ownProfile.account_status === 'banned';
    if (savedUid !== uid && !isProfileChangeIntent) {
      return NextResponse.json(
        {
          error: `Your account already has permanent Free Fire UID ${savedUid} locked. Only 1 UID is allowed per account (change in Profile Edit once every 7 days).`,
          code: 'UID_ALREADY_LOCKED',
          lockedUid: savedUid,
          lockedNickname: ownProfile.game_nickname?.trim() || ownProfile.username || null,
          lockedLevel: clampFreeFireLevel(ownProfile.ff_level),
          uidLocked: true,
        },
        { status: 403 }
      );
    }

    if (savedUid !== uid && isProfileChangeIntent) {
      if (!uidChangeWindow.canChange) {
        return NextResponse.json(
          {
            error: `Free Fire UID can only be changed once every 7 days. Next change allowed in ${uidChangeWindow.remainingLabel}.`,
            code: 'UID_CHANGE_COOLDOWN',
            lockedUid: savedUid,
            lockedNickname: ownProfile.game_nickname?.trim() || ownProfile.username || null,
            lockedLevel: clampFreeFireLevel(ownProfile.ff_level),
            nextChangeAt: uidChangeWindow.nextChangeAt,
            remainingMs: uidChangeWindow.remainingMs,
            remainingLabel: uidChangeWindow.remainingLabel,
            uidLocked: true,
          },
          { status: 403 }
        );
      }
    }

    if (savedUid === uid) {
      let nickname = normalizeFreeFireNickname(ownProfile.game_nickname);
      let level = clampFreeFireLevel(ownProfile.ff_level);

      // One-time backfill ONLY if this account locked a UID before IGN/level were saved
      if ((!nickname || level === null) && !isBannedAccount) {
        const backfill = await lookupFreeFirePlayer(savedUid, region);
        if (backfill.found && !backfill.isBanned) {
          const nextNick = normalizeFreeFireNickname(backfill.nickname) || nickname;
          const nextLevel = clampFreeFireLevel(backfill.level) ?? level;
          const patch: Record<string, unknown> = {};
          if (!ownProfile.game_nickname?.trim() && nextNick.length >= 2) {
            patch.game_nickname = nextNick;
            nickname = nextNick;
          }
          if (ownProfile.ff_level === null && nextLevel !== null) {
            patch.ff_level = nextLevel;
            level = nextLevel;
          }
          if (Object.keys(patch).length > 0) {
            await supabase.from('profiles').update(patch).eq('id', user.id);
          }
        }
      }

      const fallbackName = nickname || normalizeFreeFireNickname(ownProfile.username);
      const verificationToken =
        !isBannedAccount && fallbackName
          ? signFreeFireVerificationToken({
              userId: user.id,
              uid: savedUid,
              region,
              nickname: fallbackName,
              level,
            })
          : undefined;

      return NextResponse.json(
        {
          found: true,
          uid: savedUid,
          region,
          nickname: fallbackName,
          level,
          likes: null,
          brRank: null,
          csRank: null,
          guildName: null,
          releaseVersion: null,
          avatarId: null,
          bannerId: null,
          headPic: null,
          banStatus: isBannedAccount ? 'Banned on Squad War' : 'Verified & Locked',
          isBanned: isBannedAccount,
          source: 'squad_war_registry' as const,
          apiConfigured: true,
          uidLocked: true,
          alreadyLocked: true,
          verificationToken,
          message: isProfileChangeIntent
            ? 'This is your current Free Fire UID. Enter a different 8–15 digit UID to change it.'
            : 'Using your permanently locked Free Fire UID.',
        },
        { headers: { 'Cache-Control': 'private, max-age=300' } }
      );
    }
  }

  // Step 2: Reject UIDs already locked by another account BEFORE calling external API (saves quota)
  const serviceDb = !process.env.VITEST ? createServiceRoleSupabaseClient() : null;
  const uniquenessClient = serviceDb ?? supabase;
  const duplicateOwner = await findExistingFreeFireUidOwner(uniquenessClient, uid, user.id);
  if (duplicateOwner) {
    return NextResponse.json(
      {
        error: 'This Free Fire UID is already locked to another Squad War account.',
        code: 'UID_ALREADY_IN_USE',
      },
      { status: 409 }
    );
  }

  // Step 3: Call external Free Fire API once, and immediately lock verified UID onto this 1 account
  const result = await lookupFreeFirePlayer(uid, region);

  if (result.found && result.isBanned) {
    return NextResponse.json(
      {
        ...result,
        uidLocked: false,
        message: 'This Free Fire UID is flagged as banned and cannot be linked.',
      },
      { status: 200, headers: { 'Cache-Control': 'private, max-age=60' } }
    );
  }

  if (result.found && !result.isBanned && result.nickname) {
    const verifiedNick = normalizeFreeFireNickname(result.nickname);
    const verifiedLevel = clampFreeFireLevel(result.level);
    const verificationToken = signFreeFireVerificationToken({
      userId: user.id,
      uid,
      region,
      nickname: verifiedNick,
      level: verifiedLevel,
    });

    if (isProfileChangeIntent && savedUid && savedUid !== uid) {
      return NextResponse.json(
        {
          ...result,
          uid,
          nickname: verifiedNick,
          level: verifiedLevel,
          uidLocked: false,
          pendingProfileChange: true,
          verificationToken,
          message: `Verified UID ${uid} (${verifiedNick}${verifiedLevel ? ` • Lv.${verifiedLevel}` : ''}). Click Save to apply change (1x per 7 days).`,
        },
        { headers: { 'Cache-Control': 'private, max-age=60' } }
      );
    }

    const lockRes = await lockVerifiedFreeFireUidOnProfile({
      supabase,
      userId: user.id,
      uid,
      nickname: verifiedNick,
      level: verifiedLevel,
    });

    if (!lockRes.locked) {
      if (lockRes.status === 409) {
        return NextResponse.json(
          { error: lockRes.error, code: lockRes.code },
          { status: 409 }
        );
      }
      if (lockRes.status === 403) {
        return NextResponse.json(
          { error: lockRes.error, code: lockRes.code },
          { status: 403 }
        );
      }
    }

    const lockedNick = lockRes.locked ? lockRes.nickname : verifiedNick;
    const lockedLevel = lockRes.locked ? lockRes.level : verifiedLevel;
    const finalToken = lockRes.locked
      ? signFreeFireVerificationToken({
          userId: user.id,
          uid,
          region,
          nickname: lockedNick,
          level: lockedLevel,
        })
      : verificationToken;

    return NextResponse.json(
      {
        ...result,
        uid,
        nickname: lockedNick,
        level: lockedLevel,
        uidLocked: lockRes.locked,
        verificationToken: finalToken,
        message: lockRes.locked
          ? `Verified & permanently locked UID ${uid} (${lockedNick}) to your account.`
          : result.message,
      },
      { headers: { 'Cache-Control': 'private, max-age=60' } }
    );
  }

  return NextResponse.json(
    { ...result, uidLocked: false },
    { headers: { 'Cache-Control': 'private, max-age=60' } }
  );
}
