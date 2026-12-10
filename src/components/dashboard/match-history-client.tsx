'use client';

import { useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import {
  Award,
  Coins,
  Crosshair,
  Flame,
  History,
  MapPin,
  RotateCcw,
  Search,
  ShieldAlert,
  Trophy,
  XCircle,
} from 'lucide-react';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import type { MatchHistoryRecord } from '@/features/results/history';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export function MatchHistoryClient({ records }: { records: MatchHistoryRecord[] }) {
  const locale = useLocale();
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'win' | 'loss' | 'cancelled' | 'pending'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | 'A' | 'AR' | 'FREE'>('all');
  const [search, setSearch] = useState('');

  const summary = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let cancelled = 0;
    let totalEntryA = 0;
    let totalEntryAR = 0;
    let totalPrizeA = 0;
    let totalRefunded = 0;
    let totalKills = 0;

    for (const r of records) {
      if (r.outcome === 'win') wins += 1;
      else if (r.outcome === 'loss') losses += 1;
      else if (r.outcome === 'cancelled') cancelled += 1;

      if (r.entryCurrency === 'A') totalEntryA += r.entryAmount;
      if (r.entryCurrency === 'AR') totalEntryAR += r.entryAmount;
      totalPrizeA += r.prizeTokens;
      totalRefunded += r.refundedTokens;
      totalKills += r.kills ?? 0;
    }

    return {
      total: records.length,
      wins,
      losses,
      cancelled,
      totalEntryA,
      totalEntryAR,
      totalPrizeA,
      totalRefunded,
      totalKills,
    };
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (outcomeFilter !== 'all' && r.outcome !== outcomeFilter) return false;
      if (currencyFilter !== 'all' && r.entryCurrency !== currencyFilter) return false;
      if (q) {
        const hay = `${r.tournamentTitleEn} ${r.tournamentTitleHi} ${r.matchTitle ?? ''} ${r.map} ${r.teamName} ${r.ffIgn ?? ''} ${r.ffUid ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, outcomeFilter, currencyFilter, search]);

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="ax-ff-frame rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-slate-400">Total Matches</p>
          <p className="mt-1 font-display text-2xl font-black text-white tabular-nums">{summary.total}</p>
        </div>
        <div className="ax-ff-frame rounded-xl border-emerald-500/35 p-4">
          <p className="text-[11px] font-bold uppercase text-emerald-300">Wins (Booyah)</p>
          <p className="mt-1 font-display text-2xl font-black text-emerald-300 tabular-nums">{summary.wins}</p>
        </div>
        <div className="ax-ff-frame rounded-xl border-rose-500/30 p-4">
          <p className="text-[11px] font-bold uppercase text-rose-300">Losses</p>
          <p className="mt-1 font-display text-2xl font-black text-rose-300 tabular-nums">{summary.losses}</p>
        </div>
        <div className="ax-ff-frame rounded-xl border-amber-500/30 p-4">
          <p className="text-[11px] font-bold uppercase text-amber-300">Cancelled / Refunded</p>
          <p className="mt-1 font-display text-2xl font-black text-amber-300 tabular-nums">{summary.cancelled}</p>
        </div>
        <div className="ax-ff-frame rounded-xl border-cyan-500/30 p-4">
          <p className="text-[11px] font-bold uppercase text-cyan-300">Entry Spent</p>
          <p className="mt-1 font-display text-lg font-bold text-cyan-200 tabular-nums">
            {summary.totalEntryA} A / {summary.totalEntryAR} AR
          </p>
        </div>
        <div className="ax-ff-frame ax-ff-ember-glow rounded-xl p-4">
          <p className="text-[11px] font-bold uppercase text-amber-300">Prize Won</p>
          <p className="ax-booyah-text mt-1 font-display text-2xl font-black tabular-nums">
            +{summary.totalPrizeA} A
          </p>
          <p className="text-[10px] text-slate-400">{summary.totalKills} Total Kills</p>
        </div>
      </div>

      {/* Filters & A-Z Ledger */}
      <Card className="ax-ff-frame">
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-2xl">
                <History className="h-5 w-5 text-amber-400" />
                <span className="ax-booyah-text font-display uppercase">Complete A-to-Z Match History</span>
              </CardTitle>
              <CardDescription className="text-slate-300">
                Full match record: Win/Loss outcome, Position (Pose), Kills, Points, Entry Token (A / AR / Free), Prize Won, and Refunds.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/dashboard/wallet?tab=history">Wallet History</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/dashboard/tickets">My Match Tickets</Link>
              </Button>
              <Badge variant="warning" className="font-mono">
                {filtered.length} / {records.length} Entries
              </Badge>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tournament, map, team, IGN, or UID..."
                className="pl-9"
              />
            </div>

            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as typeof outcomeFilter)}
              aria-label="Filter by outcome"
              className="h-10 rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
            >
              <option value="all">Outcome: All</option>
              <option value="win">Win (Booyah / Prize)</option>
              <option value="loss">Loss</option>
              <option value="cancelled">Cancelled / Refunded</option>
              <option value="pending">Pending / Live</option>
            </select>

            <div className="flex gap-2">
              <select
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value as typeof currencyFilter)}
                aria-label="Filter by entry token"
                className="h-10 flex-1 rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
              >
                <option value="all">Entry: All</option>
                <option value="A">A Tokens</option>
                <option value="AR">AR Tokens</option>
                <option value="FREE">Free Entry</option>
              </select>
              {(search || outcomeFilter !== 'all' || currencyFilter !== 'all') && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-10 px-2.5"
                  onClick={() => {
                    setSearch('');
                    setOutcomeFilter('all');
                    setCurrencyFilter('all');
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-10 text-center text-sm text-slate-400">
              No match history entries match your filter yet. Join a tournament to build your career record.
            </div>
          ) : (
            filtered.map((item) => {
              const title = pickLocalized(locale, item.tournamentTitleEn, item.tournamentTitleHi);
              const netAmount =
                item.prizeTokens + item.refundedTokens - item.entryAmount;

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 transition hover:border-amber-400/35"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            item.outcome === 'win'
                              ? 'success'
                              : item.outcome === 'loss'
                                ? 'danger'
                                : item.outcome === 'cancelled'
                                  ? 'warning'
                                  : 'purple'
                          }
                        >
                          {item.outcome === 'win' && <Trophy className="mr-1 h-3 w-3" />}
                          {item.outcome === 'loss' && <Flame className="mr-1 h-3 w-3" />}
                          {item.outcome === 'cancelled' && <XCircle className="mr-1 h-3 w-3" />}
                          {item.outcome === 'win'
                            ? 'WIN'
                            : item.outcome === 'loss'
                              ? 'LOSS'
                              : item.outcome === 'cancelled'
                                ? 'CANCELLED / REFUNDED'
                                : 'IN PROGRESS'}
                        </Badge>
                        {item.placement !== null && (
                          <Badge variant="warning" className="font-mono">
                            <Award className="mr-1 h-3 w-3" />
                            Pose / Rank #{item.placement}
                          </Badge>
                        )}
                        <Badge variant="muted" className="font-mono text-[10px]">
                          {item.mode.toUpperCase()} &bull; {item.gameMode.toUpperCase()}
                        </Badge>
                      </div>

                      <h3 className="font-display text-xl font-bold text-white">
                        {title}
                        {item.matchNumber ? ` — Match #${item.matchNumber}` : ''}
                      </h3>

                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-amber-400" /> {item.map}
                        </span>
                        <span>Team: <strong className="text-white">{item.teamName}</strong></span>
                        {item.ffIgn && (
                          <span>
                            FF ID: <strong className="text-cyan-300">{item.ffIgn}</strong>
                            {item.ffUid ? ` (${item.ffUid})` : ''}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="text-right tabular-nums">
                      {item.prizeTokens > 0 ? (
                        <p className="font-display text-2xl font-black text-emerald-300">
                          +{item.prizeTokens} A Won
                        </p>
                      ) : item.refundedTokens > 0 ? (
                        <p className="font-display text-xl font-bold text-amber-300">
                          +{item.refundedTokens} {item.refundCurrency ?? 'A'} Refunded
                        </p>
                      ) : item.entryAmount > 0 ? (
                        <p className="font-display text-xl font-bold text-rose-300">
                          -{item.entryAmount} {item.entryCurrency} Entry
                        </p>
                      ) : (
                        <p className="font-display text-lg font-bold text-cyan-300">FREE ENTRY</p>
                      )}
                      <p className="font-mono text-[11px] text-slate-400">
                        Net: {netAmount >= 0 ? `+${netAmount}` : netAmount} Tokens
                      </p>
                    </div>
                  </div>

                  {/* Detailed A-Z Metrics Grid */}
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-5">
                    <div>
                      <span className="text-slate-500">Entry Paid</span>
                      <p className="font-mono font-bold text-slate-200">
                        {item.entryAmount > 0 ? `${item.entryAmount} ${item.entryCurrency} Tokens` : 'Free'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Pose / Placement</span>
                      <p className="font-mono font-bold text-amber-300">
                        {item.placement !== null ? `#${item.placement}` : 'Pending'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Kills / Points</span>
                      <p className="font-mono font-bold text-cyan-300">
                        <Crosshair className="mr-1 inline h-3 w-3" />
                        {item.kills ?? 0} Kills &bull; {item.totalPoints ?? 0} pts
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Prize / Refund</span>
                      <p className="font-mono font-bold text-emerald-300">
                        <Coins className="mr-1 inline h-3 w-3" />
                        {item.prizeTokens > 0
                          ? `+${item.prizeTokens} A`
                          : item.refundedTokens > 0
                            ? `+${item.refundedTokens} ${item.refundCurrency ?? 'A'}`
                            : '0'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Joined / Match Status</span>
                      <p className="font-mono text-slate-300" suppressHydrationWarning>
                        {item.matchStatus} &bull; {formatDateTime(item.scheduledAt || item.joinedAt, locale)}
                      </p>
                    </div>
                  </div>

                  {item.note && (
                    <p className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-300">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{item.note}</span>
                    </p>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
