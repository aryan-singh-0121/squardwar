import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isUuid } from '@/lib/utilities/upload-security';
import { listPlayerReportsForUser } from '@/features/tournaments/player-reports';
import { assertTreasuryCanIssue } from '@/features/wallet/treasury';
import { revalidatePublicTag, userControlsTag, userSessionTag } from '@/lib/cache/tags';
import {
  getAllUserAdminControls,
  getUserAdminControl,
  resolveUniqueCodesForUsers,
  upsertUserAdminControl,
} from '@/features/admin/user-controls';
import type { AccountStatus, AdminRole } from '@/types/database';

export async function GET(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_players_moderate');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const userIdParam = request.nextUrl.searchParams.get('userId')?.trim() ?? '';
  const codeParam = request.nextUrl.searchParams.get('code')?.replace(/\D/g, '') ?? '';

  let targetUserId = isUuid(userIdParam) ? userIdParam : '';

  const allControls = await getAllUserAdminControls(db);
  if (!targetUserId && codeParam.length === 6) {
    const { data: profiles } = await db.from('profiles').select('id').limit(1000);
    const ids = (profiles ?? []).map((p) => String(p.id));
    const codeMap = resolveUniqueCodesForUsers(ids, allControls);
    const matched = ids.find((id) => codeMap[id] === codeParam);
    if (matched) targetUserId = matched;
  }

  if (!targetUserId) {
    return NextResponse.json({ error: 'Valid userId or 6-digit user code required' }, { status: 400 });
  }

  const serviceDb = createServiceRoleSupabaseClient();
  const [
    { data: profile, error: profileErr },
    { data: roleRows },
    { data: wallet },
    { data: transactions },
    { data: withdrawals },
    { data: topups },
    { data: disputes },
    { data: tickets },
    { data: auditLogs },
    { data: captainTeams },
    { data: memberRows },
    { data: supportConvos },
    playerReports,
    controlState,
    authResult,
  ] = await Promise.all([
    db.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
    db.from('user_roles').select('role, created_at').eq('user_id', targetUserId),
    db.from('token_wallets').select('*').eq('user_id', targetUserId).maybeSingle(),
    db.from('token_transactions').select('*').eq('user_id', targetUserId).order('created_at', { ascending: false }).limit(60),
    db.from('withdrawal_requests').select('*').eq('user_id', targetUserId).order('created_at', { ascending: false }).limit(20),
    db.from('wallet_topup_requests').select('*').eq('user_id', targetUserId).order('created_at', { ascending: false }).limit(20),
    db.from('result_disputes').select('*').eq('submitted_by', targetUserId).order('created_at', { ascending: false }).limit(20),
    db.from('match_tickets').select('id, ticket_code, tournament_id, status, issued_at').eq('user_id', targetUserId).order('issued_at', { ascending: false }).limit(25),
    db.from('admin_activity_logs').select('*').eq('target_id', targetUserId).order('created_at', { ascending: false }).limit(20),
    db.from('teams').select('id').eq('captain_id', targetUserId).limit(100),
    db.from('team_members').select('team_id').eq('user_id', targetUserId).limit(100),
    db
      .from('support_conversations')
      .select('id, subject, category, status, last_message_at, created_at, support_messages(id, sender_role, body, created_at)')
      .eq('user_id', targetUserId)
      .order('last_message_at', { ascending: false })
      .limit(25),
    listPlayerReportsForUser(targetUserId),
    getUserAdminControl(targetUserId, db),
    serviceDb ? serviceDb.auth.admin.getUserById(targetUserId).catch(() => null) : Promise.resolve(null),
  ]);

  if (profileErr || !profile) {
    return NextResponse.json({ error: 'User profile not found' }, { status: 404 });
  }

  const allTeamIds = Array.from(
    new Set([
      ...(captainTeams ?? []).map((t) => String(t.id)),
      ...(memberRows ?? []).map((m) => String(m.team_id)),
    ])
  ).filter(Boolean);

  const [{ data: regRows }, { data: matchResultRows }] =
    allTeamIds.length > 0
      ? await Promise.all([
          db
            .from('registrations')
            .select(
              'id, tournament_id, team_id, status, seat_number, payment_amount, payment_reference, payment_status, submitted_ff_ign, submitted_ff_uid, submitted_at, tournaments(id, title_en, slug, mode, game_mode, map, status, start_at, winning_prize_tokens)'
            )
            .in('team_id', allTeamIds)
            .order('submitted_at', { ascending: false })
            .limit(60),
          db
            .from('match_results')
            .select('match_id, team_id, placement, kills, total_points')
            .in('team_id', allTeamIds)
            .limit(60),
        ])
      : [{ data: [] }, { data: [] }];

  const txRows = transactions ?? [];
  const wonByTournament = new Map<string, number>();
  let totalWonTokens = 0;
  let totalEntrySpent = 0;
  for (const tx of txRows) {
    const amt = Math.max(0, Number(tx.amount ?? 0));
    if (tx.tx_type === 'win_reward_credited') {
      totalWonTokens += amt;
      if (tx.tournament_id) {
        wonByTournament.set(
          String(tx.tournament_id),
          (wonByTournament.get(String(tx.tournament_id)) ?? 0) + amt
        );
      }
    } else if (['match_entry', 'entry_fee_paid', 'ar_entry_fee_spent'].includes(tx.tx_type)) {
      totalEntrySpent += amt;
    }
  }

  const joinedMatches = (regRows ?? []).map((r) => {
    const tr = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
    const tId = String(r.tournament_id);
    const tStatus = String(tr?.status ?? 'published');
    const wonAmt = wonByTournament.get(tId) ?? 0;
    const isCancelledOrRefunded =
      r.status === 'cancelled' ||
      r.payment_status === 'refunded' ||
      tStatus === 'cancelled';

    let outcome: 'won' | 'lost' | 'active' | 'cancelled' = 'active';
    if (wonAmt > 0) {
      outcome = 'won';
    } else if (isCancelledOrRefunded) {
      outcome = 'cancelled';
    } else if (tStatus === 'completed') {
      outcome = 'lost';
    }

    const resRow = (matchResultRows ?? []).find((mr) => mr.team_id === r.team_id);
    return {
      registrationId: r.id,
      tournamentId: tId,
      tournamentTitle: tr?.title_en ?? 'Tournament Match',
      tournamentSlug: tr?.slug ?? null,
      mode: tr?.mode ?? 'squad',
      gameMode: tr?.game_mode ?? 'cs_rank',
      map: tr?.map ?? 'Bermuda',
      tournamentStatus: tStatus,
      startAt: tr?.start_at ?? r.submitted_at,
      seatNumber: r.seat_number ?? null,
      submittedIgn: r.submitted_ff_ign ?? profile.game_nickname ?? profile.username,
      submittedUid: r.submitted_ff_uid ?? profile.freefire_uid ?? '',
      entryPaid: Number(r.payment_amount ?? 0),
      currency: r.payment_reference === 'AR-TOKEN-ENTRY' ? 'AR' : r.payment_reference === 'A-TOKEN-ENTRY' ? 'A' : null,
      registrationStatus: r.status,
      outcome,
      wonTokens: wonAmt,
      placement: resRow?.placement ?? null,
      kills: resRow?.kills ?? null,
    };
  });

  const feedbackThreads = (supportConvos ?? []).map((c) => ({
    id: c.id,
    subject: c.subject,
    category: c.category,
    status: c.status,
    lastMessageAt: c.last_message_at,
    createdAt: c.created_at,
    messages: Array.isArray(c.support_messages) ? c.support_messages : [],
  }));

  const feedbackCount = feedbackThreads.reduce(
    (sum, c) => sum + c.messages.filter((m: { sender_role?: string }) => m.sender_role !== 'admin').length,
    0
  );

  const stats = {
    matchesJoined: joinedMatches.length,
    matchesWon: joinedMatches.filter((m) => m.outcome === 'won').length,
    matchesLost: joinedMatches.filter((m) => m.outcome === 'lost').length,
    totalWonTokens,
    totalEntrySpent,
    feedbackCount,
    reportsSubmittedCount: playerReports.submittedByUser.length,
    reportsAgainstCount: playerReports.againstUser.length,
  };

  const normalizedTransactions = txRows.map((tx) => ({
    ...tx,
    description: tx.note || tx.tx_type,
    amount: tx.direction === 'debit' ? -Math.abs(Number(tx.amount ?? 0)) : Number(tx.amount ?? 0),
  }));

  const { data: allIds } = await db.from('profiles').select('id').limit(1000);
  const resolvedCodes = resolveUniqueCodesForUsers(
    (allIds ?? []).map((p) => String(p.id)),
    allControls
  );

  const authUser = authResult?.data?.user
    ? {
        email: authResult.data.user.email ?? null,
        phone: authResult.data.user.phone ?? null,
        last_sign_in_at: authResult.data.user.last_sign_in_at ?? null,
        email_confirmed_at: authResult.data.user.email_confirmed_at ?? null,
        phone_confirmed_at: authResult.data.user.phone_confirmed_at ?? null,
      }
    : null;

  return NextResponse.json({
    profile,
    userCode: resolvedCodes[targetUserId] ?? controlState.user_code,
    authUser,
    roles: roleRows ?? [],
    control: {
      ...controlState,
      user_code: resolvedCodes[targetUserId] ?? controlState.user_code,
    },
    wallet: wallet ?? null,
    stats,
    joinedMatches,
    feedbackThreads,
    playerReports,
    transactions: normalizedTransactions,
    withdrawals: withdrawals ?? [],
    topups: topups ?? [],
    disputes: disputes ?? [],
    tickets: tickets ?? [],
    auditLogs: auditLogs ?? [],
  });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_players_moderate');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    userId?: string;
    action?:
      | 'status'
      | 'toggle_pause'
      | 'toggle_withdraw_pause'
      | 'toggle_freeze'
      | 'restore_all'
      | 'add_review'
      | 'send_notification'
      | 'adjust_tokens';
    accountStatus?: AccountStatus;
    isPaused?: boolean;
    withdrawPaused?: boolean;
    isFrozen?: boolean;
    freezeReason?: string;
    reviewNote?: string;
    riskRating?: number;
    notificationTitle?: string;
    notificationMessage?: string;
    reason?: string;
    tokenCurrency?: 'A' | 'AR';
    direction?: 'credit' | 'debit';
    amount?: number;
  } | null;

  if (!body?.userId || !isUuid(body.userId)) {
    return NextResponse.json({ error: 'Valid userId UUID is required' }, { status: 400 });
  }

  const action = body.action ?? 'status';
  const actorLabel = ctx.adminId ?? 'ffadmin';

  if (action === 'status') {
    if (!body.accountStatus || !['active', 'suspended', 'banned'].includes(body.accountStatus)) {
      return NextResponse.json({ error: 'Invalid status update' }, { status: 400 });
    }
    const { data, error } = await db
      .from('profiles')
      .update({ account_status: body.accountStatus })
      .eq('id', body.userId)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    revalidatePublicTag(userSessionTag(body.userId));
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: `player_status_${body.accountStatus}`,
      target_type: 'profile',
      target_id: body.userId,
      reason: body.reason ?? null,
    });

    return NextResponse.json({ profile: data });
  }

  if (action === 'toggle_pause') {
    const control = await upsertUserAdminControl(
      body.userId,
      { is_paused: Boolean(body.isPaused), updated_by: actorLabel },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: body.isPaused ? 'player_account_paused' : 'player_account_resumed',
      target_type: 'profile',
      target_id: body.userId,
      reason: body.reason ?? null,
    });
    return NextResponse.json({ control });
  }

  if (action === 'toggle_withdraw_pause') {
    const control = await upsertUserAdminControl(
      body.userId,
      { withdraw_paused: Boolean(body.withdrawPaused), updated_by: actorLabel },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: body.withdrawPaused ? 'player_withdraw_paused' : 'player_withdraw_resumed',
      target_type: 'profile',
      target_id: body.userId,
      reason: body.reason ?? null,
    });
    return NextResponse.json({ control });
  }

  if (action === 'toggle_freeze') {
    const freeze = Boolean(body.isFrozen);
    const control = await upsertUserAdminControl(
      body.userId,
      {
        is_frozen: freeze,
        freeze_reason: freeze ? body.freezeReason?.trim() || 'Frozen by Admin for security review' : null,
        updated_by: actorLabel,
      },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: freeze ? 'player_account_frozen' : 'player_account_unfrozen',
      target_type: 'profile',
      target_id: body.userId,
      reason: body.freezeReason?.trim() || body.reason || null,
    });
    return NextResponse.json({ control });
  }

  if (action === 'restore_all') {
    await db.from('profiles').update({ account_status: 'active' }).eq('id', body.userId);
    const control = await upsertUserAdminControl(
      body.userId,
      {
        is_paused: false,
        withdraw_paused: false,
        is_frozen: false,
        freeze_reason: null,
        updated_by: actorLabel,
      },
      db
    );
    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_restored_all_restrictions',
      target_type: 'profile',
      target_id: body.userId,
      reason: body.reason ?? 'Cleared pause, freeze, and suspension flags',
    });
    return NextResponse.json({ control });
  }

  if (action === 'add_review') {
    const note = body.reviewNote?.trim() ?? '';
    if (note.length < 3 || note.length > 500) {
      return NextResponse.json({ error: 'Review note must be 3 to 500 characters.' }, { status: 400 });
    }
    const existing = await getUserAdminControl(body.userId, db);
    const rating =
      typeof body.riskRating === 'number' && body.riskRating >= 1 && body.riskRating <= 5
        ? Math.round(body.riskRating)
        : undefined;

    const nextNotes = [
      {
        id: crypto.randomUUID(),
        note,
        rating,
        author: ctx.adminId ? 'admin' : 'ffadmin',
        created_at: new Date().toISOString(),
      },
      ...existing.admin_notes,
    ].slice(0, 30);

    const control = await upsertUserAdminControl(
      body.userId,
      { admin_notes: nextNotes, updated_by: actorLabel },
      db
    );

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_admin_review_added',
      target_type: 'profile',
      target_id: body.userId,
      reason: note,
    });
    return NextResponse.json({ control });
  }

  if (action === 'send_notification') {
    const title = body.notificationTitle?.trim() ?? '';
    const message = body.notificationMessage?.trim() ?? '';
    if (title.length < 2 || message.length < 4) {
      return NextResponse.json({ error: 'Notification title and message are required.' }, { status: 400 });
    }

    const dedupeKey = `admin_user_${body.userId}_${Date.now()}`;
    const { error: notifErr } = await db.from('notifications').insert({
      user_id: body.userId,
      type: 'announcement',
      title_en: title,
      title_hi: title,
      message_en: message,
      message_hi: message,
      dedupe_key: dedupeKey,
    });

    if (notifErr) {
      return NextResponse.json({ error: notifErr.message }, { status: 400 });
    }

    const push = await sendWebPushToUsers([body.userId], {
      title,
      body: message,
      url: '/en/dashboard/notifications',
      tag: dedupeKey,
    });

    revalidatePublicTag(userSessionTag(body.userId));

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'player_direct_notification_sent',
      target_type: 'profile',
      target_id: body.userId,
      reason: title,
    });

    return NextResponse.json({ sent: true, push });
  }

  if (action === 'adjust_tokens') {
    const payoutCtx = await getAuthorizedAdminContext('manage_wallet_payouts', {
      inlineTotpCode: request.headers.get('x-admin-totp'),
    });
    if (!payoutCtx.authorized || !payoutCtx.client) {
      return NextResponse.json(
        {
          error: payoutCtx.mfaRequired
            ? 'Google Authenticator / Vault TOTP (AAL2) required to edit player token balances.'
            : 'Forbidden',
        },
        { status: 403 }
      );
    }

    const tokenCurrency = body.tokenCurrency === 'AR' ? 'AR' : 'A';
    const direction = body.direction === 'debit' ? 'debit' : 'credit';
    const amount = Math.round(Number(body.amount ?? 0));
    const adjustReason = (body.reason ?? '').trim();

    if (!Number.isFinite(amount) || amount < 1 || amount > 10_000) {
      return NextResponse.json(
        { error: 'Token adjustment amount must be between 1 and 10,000.' },
        { status: 400 }
      );
    }
    if (adjustReason.length < 5) {
      return NextResponse.json(
        { error: 'Audit reason (5+ characters) is required when editing tokens.' },
        { status: 400 }
      );
    }

    if (direction === 'credit') {
      const capCheck = await assertTreasuryCanIssue(payoutCtx.client, tokenCurrency, amount);
      if (!capCheck.allowed) {
        return NextResponse.json(
          { error: capCheck.message, code: capCheck.code, treasury: capCheck.status },
          { status: 400 }
        );
      }
    }

    const { data: walletRow, error: adjErr } = await payoutCtx.client.rpc('admin_adjust_wallet', {
      p_user_id: body.userId,
      p_direction: direction,
      p_amount: amount,
      p_reason: adjustReason,
      p_token_currency: tokenCurrency,
      p_idempotency_key: `player_panel_${body.userId}_${Date.now()}`,
    });

    if (adjErr) {
      return NextResponse.json({ error: adjErr.message }, { status: 400 });
    }

    await sendWebPushToUsers([body.userId], {
      title: `Wallet Updated: ${direction === 'credit' ? '+' : '-'}${amount} ${tokenCurrency} Tokens`,
      body: adjustReason,
      url: '/en/dashboard/wallet',
      tag: `adj-${body.userId}`,
    });

    return NextResponse.json({ wallet: walletRow });
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_roles');
  if (!ctx.authorized) return NextResponse.json({ error: 'Only Super Admin can assign roles' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { userId?: string; role?: AdminRole } | null;
  if (
    !body?.userId ||
    !isUuid(body.userId) ||
    !body?.role ||
    !['super_admin', 'tournament_manager', 'moderator'].includes(body.role)
  ) {
    return NextResponse.json({ error: 'Invalid role request' }, { status: 400 });
  }

  const { error } = await db
    .from('user_roles')
    .upsert({ user_id: body.userId, role: body.role, granted_by: ctx.adminId }, { onConflict: 'user_id,role' });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  revalidatePublicTag(userSessionTag(body.userId));
  revalidatePublicTag(userControlsTag(body.userId));
  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'grant_role',
    target_type: 'user_role',
    target_id: `${body.userId}:${body.role}`,
  });

  return NextResponse.json({ granted: true });
}

