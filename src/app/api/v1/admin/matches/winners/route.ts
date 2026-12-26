/**
 * File: src/app/api/v1/admin/matches/winners/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/admin/matches/winners requests.
 * Controls Features: Passcode-protected (922915) post-award winner/token edits, Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control.
 * Exports: GET, POST.
 * Tables: tournaments, registrations, match_tickets, profiles, matches (+4 more) | RPCs: admin_adjust_wallet, approve_win_reward_tokens.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminAssignedRoomSeats } from '@/features/tournaments/room-seats';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isUuid } from '@/lib/utilities/upload-security';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import {
  consumeStaffQuotaUsage,
  releaseStaffQuotaReservation,
} from '@/features/admin/staff-quotas';
import {
  computeDeclaredNetDelta,
  isValidResultEditPasscode,
} from '@/lib/tournaments/result-declaration';

interface WinnerEntryInput {
  rank: number;
  seatNumber?: number | null;
  kills?: number;
  userId?: string | null;
  playerIgn: string;
  playerUid?: string;
  tokens: number;
  tokenCurrency?: 'A' | 'AR';
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId') ?? '';
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }

  const [{ data: tournament }, { data: registrations }, { data: tickets }, adminSeats] = await Promise.all([
    db
      .from('tournaments')
      .select(
        'id, title_en, mode, game_mode, maximum_slots, custom_team_size, is_team_vs_team, entry_fee, winning_prize_tokens, per_kill_tokens, status'
      )
      .eq('id', tournamentId)
      .maybeSingle(),
    db
      .from('registrations')
      .select(
        'id, seat_number, submitted_ff_ign, submitted_ff_uid, roster_players, payment_amount, payment_status, status, team_id, teams(captain_id, team_name)'
      )
      .eq('tournament_id', tournamentId)
      .eq('status', 'approved')
      .order('seat_number', { ascending: true, nullsFirst: false })
      .order('submitted_at', { ascending: true }),
    db
      .from('match_tickets')
      .select('user_id, ticket_code, status')
      .eq('tournament_id', tournamentId)
      .limit(120),
    getAdminAssignedRoomSeats(tournamentId),
  ]);

  if (!tournament) {
    return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
  }

  const participantUserIds = Array.from(
    new Set(
      [
        ...(registrations ?? []).map((r) => {
          const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
          return tm?.captain_id ? String(tm.captain_id) : '';
        }),
        ...(tickets ?? []).map((t) => String(t.user_id || '')),
        ...adminSeats.map((s) => String(s.user_id || '')),
      ].filter((id) => isUuid(id))
    )
  );

  const profileMap = new Map<
    string,
    { username: string; game_nickname: string | null; freefire_uid: string | null }
  >();
  if (participantUserIds.length > 0) {
    const { data: matchProfiles } = await db
      .from('profiles')
      .select('id, username, game_nickname, freefire_uid')
      .in('id', participantUserIds);
    for (const prof of matchProfiles ?? []) {
      profileMap.set(String(prof.id), {
        username: prof.username,
        game_nickname: prof.game_nickname,
        freefire_uid: prof.freefire_uid,
      });
    }
  }

  const [matchRowRes, matchResultsRes, winTxRes] = await Promise.all([
    db
      .from('matches')
      .select('id, status')
      .eq('tournament_id', tournamentId)
      .order('match_number', { ascending: true }),
    db
      .from('match_results')
      .select('match_id, team_id, placement, kills, total_points, verification_status')
      .limit(200),
    participantUserIds.length > 0
      ? db
          .from('token_transactions')
          .select('id, user_id, tx_type, direction, amount, tournament_id, idempotency_key')
          .in('user_id', participantUserIds)
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
  ]);

  const tournamentMatchIds = new Set((matchRowRes.data ?? []).map((m) => String(m.id)));
  const primaryMatchId = (matchRowRes.data ?? [])[0]?.id ? String((matchRowRes.data ?? [])[0].id) : tournamentId;

  const resultByTeamId = new Map<
    string,
    { placement: number; kills: number; totalPoints: number; verified: boolean }
  >();
  for (const mr of matchResultsRes.data ?? []) {
    if (tournamentMatchIds.size > 0 && !tournamentMatchIds.has(String(mr.match_id))) continue;
    resultByTeamId.set(String(mr.team_id), {
      placement: Number(mr.placement ?? 1),
      kills: Number(mr.kills ?? 0),
      totalPoints: Number(mr.total_points ?? 0),
      verified: mr.verification_status === 'verified' || mr.verification_status === 'corrected',
    });
  }

  const netPaidByUser = new Map<string, number>();
  for (const tx of winTxRes.data ?? []) {
    const idem = String(tx.idempotency_key ?? '');
    const belongsHere =
      (tx.tournament_id && String(tx.tournament_id) === tournamentId && tx.tx_type === 'win_reward_credited') ||
      (idem.startsWith('win_decl_') && (idem.includes(primaryMatchId) || idem.includes(tournamentId)));
    if (!belongsHere) continue;
    const uid = String(tx.user_id ?? '');
    if (!uid) continue;
    const amt = Math.max(0, Number(tx.amount ?? 0));
    const signed = tx.direction === 'debit' ? -amt : amt;
    netPaidByUser.set(uid, Math.max(0, (netPaidByUser.get(uid) ?? 0) + signed));
  }

  const hasDeclaredResults =
    resultByTeamId.size > 0 || netPaidByUser.size > 0 || tournament.status === 'completed';

  const participants: Array<{
    key: string;
    teamId?: string;
    seatNumber: number | null;
    playerIgn: string;
    playerUid: string;
    userId: string | null;
    username?: string;
    teamName: string;
    rosterPlayers?: Array<{ ign: string; uid: string }>;
    paymentAmount?: number;
    source: string;
    declaredOutcome: 'win' | 'loss' | null;
    declaredTokens: number | null;
    declaredKills: number | null;
    declaredLocked: boolean;
  }> = [];

  const isPaidTournament = Number(tournament.entry_fee ?? 0) > 0;
  const confirmedRegistrations = (registrations ?? []).filter((r) => {
    if (r.status !== 'approved') return false;
    if (r.payment_status === 'refunded') return false;
    if (isPaidTournament) {
      return r.payment_status === 'verified' && Number(r.payment_amount ?? 0) > 0;
    }
    return true;
  });

  for (const r of confirmedRegistrations) {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    const captainId = tm?.captain_id ? String(tm.captain_id) : null;
    const prof = captainId ? profileMap.get(captainId) : undefined;
    const resRow = r.team_id ? resultByTeamId.get(String(r.team_id)) : undefined;
    const paidForUser = captainId ? netPaidByUser.get(captainId) : undefined;
    const locked = Boolean(resRow?.verified || typeof paidForUser === 'number' || tournament.status === 'completed');
    const decTokens =
      typeof paidForUser === 'number'
        ? paidForUser
        : resRow
          ? Math.max(0, Math.round(resRow.totalPoints))
          : tournament.status === 'completed'
            ? 0
            : null;
    participants.push({
      key: `reg_${r.id}`,
      teamId: r.team_id ? String(r.team_id) : undefined,
      seatNumber: r.seat_number ?? null,
      playerIgn: r.submitted_ff_ign || tm?.team_name || prof?.game_nickname || 'Joined Player',
      playerUid: r.submitted_ff_uid || prof?.freefire_uid || '',
      userId: captainId,
      username: prof?.username,
      teamName: tm?.team_name || '',
      rosterPlayers: Array.isArray(r.roster_players)
        ? (r.roster_players as Array<{ ign: string; uid: string }>)
        : [],
      paymentAmount: Number(r.payment_amount ?? 0),
      source: `Registration (${r.status})`,
      declaredOutcome: locked ? ((decTokens ?? 0) > 0 ? 'win' : 'loss') : null,
      declaredTokens: decTokens,
      declaredKills: resRow ? resRow.kills : null,
      declaredLocked: locked,
    });
  }

  for (const s of adminSeats) {
    if (!participants.some((p) => p.seatNumber === s.seat_number)) {
      const prof = s.user_id ? profileMap.get(s.user_id) : undefined;
      const paidForUser = s.user_id ? netPaidByUser.get(s.user_id) : undefined;
      const locked = Boolean(typeof paidForUser === 'number' || tournament.status === 'completed');
      const decTokens = typeof paidForUser === 'number' ? paidForUser : tournament.status === 'completed' ? 0 : null;
      participants.push({
        key: `seat_${s.seat_number}`,
        seatNumber: s.seat_number,
        playerIgn: s.player_ign,
        playerUid: s.player_uid,
        userId: s.user_id ?? null,
        username: prof?.username,
        teamName: s.team_name ?? '',
        rosterPlayers: [],
        source: `Room Seat #${s.seat_number}`,
        declaredOutcome: locked ? ((decTokens ?? 0) > 0 ? 'win' : 'loss') : null,
        declaredTokens: decTokens,
        declaredKills: null,
        declaredLocked: locked,
      });
    }
  }

  for (const ticket of tickets ?? []) {
    if (ticket.status === 'cancelled') continue;
    if (isPaidTournament) continue;
    const uid = String(ticket.user_id);
    if (!participants.some((p) => p.userId === uid)) {
      const prof = profileMap.get(uid);
      const paidForUser = netPaidByUser.get(uid);
      const locked = Boolean(typeof paidForUser === 'number' || tournament.status === 'completed');
      const decTokens = typeof paidForUser === 'number' ? paidForUser : tournament.status === 'completed' ? 0 : null;
      participants.push({
        key: `ticket_${uid}`,
        seatNumber: null,
        playerIgn: prof?.game_nickname || prof?.username || 'Ticket Player',
        playerUid: prof?.freefire_uid || '',
        userId: uid,
        username: prof?.username,
        teamName: prof?.username || 'Match Ticket',
        source: 'Match Ticket',
        declaredOutcome: locked ? ((decTokens ?? 0) > 0 ? 'win' : 'loss') : null,
        declaredTokens: decTokens,
        declaredKills: null,
        declaredLocked: locked,
      });
    }
  }

  return NextResponse.json({
    tournament,
    hasDeclaredResults,
    participants,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results', {
    inlineTotpCode: request.headers.get('x-admin-totp'),
  });
  if (!ctx.authorized) {
    return NextResponse.json(
      {
        error: ctx.mfaRequired
          ? 'Google Authenticator (AAL2) required to release winner tokens.'
          : 'Forbidden',
        code: ctx.mfaRequired ? 'MFA_AAL2_REQUIRED' : undefined,
      },
      { status: 403 }
    );
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    tournamentId?: string;
    matchId?: string | null;
    markCompleted?: boolean;
    editPasscode?: string;
    winners?: WinnerEntryInput[];
    note?: string;
  } | null;

  if (body?.action === 'verify_edit_passcode') {
    const passcodeRlKey = `admin_passcode:${ctx.adminId ?? ctx.ffadminUsername ?? 'admin'}`;
    const rl = await checkSharedRateLimit(passcodeRlKey, 12, 5 * 60 * 1000, { failClosed: false });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many passcode attempts. Please wait a few minutes.', verified: false },
        { status: 429 }
      );
    }
    if (!isValidResultEditPasscode(body.editPasscode)) {
      return NextResponse.json(
        { error: 'Incorrect passcode. Enter valid admin edit passcode.', verified: false },
        { status: 403 }
      );
    }
    return NextResponse.json({ verified: true });
  }

  if (!body?.tournamentId || !isUuid(body.tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }
  if (!Array.isArray(body.winners) || body.winners.length === 0) {
    return NextResponse.json({ error: 'Select at least 1 declared winner.' }, { status: 400 });
  }

  const matchScope = body.matchId && isUuid(body.matchId) ? body.matchId : body.tournamentId;

  const [{ data: tournament }, { data: joinedRegs }, { data: joinedTickets }, adminSeats, { data: existingResults }, { data: existingWinLogs }] =
    await Promise.all([
      db.from('tournaments').select('id, title_en, status, per_kill_tokens').eq('id', body.tournamentId).maybeSingle(),
      db
        .from('registrations')
        .select('team_id, teams(captain_id)')
        .eq('tournament_id', body.tournamentId)
        .in('status', ['approved', 'pending']),
      db.from('match_tickets').select('user_id').eq('tournament_id', body.tournamentId),
      getAdminAssignedRoomSeats(body.tournamentId),
      body.matchId && isUuid(body.matchId)
        ? db.from('match_results').select('team_id, verification_status, total_points').eq('match_id', body.matchId)
        : Promise.resolve({ data: [] }),
      db
        .from('admin_activity_logs')
        .select('id')
        .eq('action', 'declare_winners_and_release_tokens')
        .eq('target_id', matchScope)
        .limit(1),
    ]);

  if (!tournament) {
    return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
  }

  const allowedUserIds = new Set<string>();
  const teamByUserId = new Map<string, string>();
  for (const r of joinedRegs ?? []) {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    const capId = tm?.captain_id ? String(tm.captain_id) : '';
    if (isUuid(capId)) {
      allowedUserIds.add(capId);
      if (r.team_id) teamByUserId.set(capId, String(r.team_id));
    }
  }
  for (const tk of joinedTickets ?? []) {
    if (isUuid(String(tk.user_id || ''))) allowedUserIds.add(String(tk.user_id));
  }
  for (const st of adminSeats) {
    if (st.user_id && isUuid(st.user_id)) allowedUserIds.add(st.user_id);
  }

  for (const w of body.winners) {
    const t = Math.max(0, Math.round(Number(w.tokens) || 0));
    const k = Math.max(0, Math.round(Number(w.kills) || 0));
    if (w.userId && isUuid(w.userId) && (t > 0 || k > 0) && !allowedUserIds.has(w.userId)) {
      return NextResponse.json(
        {
          error: `Player "${w.playerIgn || w.userId}" has not joined this tournament. Winners must be selected from this match's entered players only.`,
        },
        { status: 400 }
      );
    }
  }

  const allowedIdList = Array.from(allowedUserIds);
  const { data: priorTxRows } =
    allowedIdList.length > 0
      ? await db
          .from('token_transactions')
          .select('id, user_id, tx_type, direction, amount, tournament_id, idempotency_key')
          .in('user_id', allowedIdList)
          .order('created_at', { ascending: false })
          .limit(200)
      : { data: [] };

  const prevCreditedByUser = new Map<string, number>();
  for (const tx of priorTxRows ?? []) {
    const idem = String(tx.idempotency_key ?? '');
    const belongsHere =
      (tx.tournament_id && String(tx.tournament_id) === body.tournamentId && tx.tx_type === 'win_reward_credited') ||
      (idem.startsWith('win_decl_') && (idem.includes(matchScope) || idem.includes(body.tournamentId)));
    if (!belongsHere) continue;
    const uid = String(tx.user_id ?? '');
    if (!uid) continue;
    const amt = Math.max(0, Number(tx.amount ?? 0));
    const signed = tx.direction === 'debit' ? -amt : amt;
    prevCreditedByUser.set(uid, Math.max(0, (prevCreditedByUser.get(uid) ?? 0) + signed));
  }

  const alreadyDeclared =
    tournament.status === 'completed' ||
    (existingResults ?? []).some(
      (r) => r.verification_status === 'verified' || r.verification_status === 'corrected'
    ) ||
    prevCreditedByUser.size > 0 ||
    (existingWinLogs ?? []).length > 0;

  if (alreadyDeclared) {
    const passcodeIp = resolveClientIp(request.headers);
    const passcodeKey = await hashRateLimitKey(
      'result_edit_passcode',
      `${ctx.adminId ?? ctx.staffId ?? 'admin'}:${passcodeIp}`
    );
    const passcodeRl = await checkSharedRateLimit(passcodeKey, 5, 15 * 60_000, {
      failClosed: true,
    });
    if (!passcodeRl.allowed) {
      return NextResponse.json(
        {
          error: `Too many passcode attempts. Retry in ${passcodeRl.retryAfterSeconds}s.`,
          code: 'RESULT_EDIT_PASSCODE_RATE_LIMITED',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(passcodeRl.retryAfterSeconds || 60) },
        }
      );
    }

    if (!isValidResultEditPasscode(body.editPasscode)) {
      return NextResponse.json(
        {
          error: 'Win/Loss & rewards are already declared. Enter the admin edit passcode to modify.',
          code: 'RESULT_EDIT_PASSCODE_REQUIRED',
        },
        { status: 403 }
      );
    }
  }

  let plannedTotalA = 0;
  let plannedTotalAR = 0;
  for (const w of body.winners) {
    const t = Math.max(0, Math.round(Number(w.tokens) || 0));
    if (w.userId && isUuid(w.userId)) {
      const prevPaid = prevCreditedByUser.get(w.userId) ?? 0;
      const netDelta = Math.max(0, computeDeclaredNetDelta(t, prevPaid));
      if (netDelta > 0) {
        if (w.tokenCurrency === 'AR') plannedTotalAR += netDelta;
        else plannedTotalA += netDelta;
      }
    }
  }

  if (plannedTotalA > 0) {
    const capCheckA = await assertTreasuryCanIssue(db, 'A', plannedTotalA);
    if (!capCheckA.allowed) {
      return NextResponse.json({ error: capCheckA.message, code: capCheckA.code }, { status: 400 });
    }
  }
  if (plannedTotalAR > 0) {
    const capCheckAR = await assertTreasuryCanIssue(db, 'AR', plannedTotalAR);
    if (!capCheckAR.allowed) {
      return NextResponse.json({ error: capCheckAR.message, code: capCheckAR.code }, { status: 400 });
    }
  }

  let reservedStaffTokens = 0;
  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId) {
    const plannedCombined = plannedTotalA + plannedTotalAR;
    if (plannedCombined > 0) {
      const reserveRes = await consumeStaffQuotaUsage({
        staffId: ctx.staffId,
        tokensIncrement: plannedCombined,
        client: db,
      });
      if (!reserveRes.ok) {
        return NextResponse.json(
          {
            error: reserveRes.error,
            code: 'STAFF_TOKEN_LIMIT_EXCEEDED',
          },
          { status: 403 }
        );
      }
      reservedStaffTokens = plannedCombined;
    }
  }

  const editEpoch = Date.now();
  const releasedAccounts: Array<{
    rank: number;
    kills: number;
    userId: string;
    playerIgn: string;
    tokens: number;
    netDelta: number;
    currency: string;
  }> = [];
  const errors: string[] = [];

  for (const w of body.winners) {
    const tokens = Math.max(0, Math.round(Number(w.tokens) || 0));
    const kills = Math.max(0, Math.min(200, Math.round(Number(w.kills) || 0)));
    const currency = w.tokenCurrency === 'AR' ? 'AR' : 'A';
    const rank = Math.min(100, Math.max(1, Math.round(Number(w.rank) || 1)));

    if (!w.userId || !isUuid(w.userId)) {
      continue;
    }

    if (body.matchId && isUuid(body.matchId)) {
      const teamId = teamByUserId.get(w.userId);
      if (teamId) {
        const nowIso = new Date().toISOString();
        const { error: richErr } = await db.from('match_results').upsert(
          {
            match_id: body.matchId,
            team_id: teamId,
            placement: rank,
            kills,
            booyah_count: rank === 1 && tokens > 0 ? 1 : 0,
            prize_tokens_awarded: tokens,
            total_points: tokens,
            verification_status: alreadyDeclared ? 'corrected' : 'verified',
            verified_by: ctx.adminId,
            verified_at: nowIso,
            notes: `${kills} kills • +${tokens} ${currency}`,
          },
          { onConflict: 'match_id,team_id' }
        );
        if (richErr) {
          await db.from('match_results').upsert(
            {
              match_id: body.matchId,
              team_id: teamId,
              placement: rank,
              kills,
              placement_points: tokens,
              kill_points: 0,
              total_points: tokens,
              verification_status: alreadyDeclared ? 'corrected' : 'verified',
              verified_by: ctx.adminId,
              verified_at: nowIso,
            },
            { onConflict: 'match_id,team_id' }
          );
        }
      }
    }

    const prevPaid = prevCreditedByUser.get(w.userId) ?? 0;
    const netDelta = alreadyDeclared ? computeDeclaredNetDelta(tokens, prevPaid) : tokens;
    if (netDelta === 0) {
      continue;
    }

    const idempotencyKey = alreadyDeclared
      ? `win_decl_edit_${matchScope}_${w.userId}_${editEpoch}`
      : `win_decl_${matchScope}_r${rank}_${w.userId}`;
    const killTag = kills > 0 ? ` (${kills} Kills)` : '';
    const rewardNote = alreadyDeclared
      ? `Match result edit (Passcode verified): ${tokens} ${currency} — ${tournament.title_en}`
      : body.note?.trim() || `Rank #${rank}${killTag} Winner Reward — ${tournament.title_en}`;

    if (netDelta < 0) {
      const { error } = await db.rpc('admin_adjust_wallet', {
        p_user_id: w.userId,
        p_direction: 'debit',
        p_amount: Math.abs(netDelta),
        p_reason: rewardNote,
        p_token_currency: currency,
        p_idempotency_key: idempotencyKey,
      });
      if (error) errors.push(`Rank #${rank} (${w.playerIgn}): ${error.message}`);
      continue;
    }

    if (currency === 'AR') {
      const { error } = await db.rpc('admin_adjust_wallet', {
        p_user_id: w.userId,
        p_direction: 'credit',
        p_amount: netDelta,
        p_reason: rewardNote,
        p_token_currency: 'AR',
        p_idempotency_key: idempotencyKey,
      });
      if (error) errors.push(`Rank #${rank} (${w.playerIgn}): ${error.message}`);
      else {
        releasedAccounts.push({ rank, kills, userId: w.userId, playerIgn: w.playerIgn, tokens: netDelta, netDelta, currency });
      }
    } else {
      const { error } = await db.rpc('approve_win_reward_tokens', {
        p_user_id: w.userId,
        p_tournament_id: body.tournamentId,
        p_match_id: body.matchId && isUuid(body.matchId) ? body.matchId : null,
        p_tokens: netDelta,
        p_note: rewardNote,
        p_idempotency_key: idempotencyKey,
      });
      if (error) errors.push(`Rank #${rank} (${w.playerIgn}): ${error.message}`);
      else {
        releasedAccounts.push({ rank, kills, userId: w.userId, playerIgn: w.playerIgn, tokens: netDelta, netDelta, currency });
      }
    }
  }

  if (errors.length > 0 && releasedAccounts.length === 0 && !alreadyDeclared) {
    if (ctx.ffadminRole === 'staff_admin' && ctx.staffId && reservedStaffTokens > 0) {
      await releaseStaffQuotaReservation({
        staffId: ctx.staffId,
        tokensDecrement: reservedStaffTokens,
        client: db,
      });
    }
    return NextResponse.json({ error: errors.join('; ') }, { status: 400 });
  }

  // Record Winner Notification & Web Push for every credited user
  if (releasedAccounts.length > 0) {
    const batchTag = `winner_release_${matchScope}_${Date.now()}`;
    await db.from('notifications').insert(
      releasedAccounts.map((acc) => ({
        user_id: acc.userId,
        type: 'token_reward',
        title_en: `BOOYAH! Rank #${acc.rank}${acc.kills > 0 ? ` (${acc.kills} Kills)` : ''} — +${acc.tokens} ${acc.currency} Tokens Credited!`,
        title_hi: `BOOYAH! रैंक #${acc.rank} — +${acc.tokens} ${acc.currency} टोकन आपके वॉलेट में आए!`,
        message_en: `Congratulations ${acc.playerIgn}! Admin confirmed win${acc.kills > 0 ? ` with ${acc.kills} kills` : ''} for ${tournament.title_en}. Check your Wallet.`,
        message_hi: `बधाई हो ${acc.playerIgn}! ${tournament.title_en} के विजेता टोकन आपके वॉलेट में भेज दिए गए हैं।`,
        dedupe_key: `${batchTag}_${acc.rank}_${acc.userId}`,
      }))
    );

    for (const acc of releasedAccounts) {
      await sendWebPushToUsers([acc.userId], {
        title: `BOOYAH Rank #${acc.rank}: +${acc.tokens} ${acc.currency} Tokens!`,
        body: `Reward released for ${tournament.title_en}. Open Wallet to view balance.`,
        url: '/en/dashboard/wallet',
        tag: `win-${matchScope}-${acc.userId}`,
      });
    }
  }

  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId && reservedStaffTokens > 0) {
    const actualReleasedTokens = releasedAccounts.reduce((sum, r) => sum + Number(r.tokens ?? 0), 0);
    const unusedReserved = Math.max(0, reservedStaffTokens - actualReleasedTokens);
    if (unusedReserved > 0) {
      await releaseStaffQuotaReservation({
        staffId: ctx.staffId,
        tokensDecrement: unusedReserved,
        client: db,
      });
    }
  }

  if (body.markCompleted !== false) {
    if (body.matchId && isUuid(body.matchId)) {
      await db.from('matches').update({ status: 'completed' }).eq('id', body.matchId);
    }
    await db.from('tournaments').update({ status: 'completed' }).eq('id', body.tournamentId);
  }

  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'declare_winners_and_release_tokens',
    target_type: body.matchId ? 'match' : 'tournament',
    target_id: body.matchId ?? body.tournamentId,
    reason: body.winners
      .filter((w) => (w.tokens ?? 0) > 0 || (w.kills ?? 0) > 0)
      .map(
        (w) =>
          `#${w.rank}${w.seatNumber ? ` Seat ${w.seatNumber}` : ''} ${w.playerIgn}${w.kills ? ` (${w.kills}K)` : ''}: +${w.tokens} ${w.tokenCurrency ?? 'A'}`
      )
      .join(' | '),
  });

  revalidatePublicTag(CACHE_TAGS.tournaments);
  revalidatePublicTag(CACHE_TAGS.siteSettings);

  return NextResponse.json({
    ok: true,
    releasedCount: releasedAccounts.length,
    releasedAccounts,
    partialWarnings: errors,
  });
}
