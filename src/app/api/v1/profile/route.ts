/**
 * File: src/app/api/v1/profile/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/PATCH) handling /api/v1/profile requests.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, weekly verified UID change.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, PATCH.
 * Tables: profiles.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { profileUpdateSchema } from '@/lib/validation/schemas';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';
import {
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
} from '@/lib/freefire/freefire-api';
import {
  clampFreeFireLevel,
  FF_UID_CHANGE_COOLDOWN_DAYS,
  findExistingFreeFireUidOwner,
  getFreeFireUidChangeWindow,
  normalizeFreeFireNickname,
} from '@/lib/freefire/profile-lock';
import { verifyFreeFireVerificationToken } from '@/lib/utilities/token-security';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  revalidatePublicTag(userSessionTag(user.id));
  return NextResponse.json({ profile: data });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (body && ('email' in body || 'phone' in body)) {
    return NextResponse.json(
      { error: 'Gmail and phone number cannot be changed from player profile settings.', code: 'CONTACT_LOCKED' },
      { status: 403 }
    );
  }

  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile' }, { status: 400 });
  }

  const { data: existingProfile, error: existingErr } = await supabase
    .from('profiles')
    .select('username, full_name, preferred_language, freefire_uid, game_nickname, ff_level, ff_uid_updated_at, ff_uid_change_count, account_status, identity_verified, identity_locked')
    .eq('id', user.id)
    .single();

  if (existingErr || !existingProfile) {
    return NextResponse.json({ error: existingErr?.message ?? 'Profile not found' }, { status: 404 });
  }

  if (existingProfile.account_status && existingProfile.account_status !== 'active') {
    return NextResponse.json(
      { error: `Account is ${existingProfile.account_status}. Profile changes are disabled.` },
      { status: 403 }
    );
  }

  const savedUid = existingProfile.freefire_uid?.trim() ?? '';
  const savedNick = existingProfile.game_nickname?.trim() ?? '';
  const savedLevel = clampFreeFireLevel(existingProfile.ff_level);
  const requestedUid = parsed.data.freefire_uid.trim();
  const isInitialUidBind = !savedUid;
  const isChangingUid = Boolean(savedUid) && requestedUid !== savedUid;

  // Same-UID IGN or Level spoofing is always blocked (IGN & level always come from verified UID lookup)
  if (savedUid && !isChangingUid) {
    const ignOrLevelMutation =
      (Boolean(savedNick) &&
        Boolean(parsed.data.game_nickname?.trim()) &&
        parsed.data.game_nickname.trim() !== savedNick) ||
      (savedLevel !== null &&
        typeof parsed.data.ff_level === 'number' &&
        parsed.data.ff_level !== savedLevel);
    if (ignOrLevelMutation) {
      return NextResponse.json(
        {
          error: 'Free Fire in-game name & level match your verified UID and cannot be edited manually.',
          code: 'UID_ALREADY_LOCKED',
        },
        { status: 403 }
      );
    }
  }

  if (existingProfile.identity_locked) {
    const lockedMutation =
      parsed.data.username !== existingProfile.username ||
      (Boolean(existingProfile.full_name?.trim()) && parsed.data.full_name !== existingProfile.full_name);

    if (lockedMutation) {
      return NextResponse.json(
        {
          error: 'Your profile is OTP-verified and permanently fixed. Only verified Free Fire UID updates are allowed once every 7 days.',
          code: 'PROFILE_LOCKED',
        },
        { status: 403 }
      );
    }
  }

  if (isChangingUid) {
    const uidWindow = getFreeFireUidChangeWindow(existingProfile.ff_uid_updated_at, savedUid);
    if (!uidWindow.canChange) {
      return NextResponse.json(
        {
          error: `Free Fire UID can only be changed once every 7 days. Next change allowed in ${uidWindow.remainingLabel}.`,
          code: 'UID_CHANGE_COOLDOWN',
          nextChangeAt: uidWindow.nextChangeAt,
          remainingMs: uidWindow.remainingMs,
          remainingLabel: uidWindow.remainingLabel,
        },
        { status: 403 }
      );
    }
  }

  let resolvedNickname = isChangingUid ? '' : (savedNick || parsed.data.game_nickname.trim());
  let resolvedLevel: number | null = isChangingUid
    ? null
    : clampFreeFireLevel(
        typeof existingProfile.ff_level === 'number'
          ? existingProfile.ff_level
          : parsed.data.ff_level ?? null
      );
  let verifiedFromApi = false;

  const serviceDb = process.env.VITEST ? null : createServiceRoleSupabaseClient();

  if (isInitialUidBind || isChangingUid) {
    const uniquenessClient = serviceDb ?? supabase;
    const duplicateOwner = await findExistingFreeFireUidOwner(
      uniquenessClient,
      requestedUid,
      user.id
    );

    if (duplicateOwner) {
      return NextResponse.json(
        {
          error: 'This Free Fire UID is already linked to another Squad War account.',
          code: 'UID_ALREADY_IN_USE',
        },
        { status: 409 }
      );
    }

    const region = normalizeFreeFireRegion(parsed.data.freefire_region);
    const verifiedToken = parsed.data.freefire_verification_token
      ? verifyFreeFireVerificationToken(parsed.data.freefire_verification_token, {
          userId: user.id,
          uid: requestedUid,
          region,
        })
      : null;

    if (verifiedToken) {
      verifiedFromApi = true;
      if (verifiedToken.nickname.trim()) {
        resolvedNickname = normalizeFreeFireNickname(verifiedToken.nickname);
      }
      resolvedLevel = clampFreeFireLevel(verifiedToken.level);
    } else {
      const lookupRes = await lookupFreeFirePlayer(requestedUid, region);

      if (lookupRes.found && lookupRes.isBanned) {
        return NextResponse.json(
          {
            error: 'This Free Fire UID is flagged as banned and cannot be linked.',
            code: 'UID_BANNED_IN_FREEFIRE',
          },
          { status: 403 }
        );
      }

      if (lookupRes.found) {
        verifiedFromApi = true;
        if (lookupRes.nickname?.trim()) {
          resolvedNickname = normalizeFreeFireNickname(lookupRes.nickname);
        }
        resolvedLevel = clampFreeFireLevel(lookupRes.level);
      } else if (isChangingUid) {
        const isNotFound = /not found|does not exist/i.test(lookupRes.message ?? '');
        const isUnconfigured = !lookupRes.apiConfigured || lookupRes.source === 'unconfigured';
        return NextResponse.json(
          {
            error: isNotFound
              ? lookupRes.message || 'Free Fire UID was not found. Enter a valid Free Fire UID.'
              : isUnconfigured
                ? 'Free Fire UID verification is required before changing UID.'
                : lookupRes.message || 'Could not verify Free Fire UID right now. Please try again shortly.',
            code: isNotFound ? 'UID_NOT_FOUND' : 'UID_VERIFICATION_UNAVAILABLE',
            retryable: !isNotFound,
          },
          { status: isNotFound ? 400 : 503 }
        );
      } else if (
        !lookupRes.found &&
        lookupRes.apiConfigured &&
        lookupRes.source !== 'unconfigured'
      ) {
        const isNotFound = /not found|does not exist/i.test(lookupRes.message ?? '');
        return NextResponse.json(
          {
            error: isNotFound
              ? lookupRes.message || 'Free Fire UID was not found. Enter a valid Free Fire UID.'
              : lookupRes.message || 'Could not verify Free Fire UID right now. Please try again shortly.',
            code: isNotFound ? 'UID_NOT_FOUND' : 'UID_VERIFICATION_UNAVAILABLE',
            retryable: !isNotFound,
          },
          { status: isNotFound ? 400 : 503 }
        );
      }
    }
  }

  if (!resolvedNickname || resolvedNickname.length < 2) {
    return NextResponse.json(
      {
        error: 'Verify your Free Fire UID or enter your Free Fire In-Game Name (at least 2 characters).',
        code: 'IGN_REQUIRED',
      },
      { status: 400 }
    );
  }

  const nextUsername = existingProfile.identity_locked ? existingProfile.username : parsed.data.username;
  const nextFullName =
    existingProfile.identity_locked && existingProfile.full_name?.trim()
      ? existingProfile.full_name
      : parsed.data.full_name;
  const nextLang = parsed.data.preferred_language;

  const baseFieldsChanged =
    nextUsername !== existingProfile.username ||
    nextFullName !== (existingProfile.full_name ?? '') ||
    nextLang !== (existingProfile.preferred_language ?? 'en');

  const updatePayload: Record<string, unknown> = {
    username: nextUsername,
    full_name: nextFullName,
    preferred_language: nextLang,
  };

  if (isInitialUidBind) {
    updatePayload.freefire_uid = requestedUid;
    updatePayload.game_nickname = resolvedNickname;
    if (resolvedLevel !== null) {
      updatePayload.ff_level = resolvedLevel;
    }
  } else if (isChangingUid && !serviceDb) {
    // Fallback for test mocks / local runs without service role client
    updatePayload.freefire_uid = requestedUid;
    updatePayload.game_nickname = resolvedNickname;
    updatePayload.ff_level = resolvedLevel;
    updatePayload.ff_uid_updated_at = new Date().toISOString();
    updatePayload.ff_uid_change_count =
      (typeof existingProfile.ff_uid_change_count === 'number' ? existingProfile.ff_uid_change_count : 0) + 1;
  } else if (!isChangingUid && existingProfile.ff_level === null && resolvedLevel !== null) {
    updatePayload.ff_level = resolvedLevel;
  }

  let updatedProfile: Record<string, unknown> | null = null;

  if (!isChangingUid || !serviceDb || baseFieldsChanged || isInitialUidBind) {
    const { data, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', user.id)
      .select()
      .single();

    if (error) {
      const msg = error.message ?? 'Profile update failed';
      if (/23505|unique|duplicate/i.test(msg)) {
        return NextResponse.json(
          {
            error: 'This Free Fire UID or username is already linked to another account.',
            code: 'UID_ALREADY_IN_USE',
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    updatedProfile = (data as Record<string, unknown>) ?? null;
  }

  if (isChangingUid && serviceDb) {
    const { data: rpcProfile, error: rpcErr } = await serviceDb.rpc('change_verified_freefire_uid', {
      p_user_id: user.id,
      p_new_uid: requestedUid,
      p_new_nickname: resolvedNickname,
      p_new_level: resolvedLevel,
      p_cooldown_days: FF_UID_CHANGE_COOLDOWN_DAYS,
    });

    if (rpcErr) {
      const msg = rpcErr.message ?? 'Could not update Free Fire UID.';
      if (/UID_CHANGE_COOLDOWN/i.test(msg)) {
        return NextResponse.json({ error: msg, code: 'UID_CHANGE_COOLDOWN' }, { status: 403 });
      }
      if (/UID_ALREADY_IN_USE|23505|unique|duplicate/i.test(msg)) {
        return NextResponse.json(
          {
            error: 'This Free Fire UID is already linked to another Squad War account.',
            code: 'UID_ALREADY_IN_USE',
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const resolvedRpcProfile = Array.isArray(rpcProfile) ? rpcProfile[0] : rpcProfile;
    updatedProfile = (resolvedRpcProfile as Record<string, unknown> | null | undefined) ?? updatedProfile;
  }

  revalidatePublicTag(userSessionTag(user.id));
  return NextResponse.json({
    profile: updatedProfile,
    verifiedFromApi,
    uidChanged: isChangingUid,
  });
}
