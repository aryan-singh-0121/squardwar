import { createServerSupabaseClient } from '@/lib/supabase/server';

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

export async function getUserMatchHistory(userId: string): Promise<MatchHistoryRecord[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', userId);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);
  if (teamIds.length === 0) return [];

  const [{ data: registrations }, { data: matchTeams }, { data: results }, { data: tokenTxs }] =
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
      supabase
        .from('token_transactions')
        .select('id, tx_type, token_currency, amount, match_id, tournament_id, registration_id, note, created_at')
        .eq('user_id', userId)
        .in('tx_type', ['win_reward_credited', 'match_refund', 'match_entry', 'ar_entry_fee_spent', 'entry_fee_paid'])
        .order('created_at', { ascending: false }),
    ]);

  const txList = tokenTxs ?? [];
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

      const prizeTokens = Number(winTx?.amount ?? 0);
      const refundedTokens = Number(refundTx?.amount ?? 0);
      const placement = regResult?.placement ?? null;
      const matchStatus = tr?.status === 'cancelled' ? 'cancelled' : tr?.status ?? 'pending';

      const isCancelled =
        reg.status === 'cancelled' ||
        reg.status === 'rejected' ||
        reg.payment_status === 'refunded' ||
        matchStatus === 'cancelled';

      const outcome: MatchHistoryRecord['outcome'] = isCancelled
        ? 'cancelled'
        : prizeTokens > 0 || placement === 1
          ? 'win'
          : placement !== null || matchStatus === 'completed'
            ? 'loss'
            : 'pending';

      records.push({
        id: reg.id,
        tournamentId: reg.tournament_id,
        tournamentTitleEn: tr?.title_en ?? 'Tournament',
        tournamentTitleHi: tr?.title_hi ?? 'टूर्नामेंट',
        mode: tr?.mode ?? 'squad',
        gameMode: tr?.game_mode ?? 'custom',
        map: tr?.map ?? 'Bermuda',
        matchId: null,
        matchNumber: null,
        matchTitle: null,
        matchStatus,
        teamId: reg.team_id,
        teamName: tm?.team_name ?? 'Squad',
        ffIgn: reg.submitted_ff_ign ?? null,
        ffUid: reg.submitted_ff_uid ?? null,
        registrationStatus: reg.status,
        paymentStatus: reg.payment_status ?? 'not_required',
        entryAmount,
        entryCurrency,
        prizeTokens,
        refundedTokens,
        refundCurrency: refundTx ? ((refundTx.token_currency as 'A' | 'AR') ?? 'A') : null,
        placement,
        kills: regResult?.kills ?? null,
        totalPoints: regResult?.total_points ?? null,
        verificationStatus: regResult?.verification_status ?? null,
        outcome,
        note: reg.rejection_reason ?? winTx?.note ?? refundTx?.note ?? null,
        joinedAt: reg.submitted_at,
        scheduledAt: tr?.start_at ?? null,
      });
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

      const prizeTokens = Number(winTx?.amount ?? 0);
      const refundedTokens = Number(refundTx?.amount ?? 0);
      const placement = resRow?.placement ?? null;

      const isCancelled =
        m.status === 'cancelled' ||
        reg.status === 'cancelled' ||
        reg.status === 'rejected' ||
        reg.payment_status === 'refunded';

      const outcome: MatchHistoryRecord['outcome'] = isCancelled
        ? 'cancelled'
        : prizeTokens > 0 || placement === 1
          ? 'win'
          : placement !== null || m.status === 'completed'
            ? 'loss'
            : 'pending';

      records.push({
        id: `${reg.id}-${m.id}`,
        tournamentId: reg.tournament_id,
        tournamentTitleEn: tr?.title_en ?? 'Tournament',
        tournamentTitleHi: tr?.title_hi ?? 'टूर्नामेंट',
        mode: tr?.mode ?? 'squad',
        gameMode: tr?.game_mode ?? 'custom',
        map: m.map ?? tr?.map ?? 'Bermuda',
        matchId: m.id,
        matchNumber: m.match_number,
        matchTitle: m.title ?? null,
        matchStatus: m.status,
        teamId: reg.team_id,
        teamName: tm?.team_name ?? 'Squad',
        ffIgn: reg.submitted_ff_ign ?? null,
        ffUid: reg.submitted_ff_uid ?? null,
        registrationStatus: reg.status,
        paymentStatus: reg.payment_status ?? 'not_required',
        entryAmount,
        entryCurrency,
        prizeTokens,
        refundedTokens,
        refundCurrency: refundTx ? ((refundTx.token_currency as 'A' | 'AR') ?? 'A') : null,
        placement,
        kills: resRow?.kills ?? null,
        totalPoints: resRow?.total_points ?? null,
        verificationStatus: resRow?.verification_status ?? null,
        outcome,
        note: reg.rejection_reason ?? winTx?.note ?? refundTx?.note ?? null,
        joinedAt: reg.submitted_at,
        scheduledAt: m.scheduled_at ?? tr?.start_at ?? null,
      });
    }
  }

  return records;
}
