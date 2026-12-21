/**
 * File: src/lib/wallet/history-format.ts
 * Purpose: Core library utility (wallet) providing security, caching, external API, or validation primitives.
 * Exports: HistoryFilterTab, UnifiedHistoryRow, buildUnifiedHistoryRows.
 * Key internal imports: @/lib/utilities/cn, @/features/results/history, @/types/database.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { pickLocalized } from '@/lib/utilities/cn';
import type { MatchHistoryRecord } from '@/features/results/history';
import type { TokenTransaction, WithdrawalRequest } from '@/types/database';

type ActivityKind = 'credit' | 'debit' | 'win' | 'loss' | 'cancelled';
export type HistoryFilterTab = 'all' | 'credit' | 'debit' | 'cancelled';

export interface UnifiedHistoryRow {
  id: string;
  kind: ActivityKind;
  badgeText: string;
  title: string;
  subtitle: string;
  amount: number;
  currency: 'A' | 'AR' | 'FREE';
  isPositive: boolean;
  balanceAfter: number | null;
  timestamp: string;
  href?: string;
}

function conciseTitleForTx(tx: TokenTransaction): string {
  switch (tx.tx_type) {
    case 'win_reward_credited':
      return 'Match Win';
    case 'deposit':
    case 'add_cash_credited':
      return 'Add Money';
    case 'welcome_bonus_credited':
      return 'Welcome Bonus';
    case 'referral_ar_credited':
      return 'Referral Bonus';
    case 'entry_fee_paid':
    case 'match_entry':
    case 'ar_entry_fee_spent':
      return 'Match Entry';
    case 'match_refund':
      return 'Match Refund';
    case 'withdrawal_requested':
    case 'withdrawal_reserve':
    case 'withdrawal_completed':
    case 'withdrawal_refunded':
    case 'withdrawal_reversal':
      return 'Withdraw';
    case 'admin_credit':
    case 'admin_debit':
    case 'admin_adjustment':
      return 'Admin Update';
    default:
      return 'Wallet';
  }
}

function conciseSubtitleForTx(tx: TokenTransaction): string {
  switch (tx.tx_type) {
    case 'welcome_bonus_credited':
      return 'Signup';
    case 'referral_ar_credited':
      return 'Invite 5% AR';
    case 'deposit':
    case 'add_cash_credited':
      return tx.reference_code ? `UTR ${tx.reference_code.slice(-6)}` : 'UPI QR';
    case 'entry_fee_paid':
    case 'match_entry':
    case 'ar_entry_fee_spent':
      return tx.reference_code ? `Joined` : 'Seat Joined';
    case 'win_reward_credited':
      return 'Winner Reward';
    case 'match_refund':
      return 'Match Cancelled';
    case 'admin_credit':
    case 'admin_debit':
    case 'admin_adjustment':
      return tx.reference_code ? `Ref ${tx.reference_code.slice(0, 12)}` : 'Admin';
    default:
      return tx.reference_code ? `Ref ${tx.reference_code.slice(0, 12)}` : 'Wallet';
  }
}

function isWithdrawalTx(tx: TokenTransaction): boolean {
  return (
    Boolean(tx.withdrawal_request_id) ||
    tx.tx_type === 'withdrawal_reserve' ||
    tx.tx_type === 'withdrawal_requested' ||
    tx.tx_type === 'withdrawal_completed' ||
    tx.tx_type === 'withdrawal_refunded' ||
    tx.tx_type === 'withdrawal_reversal'
  );
}

/**
 * Merges duplicate withdrawal_reserve + withdrawal_completed (+ withdrawal_refunded) rows
 * into a single concise row per withdrawal request, transitioning cleanly from Pending -> Deducted.
 */
