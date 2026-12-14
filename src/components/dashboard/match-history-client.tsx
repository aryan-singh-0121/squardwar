'use client';

import { useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Flame,
  History,
  RotateCcw,
  Search,
  Trophy,
  XCircle,
} from 'lucide-react';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import type { MatchHistoryRecord } from '@/features/results/history';
import type { TokenTransaction } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

type ActivityKind = 'credit' | 'debit' | 'win' | 'loss' | 'cancelled';
type HistoryFilterTab = 'all' | 'credit' | 'debit' | 'cancelled';

interface UnifiedHistoryRow {
  id: string;
  kind: ActivityKind;
  title: string;
  subtitle: string;
  amount: number;
  currency: 'A' | 'AR' | 'FREE';
  isPositive: boolean;
  balanceAfter: number | null;
  timestamp: string;
  href?: string;
}

function classifyTransaction(tx: TokenTransaction): ActivityKind {
  if (tx.tx_type === 'win_reward_credited') return 'win';
  if (
    tx.tx_type === 'match_refund' ||
    tx.tx_type === 'withdrawal_refunded' ||
    tx.tx_type === 'withdrawal_reversal' ||
    tx.status === 'refunded'
  ) {
    return 'cancelled';
  }
  if (tx.direction === 'credit') return 'credit';
  return 'debit';
}

function summarizeTxTitle(tx: TokenTransaction): string {
  switch (tx.tx_type) {
    case 'win_reward_credited':
      return 'Match Win Reward';
    case 'deposit':
    case 'add_cash_credited':
      return 'Money Added (AR Play)';
    case 'welcome_bonus_credited':
      return 'Welcome Bonus';
    case 'referral_ar_credited':
      return 'Referral Reward';
    case 'entry_fee_paid':
    case 'match_entry':
    case 'ar_entry_fee_spent':
      return 'Match Entry Paid';
    case 'match_refund':
      return 'Match Cancelled Refund';
    case 'withdrawal_requested':
    case 'withdrawal_reserve':
      return 'Withdrawal Reserved';
    case 'withdrawal_completed':
      return 'Withdrawal Paid';
    case 'withdrawal_refunded':
    case 'withdrawal_reversal':
      return 'Withdrawal Cancelled Refund';
    case 'admin_credit':
    case 'admin_debit':
    case 'admin_adjustment':
      return 'Admin Balance Update';
    default:
      return 'Wallet Activity';
  }
}

function shortenHistoryNote(tx: TokenTransaction): string {
  switch (tx.tx_type) {
    case 'welcome_bonus_credited':
      return 'Account Open';
    case 'referral_ar_credited':
      return 'Referral Bonus';
    case 'deposit':
    case 'add_cash_credited':
      return tx.reference_code ? `UTR ${tx.reference_code}` : 'UPI Deposit';
    case 'entry_fee_paid':
    case 'match_entry':
    case 'ar_entry_fee_spent':
      return 'Match Entry';
    case 'win_reward_credited':
      return 'Match Win';
    case 'match_refund':
      return 'Auto Refund';
    case 'withdrawal_requested':
    case 'withdrawal_reserve':
      return tx.upi_id ? `To ${tx.upi_id}` : 'Withdraw Held';
    case 'withdrawal_completed':
      return tx.upi_id ? `Paid • ${tx.upi_id}` : 'Payout Sent';
    case 'withdrawal_refunded':
    case 'withdrawal_reversal':
      return 'Returned to Wallet';
    default:
      return tx.reference_code ? `Ref ${tx.reference_code}` : 'Wallet';
  }
}

