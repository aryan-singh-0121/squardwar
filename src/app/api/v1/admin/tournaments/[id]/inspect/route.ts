import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getAdminRoomSecretsMap, upsertMatchRoomCredentials } from '@/features/tournaments/room-secrets';
import {
  computeRoomReleaseIso,
  notifyJoinedPlayersWithRoomCredentials,
  type RoomReleaseMode,
} from '@/features/tournaments/room-access';
import { getAllUserAdminControls } from '@/features/admin/user-controls';
import { resolveSeatSide } from '@/lib/tournaments/prize-calculator';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { invalidateCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isTournamentPostStartLocked } from '@/lib/utilities/cn';
import { isUuid } from '@/lib/utilities/upload-security';
import type { TournamentStatus } from '@/types/database';

const ALLOWED_TOURNAMENT_STATUSES: TournamentStatus[] = [
  'draft',
  'published',
  'registration_open',
  'registration_closed',
  'live',
  'completed',
  'cancelled',
];

export interface InspectParticipant {
  registrationId: string;
  teamId: string;
  teamName: string;
  seatNumber: number;
  side: 'A' | 'B';
  userId: string;
  username: string;
  fullName: string;
  playerIgn: string;
  playerUid: string;
  rosterPlayers?: Array<{ ign: string; uid: string }>;
  isUserPaused?: boolean;
  withdrawPaused?: boolean;
  paymentAmount: number;
  paymentCurrency: 'A' | 'AR' | null;
  paymentStatus: string;
  status: string;
  submittedAt: string;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { id: tournamentId } = await context.params;
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Invalid tournament ID' }, { status: 400 });
  }

  const [{ data: tournament, error: tErr }, { data: matches }, { data: regs }, secretsMap, userControls] =
    await Promise.all([
      ctx.client.from('tournaments').select('*').eq('id', tournamentId).maybeSingle(),
      ctx.client
        .from('matches')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('match_number', { ascending: true }),
      ctx.client
        .from('registrations')
        .select(
          'id, team_id, status, seat_number, submitted_ff_ign, submitted_ff_uid, roster_players, payment_amount, payment_status, payment_reference, submitted_at, teams(id, team_name, captain_id)'
        )
        .eq('tournament_id', tournamentId)
        .order('seat_number', { ascending: true, nullsFirst: false })
        .order('submitted_at', { ascending: true }),
      getAdminRoomSecretsMap(),
      getAllUserAdminControls(ctx.client),
    ]);

  if (tErr) return NextResponse.json({ error: tErr.message }, { status: 400 });
  if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });

  const captainIds = Array.from(
    new Set(
      (regs ?? [])
        .map((r) => {
          const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
          return tm?.captain_id ?? '';
        })
        .filter(Boolean)
    )
  );

  const profileMap = new Map<string, { username: string; full_name: string | null; freefire_uid: string | null; game_nickname: string | null }>();
  if (captainIds.length > 0) {
    const { data: profiles } = await ctx.client
      .from('profiles')
      .select('id, username, full_name, freefire_uid, game_nickname')
      .in('id', captainIds);
    for (const p of profiles ?? []) {
      profileMap.set(p.id, {
        username: p.username,
        full_name: p.full_name,
        freefire_uid: p.freefire_uid,
        game_nickname: p.game_nickname,
      });
    }
  }

  const activeRegs = (regs ?? []).filter((r) => r.status === 'approved' || r.status === 'pending');
  const participants: InspectParticipant[] = activeRegs.map((r, index) => {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    const uid = tm?.captain_id ?? '';
    const profile = profileMap.get(uid);
    const seatNumber = Number(r.seat_number || index + 1);
    const payRef = r.payment_reference ?? '';
    const currency: 'A' | 'AR' | null =
      payRef === 'AR-TOKEN-ENTRY' ? 'AR' : payRef === 'A-TOKEN-ENTRY' ? 'A' : null;
    return {
      registrationId: r.id,
      teamId: r.team_id,
      teamName: tm?.team_name ?? r.submitted_ff_ign ?? `Seat #${seatNumber}`,
      seatNumber,
      side: resolveSeatSide(seatNumber),
      userId: uid,
      username: profile?.username ?? 'player',
      fullName: profile?.full_name || profile?.game_nickname || profile?.username || 'Player',
      playerIgn: r.submitted_ff_ign || profile?.game_nickname || profile?.username || 'Player',
      playerUid: r.submitted_ff_uid || profile?.freefire_uid || 'N/A',
      rosterPlayers: Array.isArray(r.roster_players)
        ? (r.roster_players as Array<{ ign: string; uid: string }>)
        : [],
      isUserPaused: Boolean(userControls[uid]?.is_paused),
      withdrawPaused: Boolean(userControls[uid]?.withdraw_paused),
      paymentAmount: Number(r.payment_amount ?? 0),
      paymentCurrency: currency,
      paymentStatus: r.payment_status ?? 'not_required',
      status: r.status,
      submittedAt: r.submitted_at,
    };
  });

  const paidRows = participants.filter((p) => p.paymentAmount > 0 && p.paymentStatus === 'verified');
  const totalCollected = paidRows.reduce((sum, p) => sum + p.paymentAmount, 0);
  const aCollected = paidRows
    .filter((p) => p.paymentCurrency !== 'AR')
    .reduce((sum, p) => sum + p.paymentAmount, 0);
  const arCollected = paidRows
    .filter((p) => p.paymentCurrency === 'AR')
    .reduce((sum, p) => sum + p.paymentAmount, 0);

  const primaryMatch =
    (matches ?? []).find((m) => m.status === 'live') ??
    (matches ?? []).find((m) => m.status === 'room_released') ??
    (matches ?? [])[0] ??
    null;

  const roomSecret = primaryMatch ? secretsMap[primaryMatch.id] ?? null : null;

  return NextResponse.json({
    tournament,
    primaryMatch,
    matches: matches ?? [],
    roomSecret,
    participants,
    collection: {
      joinedCount: participants.length,
      paidCount: paidRows.length,
      totalCollected,
      aCollected,
      arCollected,
      sideACount: participants.filter((p) => p.side === 'A').length,
      sideBCount: participants.filter((p) => p.side === 'B').length,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { id: tournamentId } = await context.params;
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Invalid tournament ID' }, { status: 400 });
  }

  const { data: cancelTr } = await ctx.client
    .from('tournaments')
    .select('id, status, start_at')
    .eq('id', tournamentId)
    .maybeSingle();
  if (cancelTr && isTournamentPostStartLocked(cancelTr)) {
    return NextResponse.json(
      {
        error:
          'Match started 8+ minutes ago — Match Cancel & Auto-Refund is locked. Declare Win/Loss & Awards inside the Match Console.',
      },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { data: tournament, error: tErr } = await ctx.client
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .maybeSingle();

  if (tErr) return NextResponse.json({ error: tErr.message }, { status: 400 });
  if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });

  if (isTournamentPostStartLocked(tournament)) {
    const triesRoomOrScheduleEdit =
      Boolean(typeof body.roomId === 'string' && body.roomId.trim()) ||
      Boolean(typeof body.roomPassword === 'string' && body.roomPassword.trim()) ||
      typeof body.startAt === 'string' ||
      body.roomReleaseMode === 'now';
    if (triesRoomOrScheduleEdit) {
      return NextResponse.json(
        { error: 'Match started 8+ minutes ago — Room ID, Password & Start Time are locked.' },
        { status: 400 }
      );
    }
  }

  // 1. Optional Tournament metadata / status / start time updates
  const tournamentUpdates: Record<string, unknown> = {};
  if (typeof body.status === 'string' && ALLOWED_TOURNAMENT_STATUSES.includes(body.status as TournamentStatus)) {
    tournamentUpdates.status = body.status;
  }
  if (typeof body.startAt === 'string' && !Number.isNaN(new Date(body.startAt).getTime())) {
    tournamentUpdates.start_at = new Date(body.startAt).toISOString();
  }
  if (typeof body.highlightsEn === 'string') {
    tournamentUpdates.highlights_en = body.highlightsEn.trim();
  }
  if (typeof body.rulesEn === 'string') {
    tournamentUpdates.rules_en = body.rulesEn.trim();
  }

  let updatedTournament = tournament;
  if (Object.keys(tournamentUpdates).length > 0) {
    const { data: nextT, error: upErr } = await ctx.client
      .from('tournaments')
      .update(tournamentUpdates)
      .eq('id', tournamentId)
      .select()
      .single();
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 400 });
    updatedTournament = nextT;
  }

  // 2. Room ID / Password + Release Timing update on primary Match
  const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
  const roomPassword = typeof body.roomPassword === 'string' ? body.roomPassword.trim() : '';
  const roomReleaseMode: RoomReleaseMode = body.roomReleaseMode === 'now' ? 'now' : 'before_match';
  const roomReleaseMinutesBefore = Number.isFinite(Number(body.roomReleaseMinutesBefore))
    ? Number(body.roomReleaseMinutesBefore)
    : 20;

  let roomSaved = false;
  let notifiedCount = 0;
  let releaseAtIso = updatedTournament.start_at;

  const { data: existingMatch } = await ctx.client
    .from('matches')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('match_number', { ascending: true })
    .limit(1)
    .maybeSingle();

  const plan = computeRoomReleaseIso({
    scheduledAtIso: updatedTournament.start_at,
    mode: roomReleaseMode,
    minutesBefore: roomReleaseMinutesBefore,
  });
  releaseAtIso = plan.releaseAtIso;

  let targetMatchId = existingMatch?.id ?? null;
  let targetMatchNumber = existingMatch?.match_number ?? 1;

  const shouldReleaseRoomNow = Boolean(roomId && roomPassword && plan.isImmediate);
  const nextMatchStatus = shouldReleaseRoomNow
    ? 'room_released'
    : existingMatch?.status === 'live' || existingMatch?.status === 'completed' || existingMatch?.status === 'cancelled'
      ? existingMatch.status
      : 'scheduled';

  if (!targetMatchId) {
    const { data: insertedMatch } = await ctx.client
      .from('matches')
      .insert({
        tournament_id: tournamentId,
        match_number: 1,
        map: updatedTournament.map,
        is_team_vs_team: Boolean(updatedTournament.is_team_vs_team),
        scheduled_at: updatedTournament.start_at,
        room_release_at: releaseAtIso,
        status: nextMatchStatus,
      })
      .select('*')
      .maybeSingle();
    targetMatchId = insertedMatch?.id ?? null;
    targetMatchNumber = insertedMatch?.match_number ?? 1;
  } else {
    await ctx.client
      .from('matches')
      .update({
        scheduled_at: updatedTournament.start_at,
        room_release_at: releaseAtIso,
        status: nextMatchStatus,
      })
      .eq('id', targetMatchId);
  }

  if (targetMatchId && roomId && roomPassword) {
    const secretRes = await upsertMatchRoomCredentials(ctx.client, {
      matchId: targetMatchId,
      roomId,
      roomPassword,
      releaseAt: releaseAtIso,
    });
    if (secretRes.error) {
      return NextResponse.json({ error: secretRes.error }, { status: 400 });
    }
    roomSaved = true;

    if (shouldReleaseRoomNow) {
      const pushRes = await notifyJoinedPlayersWithRoomCredentials({
        tournamentId,
        matchId: targetMatchId,
        tournamentTitle: updatedTournament.title_en,
        tournamentSlug: updatedTournament.slug,
        matchNumber: targetMatchNumber,
        mapName: updatedTournament.map,
        scheduledAt: updatedTournament.start_at,
        roomId,
        roomPassword,
        mode: 'now',
      });
      notifiedCount = pushRes.notifiedCount;
    }
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  void invalidateCloudflareEdgeCache('public_tournaments_v1');

  return NextResponse.json({
    saved: true,
    tournament: updatedTournament,
    matchId: targetMatchId,
    roomSaved,
    releaseAtIso,
    roomReleasedNow: shouldReleaseRoomNow,
    notifiedCount,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) {
    return NextResponse.json(
      {
        error: ctx.mfaRequired
          ? 'Google Authenticator (AAL2) verification is required to cancel matches.'
          : 'Forbidden',
      },
      { status: 403 }
    );
  }
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { id: tournamentId } = await context.params;
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Invalid tournament ID' }, { status: 400 });
  }

  const { data: cancelTr } = await ctx.client
    .from('tournaments')
    .select('id, status, start_at')
    .eq('id', tournamentId)
    .maybeSingle();
  if (cancelTr && isTournamentPostStartLocked(cancelTr)) {
    return NextResponse.json(
      {
        error:
          'Match started 8+ minutes ago — Match Cancel & Auto-Refund is locked. Declare Win/Loss & Awards inside the Match Console.',
      },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);
  const reason =
    typeof body?.reason === 'string' && body.reason.trim().length >= 3
      ? body.reason.trim()
      : 'Match cancelled by Admin with full entry refund';

  const { data, error } = await ctx.client.rpc('admin_cancel_tournament_and_refund', {
    p_tournament_id: tournamentId,
    p_reason: reason,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const notifiedIds = Array.isArray((data as { notified_user_ids?: unknown[] })?.notified_user_ids)
    ? ((data as { notified_user_ids: string[] }).notified_user_ids ?? [])
    : [];
  const refundedCount = Number((data as { refunded_count?: number })?.refunded_count ?? 0);
  const totalRefunded = Number((data as { total_refunded?: number })?.total_refunded ?? 0);

  if (notifiedIds.length > 0) {
    await sendWebPushToUsers(notifiedIds, {
      title: 'Match Cancelled & Tokens Refunded',
      body: `Entry tokens have been returned to your Squad War Wallet (${reason}).`,
      url: '/en/dashboard/wallet',
      tag: `tournament-cancel-${tournamentId}`,
    });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  void invalidateCloudflareEdgeCache('public_tournaments_v1');

  return NextResponse.json({
    cancelled: true,
    refundedCount,
    totalRefunded,
    notifiedCount: notifiedIds.length,
  });
}
