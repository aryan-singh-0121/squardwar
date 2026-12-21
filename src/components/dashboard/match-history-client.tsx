'use client';

/**
 * File: src/components/dashboard/match-history-client.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (match-history-client) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: MatchHistoryClient.
 * Dependencies: react, next-intl, lucide-react, @/lib/utilities/cn, @/i18n/navigation (+8 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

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
import { formatDateTime } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import type { MatchHistoryRecord } from '@/features/results/history';
import type { TokenTransaction, WithdrawalRequest } from '@/types/database';
import {
  buildUnifiedHistoryRows,
  type HistoryFilterTab,
  type UnifiedHistoryRow,
} from '@/lib/wallet/history-format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';

export function MatchHistoryClient({
  userId,
  records,
  transactions = [],
  withdrawals = [],
}: {
  userId?: string;
  records: MatchHistoryRecord[];
  transactions?: TokenTransaction[];
  withdrawals?: WithdrawalRequest[];
}) {
  const locale = useLocale();
  const [filter, setFilter] = useState<HistoryFilterTab>('all');
  const [search, setSearch] = useState('');

  const feedRows = useMemo<UnifiedHistoryRow[]>(
    () => buildUnifiedHistoryRows({ locale, records, transactions, withdrawals }),
    [locale, records, transactions, withdrawals]
  );

  const syncTargets = useMemo(
    () =>
      userId
        ? [
            { table: 'token_transactions', filter: `user_id=eq.${userId}` },
            { table: 'withdrawal_requests', filter: `user_id=eq.${userId}` },
            { table: 'wallet_topup_requests', filter: `user_id=eq.${userId}` },
          ]
        : [],
    [userId]
  );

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
      {syncTargets.length > 0 && <LiveSyncListener targets={syncTargets} pollIntervalMs={20_000} />}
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

          <div className="ax-no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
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
                  ? { label: row.badgeText || 'WIN', variant: 'success' as const, Icon: Trophy, amtColor: 'text-emerald-300' }
                  : row.kind === 'credit'
                    ? { label: row.badgeText || 'CREDIT', variant: 'success' as const, Icon: ArrowDownLeft, amtColor: 'text-emerald-300' }
                    : row.kind === 'cancelled'
                      ? { label: row.badgeText || 'CANCELLED', variant: 'warning' as const, Icon: XCircle, amtColor: 'text-amber-300' }
                      : row.kind === 'loss'
                        ? { label: row.badgeText || 'LOSS', variant: 'danger' as const, Icon: Flame, amtColor: 'text-rose-300' }
                        : {
                            label: row.badgeText || 'DEBIT',
                            variant: row.badgeText === 'PENDING' ? ('warning' as const) : ('danger' as const),
                            Icon: ArrowUpRight,
                            amtColor: row.badgeText === 'PENDING' ? 'text-amber-300' : 'text-rose-300',
                          };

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