export function MatchHistoryClient({
  records,
  transactions = [],
}: {
  records: MatchHistoryRecord[];
  transactions?: TokenTransaction[];
}) {
  const locale = useLocale();
  const [filter, setFilter] = useState<HistoryFilterTab>('all');
  const [search, setSearch] = useState('');

  const feedRows = useMemo<UnifiedHistoryRow[]>(() => {
    const txRows: UnifiedHistoryRow[] = transactions.map((tx) => {
      const kind = classifyTransaction(tx);
      const currency: 'A' | 'AR' = tx.token_currency === 'AR' ? 'AR' : 'A';
      return {
        id: `tx-${tx.id}`,
        kind,
        title: summarizeTxTitle(tx),
        subtitle: shortenHistoryNote(tx),
        amount: tx.amount,
        currency,
        isPositive: tx.direction === 'credit',
        balanceAfter: typeof tx.balance_after === 'number' ? tx.balance_after : null,
        timestamp: tx.created_at,
        href: tx.tournament_id ? '/tournaments' : '/dashboard/wallet',
      };
    });

    // Include finished matches (loss/cancelled/win or free matches) inline with history
    const matchRows: UnifiedHistoryRow[] = records
      .filter((r) => r.outcome === 'loss' || (r.entryAmount === 0 && (r.outcome === 'win' || r.outcome === 'cancelled')))
      .map((r) => {
        const title = pickLocalized(locale, r.tournamentTitleEn, r.tournamentTitleHi);
        const kind: ActivityKind = r.outcome === 'win' ? 'win' : r.outcome === 'cancelled' ? 'cancelled' : 'loss';
        return {
          id: `match-${r.id}`,
          kind,
          title,
          subtitle:
            kind === 'win'
              ? `Rank #${r.placement ?? 1}`
              : kind === 'cancelled'
                ? 'Cancelled'
                : r.map,
          amount: r.prizeTokens > 0 ? r.prizeTokens : r.refundedTokens > 0 ? r.refundedTokens : r.entryAmount,
          currency: r.entryAmount === 0 && r.prizeTokens === 0 ? 'FREE' : r.entryCurrency,
          isPositive: r.prizeTokens > 0 || r.refundedTokens > 0,
          balanceAfter: null,
          timestamp: r.scheduledAt || r.joinedAt,
          href: '/tournaments',
        };
      });

    return [...txRows, ...matchRows].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [locale, records, transactions]);

  const counts = useMemo(() => {
    const res = { all: feedRows.length, credit: 0, debit: 0, cancelled: 0 };
    for (const row of feedRows) {
      if (row.kind === 'credit' || row.kind === 'win') res.credit += 1;
      else if (row.kind === 'debit' || row.kind === 'loss') res.debit += 1;
      else if (row.kind === 'cancelled') res.cancelled += 1;
    }
    return res;
  }, [feedRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedRows.filter((row) => {
      if (filter === 'credit' && row.kind !== 'credit' && row.kind !== 'win') return false;
      if (filter === 'debit' && row.kind !== 'debit' && row.kind !== 'loss') return false;
      if (filter === 'cancelled' && row.kind !== 'cancelled') return false;
      if (q) {
        const hay = `${row.title} ${row.subtitle} ${row.kind}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [feedRows, filter, search]);

  return (
    <div className="space-y-4">
      <Card className="border-white/[0.07] bg-[#0B101C]/95">
        <CardHeader className="space-y-3 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-xl text-white">
              <History className="h-5 w-5 text-cyan-400" />
              <span>History</span>
            </CardTitle>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search history..."
                className="h-8 rounded-xl border-white/10 bg-[#070B14] pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'credit', label: `Credit (${counts.credit})` },
                { id: 'debit', label: `Debit (${counts.debit})` },
                { id: 'cancelled', label: `Cancelled (${counts.cancelled})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`shrink-0 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  filter === item.id
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-[#070B14] text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-2">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-white/[0.06] bg-[#070B14]/70 py-10 text-center">
              <p className="text-sm text-slate-400">No history entries yet.</p>
              {filter !== 'all' ? (
                <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => setFilter('all')}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Show All</span>
                </Button>
              ) : (
                <Button type="button" size="sm" className="mt-3" asChild>
                  <Link href="/tournaments">Browse Tournaments</Link>
                </Button>
              )}
            </div>
          ) : (
            filtered.map((row) => {
              const badgeMeta =
                row.kind === 'win'
                  ? { label: 'WIN', variant: 'success' as const, Icon: Trophy, amtColor: 'text-emerald-300' }
                  : row.kind === 'credit'
                    ? { label: 'CREDIT', variant: 'success' as const, Icon: ArrowDownLeft, amtColor: 'text-emerald-300' }
                    : row.kind === 'cancelled'
                      ? { label: 'CANCELLED', variant: 'warning' as const, Icon: XCircle, amtColor: 'text-amber-300' }
                      : row.kind === 'loss'
                        ? { label: 'LOSS', variant: 'danger' as const, Icon: Flame, amtColor: 'text-rose-300' }
                        : { label: 'DEBIT', variant: 'danger' as const, Icon: ArrowUpRight, amtColor: 'text-rose-300' };

              return (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#070B14]/90 px-3.5 py-2.5 text-xs sm:px-4"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={badgeMeta.variant} className="h-5 px-1.5 text-[10px] font-bold">
                        <badgeMeta.Icon className="mr-1 h-3 w-3" />
                        {badgeMeta.label}
                      </Badge>
                      {row.currency !== 'FREE' && (
                        <Badge variant="muted" className="h-5 px-1.5 text-[10px]">
                          {row.currency}
                        </Badge>
                      )}
                      <span className="truncate font-semibold text-white">
                        {row.title}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slate-400">
                      {row.subtitle} &bull; <span suppressHydrationWarning>{formatDateTime(row.timestamp, locale)}</span>
                    </p>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    {row.currency === 'FREE' ? (
                      <p className="font-mono text-xs font-bold text-cyan-300">FREE</p>
                    ) : (
                      <p className={`font-mono text-sm font-bold ${badgeMeta.amtColor}`}>
                        {row.isPositive ? '+' : '-'}
                        {row.amount} {row.currency}
                      </p>
                    )}
                    {row.balanceAfter !== null && (
                      <p className="font-mono text-[10px] text-slate-400">
                        Bal: {row.balanceAfter} {row.currency}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
