/**
 * File: src/app/api/v1/registrations/quick-entry/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/registrations/quick-entry requests.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Room seat booking, Team A/B selection & seat switching.
 * Additional Controls: Distributed rate limiting & Cloudflare D1 tracking, MFA / AAL2 step-up enforcement, Player freeze, account pause & withdrawal pause toggles.
 * Exports: POST.
 * Tables: profiles, tournaments | RPCs: submit_quick_tournament_entry.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { evaluateTournamentJoinEligibility } from '@/lib/utilities/cn';
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { quickTournamentEntrySchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { checkSensitiveOperationAal2 } from '@/lib/auth/mfa';
import { CACHE_TAGS, revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';
import { getAdminAssignedRoomSeats } from '@/features/tournaments/room-seats';
import { syncRegistrationTicketAndImmediateRoom } from '@/features/tournaments/room-access';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { lookupFreeFirePlayer, normalizeFreeFireRegion } from '@/lib/freefire/freefire-api';
import {
  clampFreeFireLevel,
  findExistingFreeFireUidOwner,
  lockVerifiedFreeFireUidOnProfile,
  normalizeFreeFireNickname,
} from '@/lib/freefire/profile-lock';
import { verifyFreeFireVerificationToken } from '@/lib/utilities/token-security';
import {
  DIRECT_QR_MATCH_DISABLED_MESSAGE,
  isDirectQrMatchEntryAllowed,
  TOKEN_ENTRY_REQUIRED_CODE,
} from '@/lib/utilities/payment-policy';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized — please sign in first' }, { status: 401 });

  const parsed = quickTournamentEntrySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid entry submission' },
      { status: 400 }
    );
  }

  const cleanUtr = (parsed.data.paymentReference || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!parsed.data.tokenCurrency && (cleanUtr.length > 0 || parsed.data.paymentProofPath)) {
    return NextResponse.json(
      {
        error:
          DIRECT_QR_MATCH_DISABLED_MESSAGE ||
          'Add Tokens in Wallet via UPI QR, then join tournaments directly using Wallet Tokens.',
        code: TOKEN_ENTRY_REQUIRED_CODE,
      },
      { status: 400 }
    );
  }
  if (!parsed.data.tokenCurrency && isDirectQrMatchEntryAllowed() && cleanUtr.length > 0 && cleanUtr.length < 8) {
    return NextResponse.json({ error: DIRECT_QR_MATCH_DISABLED_MESSAGE }, { status: 400 });
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('quick_entry', `${user.id}:${ip}`);

  const [
    { data: profileRow },
    userCtrl,
    rl,
    { data: tourney },
    aalCheck,
    adminAssigned,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('account_status, freefire_uid, game_nickname, ff_level')
      .eq('id', user.id)
      .maybeSingle(),
    getUserAdminControl(user.id),
    checkSharedRateLimit(rlKey, 8, 60_000),
    supabase
      .from('tournaments')
      .select('id, mode, game_mode, custom_team_size, is_team_vs_team, status, start_at, registration_end')
      .eq('id', parsed.data.tournamentId)
      .maybeSingle(),
    parsed.data.tokenCurrency
      ? checkSensitiveOperationAal2(supabase, user.id)
      : Promise.resolve({ allowed: true } as const),
    parsed.data.seatNumber
      ? getAdminAssignedRoomSeats(parsed.data.tournamentId)
      : Promise.resolve([]),
  ]);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many submission attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }
  if (profileRow && profileRow.account_status !== 'active') {
    return NextResponse.json(
      { error: `Account is ${profileRow.account_status}. Match joining is disabled.` },
      { status: 403 }
    );
  }
  if (userCtrl.is_frozen || userCtrl.is_paused) {
    return NextResponse.json(
      {
        error: userCtrl.is_frozen
          ? `Account is frozen by Admin${userCtrl.freeze_reason ? `: ${userCtrl.freeze_reason}` : ''}.`
          : 'Your account is temporarily paused by Admin. Match entry is restricted.',
      },
      { status: 403 }
    );
  }
  if (!aalCheck.allowed) {
    return NextResponse.json({ error: aalCheck.message, code: aalCheck.code }, { status: 403 });
  }

  const joinCheck = evaluateTournamentJoinEligibility(tourney);
  if (!joinCheck.allowed) {
    return NextResponse.json({ error: joinCheck.reason, code: joinCheck.code }, { status: 400 });
  }

  const effectiveTeamSize = Math.max(1, Number(tourney?.custom_team_size ?? 1));
  const isBrTeamSlot =
    (tourney?.game_mode === 'br_rank' || tourney?.game_mode === 'battle_royale') &&
    effectiveTeamSize > 1;
  const requiresFullTeamRoster = Boolean(tourney?.is_team_vs_team || isBrTeamSlot);
  const savedUid = typeof profileRow?.freefire_uid === 'string' ? profileRow.freefire_uid.trim() : '';
  const savedIgn = typeof profileRow?.game_nickname === 'string' ? profileRow.game_nickname.trim() : '';
  const savedLevel = typeof profileRow?.ff_level === 'number' ? profileRow.ff_level : null;

  const resolvedUid = savedUid || parsed.data.freefireUid;
  let resolvedIgn = savedIgn || parsed.data.freefireIgn;
  let resolvedLevel: number | null = savedLevel;

  if (!savedUid) {
    const region = normalizeFreeFireRegion(parsed.data.freefireRegion);
    const verifiedToken = parsed.data.freefireVerificationToken
      ? verifyFreeFireVerificationToken(parsed.data.freefireVerificationToken, {
          userId: user.id,
          uid: resolvedUid,
          region,
        })
      : null;

    const serviceDb = !process.env.VITEST ? createServiceRoleSupabaseClient() : null;
    const uniquenessClient = serviceDb ?? supabase;

    // Check duplicate ownership BEFORE calling external Free Fire API to save API quota
    const duplicateOwner = await findExistingFreeFireUidOwner(
      uniquenessClient,
      resolvedUid,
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

    const lookupRes = verifiedToken
      ? null
      : await lookupFreeFirePlayer(resolvedUid, region);

    if (verifiedToken) {
      if (verifiedToken.nickname.trim()) {
        resolvedIgn = normalizeFreeFireNickname(verifiedToken.nickname);
      }
      const tokenLevel = clampFreeFireLevel(verifiedToken.level);
      if (tokenLevel !== null) {
        resolvedLevel = tokenLevel;
      }
    } else if (lookupRes?.found && lookupRes.isBanned) {
      return NextResponse.json(
        {
          error: 'This Free Fire UID is flagged as banned and cannot be linked.',
          code: 'UID_BANNED_IN_FREEFIRE',
        },
        { status: 403 }
      );
    } else if (lookupRes?.found && lookupRes.nickname) {
      resolvedIgn = normalizeFreeFireNickname(lookupRes.nickname);
      const apiLevel = clampFreeFireLevel(lookupRes.level);
      if (apiLevel !== null) {
        resolvedLevel = apiLevel;
      }

      // Immediately lock verified UID to this account even if match entry later fails on balance/seat race
      const lockRes = await lockVerifiedFreeFireUidOnProfile({
        supabase,
        userId: user.id,
        uid: resolvedUid,
        nickname: resolvedIgn,
        level: resolvedLevel,
      });
      if (!lockRes.locked && lockRes.status === 409) {
        return NextResponse.json(
          { error: lockRes.error, code: lockRes.code },
          { status: 409 }
        );
      }
    } else if (
      lookupRes &&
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

  let rosterInput = parsed.data.rosterPlayers ?? [];
  if (requiresFullTeamRoster && effectiveTeamSize > 1 && rosterInput.length < effectiveTeamSize) {
    return NextResponse.json(
      {
        error: `Enter all ${effectiveTeamSize} player IGNs & 8–15 digit UIDs for this ${effectiveTeamSize}-player team slot (1 player pays entry).`,
      },
      { status: 400 }
    );
  }
  if (rosterInput.length > 0) {
    rosterInput = [
      { ign: resolvedIgn, uid: resolvedUid },
      ...rosterInput.slice(1),
    ];
  }

  const normalizedTeamName =
    parsed.data.teamName?.trim() ||
    (requiresFullTeamRoster ? `${resolvedIgn.trim()}'s Team` : '');

  if (parsed.data.seatNumber && adminAssigned.some((s) => s.seat_number === parsed.data.seatNumber)) {
    return NextResponse.json(
      { error: `Seat #${parsed.data.seatNumber} is already filled in this match room. Choose an open seat.` },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc('submit_quick_tournament_entry', {
    p_tournament_id: parsed.data.tournamentId,
    p_ff_ign: resolvedIgn,
    p_ff_uid: resolvedUid,
    p_payment_reference: cleanUtr || null,
    p_payment_proof_path: parsed.data.paymentProofPath || null,
    p_team_name: normalizedTeamName || null,
    p_token_currency: parsed.data.tokenCurrency ?? null,
    p_idempotency_key: parsed.data.idempotencyKey ?? null,
    p_roster_players: rosterInput,
    p_seat_number: parsed.data.seatNumber ?? null,
    p_ff_level: resolvedLevel,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const regRow = data as { id?: string; team_id?: string; status?: string } | null;
  const syncRes = await syncRegistrationTicketAndImmediateRoom({
    tournamentId: parsed.data.tournamentId,
    userId: user.id,
    registrationId: regRow?.id ?? null,
    teamId: regRow?.team_id ?? null,
    registrationStatus: regRow?.status ?? null,
  });

  revalidatePublicTag(CACHE_TAGS.tournaments);
  revalidatePublicTag(userSessionTag(user.id));

  return NextResponse.json(
    {
      registration: data,
      profileIdentity: {
        freefireUid: resolvedUid,
        gameNickname: resolvedIgn,
        ffLevel: resolvedLevel,
      },
      roomReleasedImmediately: syncRes.roomReleasedImmediately,
      roomId: syncRes.roomId,
      roomPassword: syncRes.roomPassword,
      message: syncRes.roomReleasedImmediately
        ? `Joined! Room ID (${syncRes.roomId}) & Password sent to your Tickets & Alerts.`
        : parsed.data.tokenCurrency
          ? `Confirmed! Paid ${parsed.data.tokenCurrency} Tokens from Wallet & joined match.`
          : 'Confirmed! Your Free Fire seat is locked in this match.',
    },
    { status: 201 }
  );
}