export function buildUnifiedHistoryRows(params: {
  locale: string;
  records: MatchHistoryRecord[];
  transactions: TokenTransaction[];
  withdrawals?: WithdrawalRequest[];
}): UnifiedHistoryRow[] {
  const { locale, records, transactions, withdrawals = [] } = params;
  const withdrawalMap = new Map<string, WithdrawalRequest>(
    withdrawals.map((w) => [w.id, w])
  );

  const groupedWithdrawals = new Map<string, TokenTransaction[]>();
  const standaloneTxRows: UnifiedHistoryRow[] = [];

  for (const tx of transactions) {
    if (isWithdrawalTx(tx)) {
      const groupKey = tx.withdrawal_request_id || `standalone-wd-${tx.id}`;
      const list = groupedWithdrawals.get(groupKey) ?? [];
      list.push(tx);
      groupedWithdrawals.set(groupKey, list);
      continue;
    }

    const kind: ActivityKind =
      tx.tx_type === 'win_reward_credited'
        ? 'win'
        : tx.tx_type === 'match_refund' || tx.status === 'refunded'
          ? 'cancelled'
          : tx.direction === 'credit'
            ? 'credit'
            : 'debit';

    const currency: 'A' | 'AR' = tx.token_currency === 'AR' ? 'AR' : 'A';
    const badgeText =
      kind === 'win'
        ? 'WIN'
        : kind === 'credit'
          ? 'CREDIT'
          : kind === 'cancelled'
            ? 'CANCELLED'
            : 'DEBIT';

    standaloneTxRows.push({
      id: `tx-${tx.id}`,
      kind,
      badgeText,
      title: conciseTitleForTx(tx),
      subtitle: conciseSubtitleForTx(tx),
      amount: tx.amount,
      currency,
      isPositive: tx.direction === 'credit',
      balanceAfter: typeof tx.balance_after === 'number' ? tx.balance_after : null,
      timestamp: tx.created_at,
      href: tx.tournament_id ? '/tournaments' : '/dashboard/wallet',
    });
  }

  const mergedWithdrawalRows: UnifiedHistoryRow[] = [];
  for (const [reqId, txs] of groupedWithdrawals.entries()) {
    const req = withdrawalMap.get(reqId);
    const hasCompleted =
      req?.status === 'paid' || txs.some((t) => t.tx_type === 'withdrawal_completed');
    const hasRejected =
      req?.status === 'rejected' ||
      txs.some(
        (t) =>
          t.tx_type === 'withdrawal_refunded' ||
          t.tx_type === 'withdrawal_reversal' ||
          t.status === 'refunded' ||
          t.status === 'rejected'
      );

    // Pick newest timestamp cleanly
    const sortedTxs = [...txs].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const latestTx = sortedTxs[0];
    const reserveTx =
      sortedTxs.find((t) => t.tx_type === 'withdrawal_reserve' || t.tx_type === 'withdrawal_requested') ??
      latestTx;

    const amount = Number(req?.amount ?? reserveTx?.amount ?? latestTx?.amount ?? 0);
    const upiLabel = req?.upi_id || reserveTx?.upi_id || latestTx?.upi_id || '';

    if (hasRejected) {
      mergedWithdrawalRows.push({
        id: `wd-${reqId}`,
        kind: 'cancelled',
        badgeText: 'CANCELLED',
        title: 'Withdraw',
        subtitle: upiLabel ? `Returned • ${upiLabel}` : 'Returned to Wallet',
        amount,
        currency: 'A',
        isPositive: true,
        balanceAfter: typeof latestTx?.balance_after === 'number' ? latestTx.balance_after : null,
        timestamp: req?.processed_at || latestTx?.created_at || new Date().toISOString(),
        href: '/dashboard/wallet',
      });
    } else if (hasCompleted) {
      mergedWithdrawalRows.push({
        id: `wd-${reqId}`,
        kind: 'debit',
        badgeText: 'DEDUCTED',
        title: 'Withdraw',
        subtitle: upiLabel ? `Paid • ${upiLabel}` : 'Deducted',
        amount,
        currency: 'A',
        isPositive: false,
        balanceAfter:
          typeof reserveTx?.balance_after === 'number'
            ? reserveTx.balance_after
            : typeof latestTx?.balance_after === 'number'
              ? latestTx.balance_after
              : null,
        timestamp: req?.processed_at || latestTx?.created_at || new Date().toISOString(),
        href: '/dashboard/wallet',
      });
    } else {
      mergedWithdrawalRows.push({
        id: `wd-${reqId}`,
        kind: 'debit',
        badgeText: 'PENDING',
        title: 'Withdraw',
        subtitle: upiLabel ? `Pending • ${upiLabel}` : 'Pending',
        amount,
        currency: 'A',
        isPositive: false,
        balanceAfter: typeof reserveTx?.balance_after === 'number' ? reserveTx.balance_after : null,
        timestamp: req?.created_at || reserveTx?.created_at || new Date().toISOString(),
        href: '/dashboard/wallet',
      });
    }
  }

  // Handle withdrawal requests that exist without a token_transactions row (legacy data)
  for (const w of withdrawals) {
    if (groupedWithdrawals.has(w.id)) continue;
    const isRejected = w.status === 'rejected';
    const isPaid = w.status === 'paid';
    mergedWithdrawalRows.push({
      id: `wd-req-${w.id}`,
      kind: isRejected ? 'cancelled' : 'debit',
      badgeText: isRejected ? 'CANCELLED' : isPaid ? 'DEDUCTED' : 'PENDING',
      title: 'Withdraw',
      subtitle: `${isPaid ? 'Paid' : isRejected ? 'Returned' : 'Pending'} • ${w.upi_id}`,
      amount: w.amount,
      currency: 'A',
      isPositive: isRejected,
      balanceAfter: null,
      timestamp: w.processed_at || w.created_at,
      href: '/dashboard/wallet',
    });
  }

  const matchRows: UnifiedHistoryRow[] = records
    .filter(
      (r) => r.outcome === 'loss' || (r.entryAmount === 0 && (r.outcome === 'win' || r.outcome === 'cancelled'))
    )
    .map((r) => {
      const title = pickLocalized(locale, r.tournamentTitleEn, r.tournamentTitleHi);
      const kind: ActivityKind =
        r.outcome === 'win' ? 'win' : r.outcome === 'cancelled' ? 'cancelled' : 'loss';
      return {
        id: `match-${r.id}`,
        kind,
        badgeText: kind === 'win' ? 'WIN' : kind === 'cancelled' ? 'CANCELLED' : 'LOSS',
        title,
        subtitle: kind === 'win' ? `Rank #${r.placement ?? 1}` : r.map,
        amount:
          r.prizeTokens > 0
            ? r.prizeTokens
            : r.refundedTokens > 0
              ? r.refundedTokens
              : r.entryAmount,
        currency: r.entryAmount === 0 && r.prizeTokens === 0 ? 'FREE' : r.entryCurrency,
        isPositive: r.prizeTokens > 0 || r.refundedTokens > 0,
        balanceAfter: null,
        timestamp: r.scheduledAt || r.joinedAt,
        href: '/tournaments',
      };
    });

  return [...standaloneTxRows, ...mergedWithdrawalRows, ...matchRows].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}