export async function DELETE(request: NextRequest) {
  const action = request.nextUrl.searchParams.get('action');

  if (action === 'delete_account') {
    const ctx = await getAuthorizedAdminContext('manage_roles');
    if (!ctx.authorized) {
      return NextResponse.json({ error: 'Only Super Admin can delete user accounts' }, { status: 403 });
    }
    const userId = request.nextUrl.searchParams.get('userId') ?? '';
    const confirmText = request.nextUrl.searchParams.get('confirm') ?? '';
    if (!isUuid(userId) || confirmText !== 'DELETE') {
      return NextResponse.json(
        { error: 'Valid userId and confirm=DELETE confirmation required' },
        { status: 400 }
      );
    }

    const serviceDb = createServiceRoleSupabaseClient();
    const db = serviceDb ?? ctx.client;
    if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

    await db.from('admin_activity_logs').insert({
      admin_id: ctx.adminId,
      action: 'super_admin_delete_user_account',
      target_type: 'profile',
      target_id: userId,
      reason: 'Deleted via Admin User Profile Console',
    });

    if (serviceDb) {
      const { error: authDelErr } = await serviceDb.auth.admin.deleteUser(userId);
      if (authDelErr) {
        return NextResponse.json({ error: authDelErr.message }, { status: 400 });
      }
      return NextResponse.json({ deleted: true, userId });
    }

    const { error: profileDelErr } = await db.from('profiles').delete().eq('id', userId);
    if (profileDelErr) {
      return NextResponse.json({ error: profileDelErr.message }, { status: 400 });
    }
    return NextResponse.json({ deleted: true, userId });
  }

  const ctx = await getAuthorizedAdminContext('manage_roles');
  if (!ctx.authorized) return NextResponse.json({ error: 'Only Super Admin can revoke roles' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const userId = request.nextUrl.searchParams.get('userId');
  const role = request.nextUrl.searchParams.get('role');
  if (
    !userId ||
    !isUuid(userId) ||
    !role ||
    !['super_admin', 'tournament_manager', 'moderator'].includes(role)
  ) {
    return NextResponse.json({ error: 'Valid userId UUID and role required' }, { status: 400 });
  }

  const { error } = await db.from('user_roles').delete().eq('user_id', userId).eq('role', role);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  revalidatePublicTag(userSessionTag(userId));
  revalidatePublicTag(userControlsTag(userId));
  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'revoke_role',
    target_type: 'user_role',
    target_id: `${userId}:${role}`,
  });

  return NextResponse.json({ revoked: true });
}
