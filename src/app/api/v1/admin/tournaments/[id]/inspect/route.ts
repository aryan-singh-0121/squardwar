/**
 * File: src/app/api/v1/admin/tournaments/[id]/inspect/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/PATCH/POST) handling /api/v1/admin/tournaments/[id]/inspect requests.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: Player freeze, account pause & withdrawal pause toggles.
 * Exports: InspectParticipant, GET, PATCH, POST.
 * Tables: tournaments, matches, registrations, profiles, match_results (+1 more) | RPCs: admin_cancel_tournament_and_refund.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getAdminRoomSecretsMap } from '@/features/tournaments/room-secrets';
import {
  saveAndPublishMatchRoomCredentials,
  startTournamentEarlyNow,
  type RoomReleaseMode,
} from '@/features/tournaments/room-access';
import { getAllUserAdminControls } from '@/features/admin/user-controls';
import { resolveSeatSide } from '@/lib/tournaments/prize-calculator';
import { revalidateAndPurgeTournaments } from '@/lib/cache/tags';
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
  declaredOutcome: 'win' | 'loss' | null;
  declaredTokens: number | null;
  declaredKills: number | null;
  declaredLocked: boolean;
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

  const isPaidTournament = Number(tournament.entry_fee ?? 0) > 0;
  const activeRegs = (regs ?? []).filter((r) => {
    if (r.status !== 'approved') return false;
    if (r.payment_status === 'refunded') return false;
    if (isPaidTournament) {
      return r.payment_status === 'verified' && Number(r.payment_amount ?? 0) > 0;
    }
    return true;
  });

  const primaryMatch =
    (matches ?? []).find((m) => m.status === 'live') ??
    (matches ?? []).find((m) => m.status === 'room_released') ??
    (matches ?? [])[0] ??
    null;

  const matchIds = (matches ?? []).map((m) => String(m.id)).filter(Boolean);
  const participantUserIds = captainIds.filter((id) => isUuid(id));

  const [matchResultsRes, winTxRes, scopeTxRes] = await Promise.all([
    matchIds.length > 0
      ? ctx.client
          .from('match_results')
          .select('match_id, team_id, placement, kills, total_points, verification_status')
          .in('match_id', matchIds)
      : Promise.resolve({ data: [] }),
    participantUserIds.length > 0
      ? ctx.client
          .from('token_transactions')
          .select('id, user_id, tx_type, direction, amount, token_currency, idempotency_key, tournament_id')
          .eq('tournament_id', tournamentId)
          .eq('tx_type', 'win_reward_credited')
      : Promise.resolve({ data: [] }),
    participantUserIds.length > 0
      ? ctx.client
          .from('token_transactions')
          .select('id, user_id, tx_type, direction, amount, token_currency, idempotency_key, tournament_id')
          .in('user_id', participantUserIds)
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
  ]);

  const resultByTeamId = new Map<
    string,
    { placement: number; kills: number; totalPoints: number; verified: boolean }
  >();
  for (const mr of matchResultsRes.data ?? []) {
    resultByTeamId.set(String(mr.team_id), {
      placement: Number(mr.placement ?? 1),
      kills: Number(mr.kills ?? 0),
      totalPoints: Number(mr.total_points ?? 0),
      verified: mr.verification_status === 'verified' || mr.verification_status === 'corrected',
    });
  }

  const netPaidByUser = new Map<string, number>();
  const seenTxIds = new Set<string>();
  const matchScope = primaryMatch?.id ? String(primaryMatch.id) : tournamentId;
  for (const tx of [...(winTxRes.data ?? []), ...(scopeTxRes.data ?? [])]) {
    const txId = String(tx.id ?? '');
    if (txId && seenTxIds.has(txId)) continue;
    if (txId) seenTxIds.add(txId);
    const idem = String(tx.idempotency_key ?? '');
    const matchesThisTournament =
      (tx.tournament_id && String(tx.tournament_id) === tournamentId && tx.tx_type === 'win_reward_credited') ||
      (idem.startsWith('win_decl_') && idem.includes(matchScope));
    if (!matchesThisTournament) continue;
    const uid = String(tx.user_id ?? '');
    if (!uid) continue;
    const amt = Math.max(0, Number(tx.amount ?? 0));
    const signed = tx.direction === 'debit' ? -amt : amt;
    netPaidByUser.set(uid, Math.max(0, (netPaidByUser.get(uid) ?? 0) + signed));
  }

  const matchHasDeclaredResults =
    resultByTeamId.size > 0 || netPaidByUser.size > 0 || tournament.status === 'completed';

  const participants: InspectParticipant[] = activeRegs.map((r, index) => {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    const uid = tm?.captain_id ?? '';
    const profile = profileMap.get(uid);
    const seatNumber = Number(r.seat_number || index + 1);
    const payRef = r.payment_reference ?? '';
    const currency: 'A' | 'AR' | null =
      payRef === 'AR-TOKEN-ENTRY' ? 'AR' : payRef === 'A-TOKEN-ENTRY' ? 'A' : null;
    const teamResult = resultByTeamId.get(String(r.team_id));
    const paidForUser = uid ? netPaidByUser.get(uid) : undefined;
    const declaredLocked = Boolean(
      teamResult?.verified || typeof paidForUser === 'number' || tournament.status === 'completed'
    );
    const declaredTokens =
      typeof paidForUser === 'number'
        ? paidForUser
        : teamResult
          ? Math.max(0, Math.round(teamResult.totalPoints))
          : tournament.status === 'completed'
            ? 0
            : null;
    const declaredOutcome: 'win' | 'loss' | null = declaredLocked
      ? (declaredTokens ?? 0) > 0
        ? 'win'
        : 'loss'
      : null;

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
      declaredOutcome,
      declaredTokens,
      declaredKills: teamResult ? teamResult.kills : null,
      declaredLocked,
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

  const roomSecret = primaryMatch ? secretsMap[primaryMatch.id] ?? null : null;

  return NextResponse.json({
    tournament,
    primaryMatch,
    matches: matches ?? [],
    roomSecret,
    hasDeclaredResults: matchHasDeclaredResults,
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

  if (body.action === 'start_now') {
    const started = await startTournamentEarlyNow({
      client: ctx.client,
      tournamentId,
      adminId: ctx.adminId,
    });
    if (!started.ok) {
      return NextResponse.json({ error: started.error || 'Could not start match' }, { status: started.status });
    }
    await revalidateAndPurgeTournaments();
    return NextResponse.json({
      saved: true,
      started: true,
      tournament: started.tournament,
      notifiedCount: started.notifiedCount,
    });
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

  // 2. Room ID / Password + Release Timing update on primary Match (reuses shared helper)
  const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
  const roomPassword = typeof body.roomPassword === 'string' ? body.roomPassword.trim() : '';
  const roomReleaseMode: RoomReleaseMode = body.roomReleaseMode === 'now' ? 'now' : 'before_match';
  const roomReleaseMinutesBefore = Number.isFinite(Number(body.roomReleaseMinutesBefore))
    ? Number(body.roomReleaseMinutesBefore)
    : 20;

  const roomResult = await saveAndPublishMatchRoomCredentials({
    client: ctx.client,
    tournament: updatedTournament,
    roomId,
    roomPassword,
    roomReleaseMode,
    roomReleaseMinutesBefore,
  });

  if (roomResult.error) {
    return NextResponse.json({ error: roomResult.error }, { status: 400 });
  }

  await revalidateAndPurgeTournaments();

  return NextResponse.json({
    saved: true,
    tournament: updatedTournament,
    matchId: roomResult.matchId,
    roomSaved: roomResult.roomSaved,
    releaseAtIso: roomResult.releaseAtIso,
    roomReleasedNow: roomResult.releasedNow,
    notifiedCount: roomResult.notifiedCount,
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

  await revalidateAndPurgeTournaments();

  return NextResponse.json({
    cancelled: true,
    refundedCount,
    totalRefunded,
    notifiedCount: notifiedIds.length,
  });
}
