import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminAssignedRoomSeats } from '@/features/tournaments/room-seats';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isUuid } from '@/lib/utilities/upload-security';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';

interface WinnerEntryInput {
  rank: number;
  userId?: string | null;
  playerIgn: string;
  playerUid?: string;
  tokens: number;
  tokenCurrency?: 'A' | 'AR';
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const tournamentId = request.nextUrl.searchParams.get('tournamentId') ?? '';
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }

  const [{ data: registrations }, { data: tickets }, { data: profiles }, adminSeats] = await Promise.all([
    db
      .from('registrations')
      .select('id, seat_number, submitted_ff_ign, submitted_ff_uid, status, team_id, teams(captain_id, team_name)')
      .eq('tournament_id', tournamentId)
      .in('status', ['approved', 'pending'])
      .order('submitted_at', { ascending: true }),
    db
      .from('match_tickets')
      .select('user_id, ticket_code, status')
      .eq('tournament_id', tournamentId)
      .limit(120),
    db
      .from('profiles')
      .select('id, username, game_nickname, freefire_uid')
      .eq('account_status', 'active')
      .order('created_at', { ascending: false })
      .limit(200),
    getAdminAssignedRoomSeats(tournamentId),
  ]);

  const participants: Array<{
    key: string;
    seatNumber: number | null;
    playerIgn: string;
    playerUid: string;
    userId: string | null;
    teamName: string;
    source: string;
  }> = [];

  for (const r of registrations ?? []) {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    participants.push({
      key: `reg_${r.id}`,
      seatNumber: r.seat_number ?? null,
      playerIgn: r.submitted_ff_ign || tm?.team_name || 'Joined Player',
      playerUid: r.submitted_ff_uid || '',
      userId: tm?.captain_id ? String(tm.captain_id) : null,
      teamName: tm?.team_name || '',
      source: `Registration (${r.status})`,
    });
  }

  for (const s of adminSeats) {
    if (!participants.some((p) => p.seatNumber === s.seat_number)) {
      participants.push({
        key: `seat_${s.seat_number}`,
        seatNumber: s.seat_number,
        playerIgn: s.player_ign,
        playerUid: s.player_uid,
        userId: s.user_id ?? null,
        teamName: s.team_name ?? '',
        source: `Room Seat #${s.seat_number}`,
      });
    }
  }

  const ticketUserIds = new Set((tickets ?? []).map((t) => String(t.user_id)));
  for (const prof of profiles ?? []) {
    if (ticketUserIds.has(String(prof.id)) && !participants.some((p) => p.userId === prof.id)) {
      participants.push({
        key: `ticket_${prof.id}`,
        seatNumber: null,
        playerIgn: prof.game_nickname || prof.username,
        playerUid: prof.freefire_uid || '',
        userId: String(prof.id),
        teamName: prof.username,
        source: 'Match Ticket',
      });
    }
  }

  return NextResponse.json({
    participants,
    registeredPlayers: profiles ?? [],
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_results');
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
    tournamentId?: string;
    matchId?: string | null;
    markCompleted?: boolean;
    winners?: WinnerEntryInput[];
    note?: string;
  } | null;

  if (!body?.tournamentId || !isUuid(body.tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }
  if (!Array.isArray(body.winners) || body.winners.length === 0) {
    return NextResponse.json({ error: 'Select at least 1 declared winner.' }, { status: 400 });
  }

  const { data: tournament } = await db
    .from('tournaments')
    .select('id, title_en, status')
    .eq('id', body.tournamentId)
    .maybeSingle();

  if (!tournament) {
    return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
  }

  let plannedTotalA = 0;
  let plannedTotalAR = 0;
  for (const w of body.winners) {
    const t = Math.max(0, Math.round(Number(w.tokens) || 0));
    if (w.userId && isUuid(w.userId) && t > 0) {
      if (w.tokenCurrency === 'AR') plannedTotalAR += t;
      else plannedTotalA += t;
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

  const matchScope = body.matchId && isUuid(body.matchId) ? body.matchId : body.tournamentId;
  const releasedAccounts: Array<{ rank: number; userId: string; playerIgn: string; tokens: number; currency: string }> = [];
  const errors: string[] = [];

  for (const w of body.winners) {
    const tokens = Math.max(0, Math.round(Number(w.tokens) || 0));
    const currency = w.tokenCurrency === 'AR' ? 'AR' : 'A';
    const rank = Math.max(1, Math.round(Number(w.rank) || 1));

    if (!w.userId || !isUuid(w.userId) || tokens <= 0) {
      continue;
    }

    const idempotencyKey = `win_decl_${matchScope}_r${rank}_${w.userId}`;
    const rewardNote =
      body.note?.trim() || `Rank #${rank} Winner Reward — ${tournament.title_en}`;

    if (currency === 'AR') {
      const { error } = await db.rpc('admin_adjust_wallet', {
        p_user_id: w.userId,
        p_direction: 'credit',
        p_amount: tokens,
        p_reason: rewardNote,
        p_token_currency: 'AR',
        p_idempotency_key: idempotencyKey,
      });
      if (error) errors.push(`Rank #${rank} (${w.playerIgn}): ${error.message}`);
      else {
        releasedAccounts.push({ rank, userId: w.userId, playerIgn: w.playerIgn, tokens, currency });
      }
    } else {
      const { error } = await db.rpc('approve_win_reward_tokens', {
        p_user_id: w.userId,
        p_tournament_id: body.tournamentId,
        p_match_id: body.matchId && isUuid(body.matchId) ? body.matchId : null,
        p_tokens: tokens,
        p_note: rewardNote,
        p_idempotency_key: idempotencyKey,
      });
      if (error) errors.push(`Rank #${rank} (${w.playerIgn}): ${error.message}`);
      else {
        releasedAccounts.push({ rank, userId: w.userId, playerIgn: w.playerIgn, tokens, currency });
      }
    }
  }

  if (errors.length > 0 && releasedAccounts.length === 0) {
    return NextResponse.json({ error: errors.join('; ') }, { status: 400 });
  }

  // Record Winner Notification & Web Push for every credited user
  if (releasedAccounts.length > 0) {
    const batchTag = `winner_release_${matchScope}_${Date.now()}`;
    await db.from('notifications').insert(
      releasedAccounts.map((acc) => ({
        user_id: acc.userId,
        type: 'token_reward',
        title_en: `BOOYAH! Rank #${acc.rank} — +${acc.tokens} ${acc.currency} Tokens Credited!`,
        title_hi: `BOOYAH! रैंक #${acc.rank} — +${acc.tokens} ${acc.currency} टोकन आपके वॉलेट में आए!`,
        message_en: `Congratulations ${acc.playerIgn}! Admin confirmed win for ${tournament.title_en}. Check your Wallet.`,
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
      .map((w) => `#${w.rank} ${w.playerIgn}: +${w.tokens} ${w.tokenCurrency ?? 'A'}`)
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
