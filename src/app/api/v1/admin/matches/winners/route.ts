import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminAssignedRoomSeats } from '@/features/tournaments/room-seats';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isUuid } from '@/lib/utilities/upload-security';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { consumeStaffQuotaUsage, getStaffQuota } from '@/features/admin/staff-quotas';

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
  const ctx = await getAuthorizedAdminContext('manage_results');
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
      .in('status', ['approved', 'pending'])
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
  }> = [];

  for (const r of registrations ?? []) {
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    const captainId = tm?.captain_id ? String(tm.captain_id) : null;
    const prof = captainId ? profileMap.get(captainId) : undefined;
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
    });
  }

  for (const s of adminSeats) {
    if (!participants.some((p) => p.seatNumber === s.seat_number)) {
      const prof = s.user_id ? profileMap.get(s.user_id) : undefined;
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
      });
    }
  }

  for (const ticket of tickets ?? []) {
    const uid = String(ticket.user_id);
    if (!participants.some((p) => p.userId === uid)) {
      const prof = profileMap.get(uid);
      participants.push({
        key: `ticket_${uid}`,
        seatNumber: null,
        playerIgn: prof?.game_nickname || prof?.username || 'Ticket Player',
        playerUid: prof?.freefire_uid || '',
        userId: uid,
        username: prof?.username,
        teamName: prof?.username || 'Match Ticket',
        source: 'Match Ticket',
      });
    }
  }

  return NextResponse.json({
    tournament,
    participants,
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

  const [{ data: tournament }, { data: joinedRegs }, { data: joinedTickets }, adminSeats] = await Promise.all([
    db.from('tournaments').select('id, title_en, status, per_kill_tokens').eq('id', body.tournamentId).maybeSingle(),
    db
      .from('registrations')
      .select('team_id, teams(captain_id)')
      .eq('tournament_id', body.tournamentId)
      .in('status', ['approved', 'pending']),
    db.from('match_tickets').select('user_id').eq('tournament_id', body.tournamentId),
    getAdminAssignedRoomSeats(body.tournamentId),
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

  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId) {
    const plannedCombined = plannedTotalA + plannedTotalAR;
    if (plannedCombined > 0) {
      const quota = await getStaffQuota(ctx.staffId, db);
      const remainingTokens = Math.max(0, quota.assigned_tokens_limit - quota.tokens_used_count);
      if (plannedCombined > remainingTokens) {
        return NextResponse.json(
          {
            error: `Release amount (${plannedCombined} tokens) exceeds your remaining assigned staff token limit (${remainingTokens} left of ${quota.assigned_tokens_limit}).`,
            code: 'STAFF_TOKEN_LIMIT_EXCEEDED',
          },
          { status: 403 }
        );
      }
    }
  }

  const matchScope = body.matchId && isUuid(body.matchId) ? body.matchId : body.tournamentId;
  const releasedAccounts: Array<{
    rank: number;
    kills: number;
    userId: string;
    playerIgn: string;
    tokens: number;
    currency: string;
  }> = [];
  const errors: string[] = [];

  for (const w of body.winners) {
    const tokens = Math.max(0, Math.round(Number(w.tokens) || 0));
    const kills = Math.max(0, Math.min(200, Math.round(Number(w.kills) || 0)));
    const currency = w.tokenCurrency === 'AR' ? 'AR' : 'A';
    const rank = Math.max(1, Math.round(Number(w.rank) || 1));

    if (!w.userId || !isUuid(w.userId)) {
      continue;
    }

    if (body.matchId && isUuid(body.matchId)) {
      const teamId = teamByUserId.get(w.userId);
      if (teamId) {
        await db.from('match_results').upsert(
          {
            match_id: body.matchId,
            team_id: teamId,
            placement: rank,
            kills,
            booyah_count: rank === 1 && tokens > 0 ? 1 : 0,
            prize_tokens_awarded: tokens,
            notes: `${kills} kills • +${tokens} ${currency}`,
          },
          { onConflict: 'match_id,team_id' }
        );
      }
    }

    if (tokens <= 0) {
      continue;
    }

    const idempotencyKey = `win_decl_${matchScope}_r${rank}_${w.userId}`;
    const killTag = kills > 0 ? ` (${kills} Kills)` : '';
    const rewardNote =
      body.note?.trim() || `Rank #${rank}${killTag} Winner Reward — ${tournament.title_en}`;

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
        releasedAccounts.push({ rank, kills, userId: w.userId, playerIgn: w.playerIgn, tokens, currency });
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
        releasedAccounts.push({ rank, kills, userId: w.userId, playerIgn: w.playerIgn, tokens, currency });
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

  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId) {
    const actualReleasedTokens = releasedAccounts.reduce((sum, r) => sum + Number(r.tokens ?? 0), 0);
    if (actualReleasedTokens > 0) {
      await consumeStaffQuotaUsage({
        staffId: ctx.staffId,
        tokensIncrement: actualReleasedTokens,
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
