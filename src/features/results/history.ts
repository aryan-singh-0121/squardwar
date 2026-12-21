/**
 * File: src/features/results/history.ts
 * Purpose: Backend domain service module for results business logic and data orchestration.
 * Exports: MatchHistoryRecord, getUserMatchHistory.
 * DB tables: team_members, registrations, match_teams, match_results, token_transactions.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { TokenTransaction } from '@/types/database';

export interface MatchHistoryRecord {
  id: string;
  tournamentId: string;
  tournamentTitleEn: string;
  tournamentTitleHi: string;
  mode: string;
  gameMode: string;
  map: string;
  matchId: string | null;
  matchNumber: number | null;
  matchTitle: string | null;
  matchStatus: string;
  teamId: string;
  teamName: string;
  ffIgn: string | null;
  ffUid: string | null;
  registrationStatus: string;
  paymentStatus: string;
  entryAmount: number;
  entryCurrency: 'A' | 'AR' | 'FREE';
  prizeTokens: number;
  refundedTokens: number;
  refundCurrency: 'A' | 'AR' | null;
  placement: number | null;
  kills: number | null;
  totalPoints: number | null;
  verificationStatus: string | null;
  outcome: 'win' | 'loss' | 'cancelled' | 'pending';
  note: string | null;
  joinedAt: string;
  scheduledAt: string | null;
}

function buildMatchHistoryEntry(params: {
  id: string;
  reg: {
    tournament_id: string;
    team_id: string;
    status: string;
    submitted_at: string;
    submitted_ff_ign?: string | null;
    submitted_ff_uid?: string | null;
    payment_status?: string | null;
  };
  tr: {
    title_en?: string | null;
    title_hi?: string | null;
    mode?: string | null;
    game_mode?: string | null;
    map?: string | null;
    status?: string | null;
    start_at?: string | null;
  } | null;
  tm: { team_name?: string | null } | null;
  matchId: string | null;
  matchNumber: number | null;
  matchTitle: string | null;
  matchStatus: string;
  map: string;
  scheduledAt: string | null;
  entryAmount: number;
  entryCurrency: 'A' | 'AR' | 'FREE';
  refundTx: { amount?: number | null; token_currency?: string | null; note?: string | null } | undefined;
  winTx: { amount?: number | null; note?: string | null } | undefined;
  resRow: {
    placement?: number | null;
    kills?: number | null;
    total_points?: number | null;
    verification_status?: string | null;
  } | undefined;
  rejectionReason?: string | null;
}): MatchHistoryRecord {
  const { reg, tr, tm, matchStatus, refundTx, winTx, resRow } = params;
  const prizeTokens = Number(winTx?.amount ?? 0);
  const refundedTokens = Number(refundTx?.amount ?? 0);
  const placement = resRow?.placement ?? null;

  const isCancelled =
    matchStatus === 'cancelled' ||
    reg.status === 'cancelled' ||
    reg.status === 'rejected' ||
    reg.payment_status === 'refunded';

  const outcome: MatchHistoryRecord['outcome'] = isCancelled
    ? 'cancelled'
    : prizeTokens > 0 || placement === 1
      ? 'win'
      : placement !== null || matchStatus === 'completed'
        ? 'loss'
        : 'pending';

  return {
    id: params.id,
    tournamentId: reg.tournament_id,
    tournamentTitleEn: tr?.title_en ?? 'Tournament',
    tournamentTitleHi: tr?.title_hi ?? 'टूर्नामेंट',
    mode: tr?.mode ?? 'squad',
    gameMode: tr?.game_mode ?? 'custom',
    map: params.map,
    matchId: params.matchId,
    matchNumber: params.matchNumber,
    matchTitle: params.matchTitle,
    matchStatus,
    teamId: reg.team_id,
    teamName: tm?.team_name ?? 'Squad',
    ffIgn: reg.submitted_ff_ign ?? null,
    ffUid: reg.submitted_ff_uid ?? null,
    registrationStatus: reg.status,
    paymentStatus: reg.payment_status ?? 'not_required',
    entryAmount: params.entryAmount,
    entryCurrency: params.entryCurrency,
    prizeTokens,
    refundedTokens,
    refundCurrency: refundTx ? ((refundTx.token_currency as 'A' | 'AR') ?? 'A') : null,
    placement,
    kills: resRow?.kills ?? null,
    totalPoints: resRow?.total_points ?? null,
    verificationStatus: resRow?.verification_status ?? null,
    outcome,
    note: params.rejectionReason ?? winTx?.note ?? refundTx?.note ?? null,
    joinedAt: reg.submitted_at,
    scheduledAt: params.scheduledAt,
  };
}

const MATCH_HISTORY_TX_TYPES = new Set([
  'win_reward_credited',
  'match_refund',
  'match_entry',
  'ar_entry_fee_spent',
  'entry_fee_paid',
]);

export async function getUserMatchHistory(
  userId: string,
  options?: {
    client?: SupabaseClient;
    prefetchedTokenTxs?: TokenTransaction[];
    prefetchedTokenTxsComplete?: boolean;
  }
): Promise<MatchHistoryRecord[]> {
  const supabase = options?.client ?? (await createServerSupabaseClient());
  if (!supabase) return [];

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', userId);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);
  if (teamIds.length === 0) return [];

  const reusePrefetchedTxs = Boolean(
    options?.prefetchedTokenTxs && options?.prefetchedTokenTxsComplete
  );

  const [{ data: registrations }, { data: matchTeams }, { data: results }, tokenTxRes] =
    await Promise.all([
      supabase
        .from('registrations')
        .select(
          'id, tournament_id, team_id, status, payment_status, payment_amount, payment_reference, submitted_ff_ign, submitted_ff_uid, submitted_at, rejection_reason, teams(team_name), tournaments(title_en, title_hi, mode, game_mode, map, start_at, status)'
        )
        .in('team_id', teamIds)
        .order('submitted_at', { ascending: false }),
      supabase
        .from('match_teams')
        .select('match_id, team_id, matches(id, tournament_id, match_number, title, map, scheduled_at, status)')
        .in('team_id', teamIds),
      supabase
        .from('match_results')
        .select('id, match_id, team_id, placement, kills, total_points, verification_status, updated_at')
        .in('team_id', teamIds)
        .order('updated_at', { ascending: false }),
      reusePrefetchedTxs
        ? Promise.resolve({
            data: (options?.prefetchedTokenTxs ?? []).filter((tx) =>
              MATCH_HISTORY_TX_TYPES.has(tx.tx_type)
            ),
          })
        : supabase
            .from('token_transactions')
            .select('id, tx_type, token_currency, amount, match_id, tournament_id, registration_id, note, created_at')
            .eq('user_id', userId)
            .in('tx_type', Array.from(MATCH_HISTORY_TX_TYPES))
            .order('created_at', { ascending: false }),
    ]);

  const txList = tokenTxRes.data ?? [];
  const resultList = results ?? [];
  const matchTeamList = matchTeams ?? [];

  const records: MatchHistoryRecord[] = [];
  const coveredMatchKeys = new Set<string>();

  for (const reg of registrations ?? []) {
    const tr = Array.isArray(reg.tournaments) ? reg.tournaments[0] : reg.tournaments;
    const tm = Array.isArray(reg.teams) ? reg.teams[0] : reg.teams;

    const assignedMatches = matchTeamList.filter((mt) => {
      const m = Array.isArray(mt.matches) ? mt.matches[0] : mt.matches;
      return mt.team_id === reg.team_id && m?.tournament_id === reg.tournament_id;
    });

    const entryAmount = Number(reg.payment_amount ?? 0);
    const entryCurrency: 'A' | 'AR' | 'FREE' =
      entryAmount <= 0
        ? 'FREE'
        : reg.payment_reference === 'AR-TOKEN-ENTRY'
          ? 'AR'
          : 'A';

    const refundTx = txList.find(
      (tx) =>
        tx.tx_type === 'match_refund' &&
        (tx.registration_id === reg.id || tx.tournament_id === reg.tournament_id)
    );

    if (assignedMatches.length === 0) {
      const regResult = resultList.find((r) => r.team_id === reg.team_id);
      const winTx = txList.find(
        (tx) => tx.tx_type === 'win_reward_credited' && tx.tournament_id === reg.tournament_id
      );
      const matchStatus = tr?.status === 'cancelled' ? 'cancelled' : tr?.status ?? 'pending';

      records.push(
        buildMatchHistoryEntry({
          id: reg.id,
          reg,
          tr,
          tm,
          matchId: null,
          matchNumber: null,
          matchTitle: null,
          matchStatus,
          map: tr?.map ?? 'Bermuda',
          scheduledAt: tr?.start_at ?? null,
          entryAmount,
          entryCurrency,
          refundTx,
          winTx,
          resRow: regResult,
          rejectionReason: reg.rejection_reason,
        })
      );
      continue;
    }

    for (const mt of assignedMatches) {
      const m = Array.isArray(mt.matches) ? mt.matches[0] : mt.matches;
      if (!m) continue;
      coveredMatchKeys.add(`${m.id}:${reg.team_id}`);

      const resRow = resultList.find((r) => r.match_id === m.id && r.team_id === reg.team_id);
      const winTx = txList.find(
        (tx) =>
          tx.tx_type === 'win_reward_credited' &&
          (tx.match_id === m.id || (!tx.match_id && tx.tournament_id === reg.tournament_id))
      );

      records.push(
        buildMatchHistoryEntry({
          id: `${reg.id}-${m.id}`,
          reg,
          tr,
          tm,
          matchId: m.id,
          matchNumber: m.match_number,
          matchTitle: m.title ?? null,
          matchStatus: m.status,
          map: m.map ?? tr?.map ?? 'Bermuda',
          scheduledAt: m.scheduled_at ?? tr?.start_at ?? null,
          entryAmount,
          entryCurrency,
          refundTx,
          winTx,
          resRow,
          rejectionReason: reg.rejection_reason,
        })
      );
    }
  }

  return records;
}
