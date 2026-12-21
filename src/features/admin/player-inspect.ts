/**
 * File: src/features/admin/player-inspect.ts
 * Kya Kam Hai (Job): Domain service (admin/player-inspect) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching, Player freeze, account pause & withdrawal pause toggles.
 * Additional Controls: UPI QR top-up / withdrawal processing & proof flow.
 * Exports: FullUserInspectPayload, inspectAdminPlayerProfile.
 * Tables: profiles, user_roles, token_wallets, token_transactions, withdrawal_requests (+9 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid } from '@/lib/utilities/upload-security';
import { listPlayerReportsForUser } from '@/features/tournaments/player-reports';
import {
  getAllUserAdminControls,
  getUserAdminControl,
  resolveUniqueCodesForUsers,
} from '@/features/admin/user-controls';
import type { AdminRole, Profile } from '@/types/database';

export interface FullUserInspectPayload {
  profile: Profile;
  userCode: string;
  authUser: {
    email: string | null;
    phone: string | null;
    last_sign_in_at: string | null;
    email_confirmed_at?: string | null;
    phone_confirmed_at?: string | null;
  } | null;
  roles: Array<{ role: AdminRole; created_at: string }>;
  control: {
    user_code: string;
    is_paused: boolean;
    withdraw_paused: boolean;
    is_frozen: boolean;
    freeze_reason: string | null;
    admin_notes: Array<{
      id: string;
      note: string;
      rating?: number;
      author: string;
      created_at: string;
    }>;
  };
  wallet: {
    balance: number;
    ar_balance?: number;
    reserved_balance?: number;
    total_earned: number;
    total_withdrawn: number;
    total_paid_inr: number;
  } | null;
  transactions: Array<{
    id: string;
    type: string;
    amount: number;
    token_currency?: string;
    description: string;
    created_at: string;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    upi_id: string;
    status: string;
    created_at: string;
  }>;
  topups?: Array<Record<string, unknown>>;
  disputes: Array<{
    id: string;
    reason: string;
    status: string;
    resolution: string | null;
    created_at: string;
  }>;
  tickets: Array<{
    id: string;
    ticket_code: string;
    status: string;
    issued_at: string;
  }>;
  stats?: {
    matchesJoined: number;
    matchesWon: number;
    matchesLost: number;
    totalWonTokens: number;
    totalEntrySpent: number;
    feedbackCount: number;
    reportsSubmittedCount: number;
    reportsAgainstCount: number;
  };
  joinedMatches?: Array<{
    registrationId: string;
    tournamentId: string;
    tournamentTitle: string;
    tournamentSlug?: string | null;
    mode: string;
    gameMode?: string;
    map: string;
    tournamentStatus: string;
    startAt: string;
    seatNumber: number | null;
    submittedIgn: string;
    submittedUid: string;
    entryPaid: number;
    currency: 'A' | 'AR' | null;
    registrationStatus?: string;
    outcome: 'won' | 'lost' | 'active' | 'cancelled';
    wonTokens: number;
    placement: number | null;
    kills: number | null;
  }>;
  feedbackThreads?: Array<{
    id: string;
    subject: string;
    category: string;
    status: string;
    lastMessageAt: string;
    createdAt?: string;
    messages: Array<{ id: string; sender_role: string; body: string; created_at: string }>;
  }>;
  playerReports?: {
    submittedByUser: Array<{
      id: string;
      tournamentTitle: string;
      reportedUsername: string;
      reportedFfIgn: string;
      reportedFfUid: string;
      reasonCategory: string;
      reasonDetail: string;
      status: string;
      createdAt: string;
    }>;
    againstUser: Array<{
      id: string;
      tournamentTitle: string;
      reporterUsername: string;
      reasonCategory: string;
      reasonDetail: string;
      status: string;
      createdAt: string;
    }>;
  };
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    created_at: string;
  }>;
}

export async function inspectAdminPlayerProfile({
  db,
  serviceDb,
  userId = '',
  code = '',
}: {
  db: SupabaseClient;
  serviceDb: SupabaseClient | null;
  userId?: string;
  code?: string;
}): Promise<
  | { ok: true; data: FullUserInspectPayload }
  | { ok: false; status: 400 | 404; error: string }
> {
  const cleanUserId = userId.trim();
  const cleanCode = code.replace(/\D/g, '');
  let targetUserId = isUuid(cleanUserId) ? cleanUserId : '';

  const allControls = await getAllUserAdminControls(db);
  if (!targetUserId && cleanCode.length === 6) {
    const { data: profiles } = await db.from('profiles').select('id').limit(1000);
    const ids = (profiles ?? []).map((p) => String(p.id));
    const codeMap = resolveUniqueCodesForUsers(ids, allControls);
    const matched = ids.find((id) => codeMap[id] === cleanCode);
    if (matched) targetUserId = matched;
  }

  if (!targetUserId) {
    return { ok: false, status: 400, error: 'Valid userId or 6-digit user code required' };
  }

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
    return { ok: false, status: 404, error: 'User profile not found' };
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
      registrationId: String(r.id),
      tournamentId: tId,
      tournamentTitle: String(tr?.title_en ?? 'Tournament Match'),
      tournamentSlug: (tr?.slug as string | null) ?? null,
      mode: String(tr?.mode ?? 'squad'),
      gameMode: String(tr?.game_mode ?? 'cs_rank'),
      map: String(tr?.map ?? 'Bermuda'),
      tournamentStatus: tStatus,
      startAt: String(tr?.start_at ?? r.submitted_at),
      seatNumber: (r.seat_number as number | null) ?? null,
      submittedIgn: String(r.submitted_ff_ign ?? profile.game_nickname ?? profile.username),
      submittedUid: String(r.submitted_ff_uid ?? profile.freefire_uid ?? ''),
      entryPaid: Number(r.payment_amount ?? 0),
      currency:
        r.payment_reference === 'AR-TOKEN-ENTRY'
          ? ('AR' as const)
          : r.payment_reference === 'A-TOKEN-ENTRY'
            ? ('A' as const)
            : null,
      registrationStatus: String(r.status),
      outcome,
      wonTokens: wonAmt,
      placement: (resRow?.placement as number | null) ?? null,
      kills: (resRow?.kills as number | null) ?? null,
    };
  });

  const feedbackThreads = (supportConvos ?? []).map((c) => ({
    id: String(c.id),
    subject: String(c.subject),
    category: String(c.category),
    status: String(c.status),
    lastMessageAt: String(c.last_message_at),
    createdAt: String(c.created_at),
    messages: Array.isArray(c.support_messages)
      ? (c.support_messages as Array<{ id: string; sender_role: string; body: string; created_at: string }>)
      : [],
  }));

  const feedbackCount = feedbackThreads.reduce(
    (sum, c) => sum + c.messages.filter((m) => m.sender_role !== 'admin').length,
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
    id: String(tx.id),
    type: String(tx.tx_type ?? ''),
    token_currency: (tx.token_currency as string | undefined) ?? undefined,
    description: String(tx.note || tx.tx_type || ''),
    amount:
      tx.direction === 'debit'
        ? -Math.abs(Number(tx.amount ?? 0))
        : Number(tx.amount ?? 0),
    created_at: String(tx.created_at),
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

  return {
    ok: true,
    data: {
      profile: profile as Profile,
      userCode: resolvedCodes[targetUserId] ?? controlState.user_code,
      authUser,
      roles: (roleRows ?? []) as Array<{ role: AdminRole; created_at: string }>,
      control: {
        ...controlState,
        user_code: resolvedCodes[targetUserId] ?? controlState.user_code,
      },
      wallet: (wallet as FullUserInspectPayload['wallet']) ?? null,
      stats,
      joinedMatches,
      feedbackThreads,
      playerReports,
      transactions: normalizedTransactions,
      withdrawals: (withdrawals ?? []) as FullUserInspectPayload['withdrawals'],
      topups: (topups ?? []) as Array<Record<string, unknown>>,
      disputes: (disputes ?? []) as FullUserInspectPayload['disputes'],
      tickets: (tickets ?? []) as FullUserInspectPayload['tickets'],
      auditLogs: (auditLogs ?? []) as FullUserInspectPayload['auditLogs'],
    },
  };
}
