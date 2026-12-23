/**
 * File: src/app/api/v1/profile/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/PATCH) handling /api/v1/profile requests.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, MFA / AAL2 step-up enforcement.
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
import { checkSensitiveOperationAal2 } from '@/lib/auth/mfa';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';
import {
  lookupFreeFirePlayer,
  normalizeFreeFireRegion,
} from '@/lib/freefire/freefire-api';
import {
  clampFreeFireLevel,
  findExistingFreeFireUidOwner,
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

  const aalCheck = await checkSensitiveOperationAal2(supabase, user.id);
  if (!aalCheck.allowed) {
    return NextResponse.json({ error: aalCheck.message, code: aalCheck.code }, { status: aalCheck.code ? 403 : 403 });
  }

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
    .select('username, full_name, freefire_uid, game_nickname, ff_level, identity_verified, identity_locked')
    .eq('id', user.id)
    .single();

  if (existingErr || !existingProfile) {
    return NextResponse.json({ error: existingErr?.message ?? 'Profile not found' }, { status: 404 });
  }

  const savedUid = existingProfile.freefire_uid?.trim() ?? '';
  const savedNick = existingProfile.game_nickname?.trim() ?? '';
  const savedLevel = clampFreeFireLevel(existingProfile.ff_level);

  // One-time permanent Free Fire UID, FF Username & Level binding per account
  if (savedUid) {
    const uidMutation =
      parsed.data.freefire_uid !== savedUid ||
      (Boolean(savedNick) &&
        Boolean(parsed.data.game_nickname?.trim()) &&
        parsed.data.game_nickname.trim() !== savedNick) ||
      (savedLevel !== null &&
        typeof parsed.data.ff_level === 'number' &&
        parsed.data.ff_level !== savedLevel);
    if (uidMutation) {
      return NextResponse.json(
        {
          error: 'Your Free Fire UID, in-game name & level are permanently fixed to this account and cannot be changed.',
          code: 'UID_ALREADY_LOCKED',
        },
        { status: 403 }
      );
    }
  }

  if (existingProfile.identity_locked) {
    const lockedMutation =
      parsed.data.username !== existingProfile.username ||
      (Boolean(existingProfile.full_name?.trim()) && parsed.data.full_name !== existingProfile.full_name) ||
      (Boolean(savedUid) && parsed.data.freefire_uid !== savedUid) ||
      (Boolean(savedNick) &&
        Boolean(parsed.data.game_nickname?.trim()) &&
        parsed.data.game_nickname.trim() !== savedNick);

    if (lockedMutation) {
      return NextResponse.json(
        {
          error: 'Your profile is OTP-verified and permanently fixed. No further data changes are allowed.',
          code: 'PROFILE_LOCKED',
        },
        { status: 403 }
      );
    }
  }

  let resolvedNickname = savedNick || parsed.data.game_nickname.trim();
  let resolvedLevel: number | null = clampFreeFireLevel(
    typeof existingProfile.ff_level === 'number'
      ? existingProfile.ff_level
      : parsed.data.ff_level ?? null
  );
  let verifiedFromApi = false;

  if (!savedUid) {
    const serviceDb = process.env.VITEST ? null : createServiceRoleSupabaseClient();
    const uniquenessClient = serviceDb ?? supabase;
    const duplicateOwner = await findExistingFreeFireUidOwner(
      uniquenessClient,
      parsed.data.freefire_uid,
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
          uid: parsed.data.freefire_uid,
          region,
        })
      : null;

    if (verifiedToken) {
      verifiedFromApi = true;
      if (verifiedToken.nickname.trim()) {
        resolvedNickname = normalizeFreeFireNickname(verifiedToken.nickname);
      }
      const tokenLevel = clampFreeFireLevel(verifiedToken.level);
      if (tokenLevel !== null) {
        resolvedLevel = tokenLevel;
      }
    } else {
      const lookupRes = await lookupFreeFirePlayer(parsed.data.freefire_uid, region);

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
        const apiLevel = clampFreeFireLevel(lookupRes.level);
        if (apiLevel !== null) {
          resolvedLevel = apiLevel;
        }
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

  const updatePayload: Record<string, unknown> = {
    username: existingProfile.identity_locked ? existingProfile.username : parsed.data.username,
    full_name:
      existingProfile.identity_locked && existingProfile.full_name?.trim()
        ? existingProfile.full_name
        : parsed.data.full_name,
    preferred_language: parsed.data.preferred_language,
  };

  if (!savedUid) {
    updatePayload.freefire_uid = parsed.data.freefire_uid;
    updatePayload.game_nickname = resolvedNickname;
    if (resolvedLevel !== null) {
      updatePayload.ff_level = resolvedLevel;
    }
  } else if (existingProfile.ff_level === null && resolvedLevel !== null) {
    updatePayload.ff_level = resolvedLevel;
  }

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
  revalidatePublicTag(userSessionTag(user.id));
  return NextResponse.json({ profile: data, verifiedFromApi });
}
