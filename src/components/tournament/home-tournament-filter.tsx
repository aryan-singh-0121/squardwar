'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpDown, ChevronDown, ChevronRight, Coins, Filter, Flame, Gamepad2, RotateCcw, Search } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { sortTournamentsBySoonest } from '@/lib/utilities/cn';
import type { TournamentWithSlots } from '@/types/database';
import { TournamentCard } from './tournament-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const MODE_PILLS = [
  { id: 'all', label: 'All Modes' },
  { id: 'solo', label: 'Solo' },
  { id: 'duo', label: 'Duo' },
  { id: 'squad', label: 'Squad' },
  { id: 'custom', label: 'Custom' },
] as const;

export function HomeTournamentFilter({
  tournaments,
}: {
  tournaments: TournamentWithSlots[];
}) {
  const t = useTranslations('tournaments');
  const tCommon = useTranslations('common');

  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<string>('all');
  const [gameMode, setGameMode] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [entryType, setEntryType] = useState<'all' | 'free' | 'token'>('all');
  const [sort, setSort] = useState<'soonest' | 'newest' | 'slots' | 'prize'>('soonest');
  const [showAll, setShowAll] = useState(false);

  const hasActiveFilters =
    search.trim().length > 0 ||
    mode !== 'all' ||
    gameMode !== 'all' ||
    status !== 'all' ||
    entryType !== 'all' ||
    sort !== 'soonest';

  const resetFilters = () => {
    setSearch('');
    setMode('all');
    setGameMode('all');
    setStatus('all');
    setEntryType('all');
    setSort('soonest');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tournaments.filter((item) => {
      if (mode !== 'all' && item.mode !== mode) return false;
      if (gameMode !== 'all' && item.game_mode !== gameMode) return false;
      if (status !== 'all' && item.status !== status) return false;
      if (entryType === 'free' && (item.entry_fee ?? 0) > 0) return false;
      if (entryType === 'token' && (item.entry_fee ?? 0) <= 0) return false;
      if (q) {
        const hay = `${item.title_en} ${item.title_hi} ${item.map} ${item.mode} ${item.game_mode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sort === 'newest') {
      sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    } else if (sort === 'slots') {
      sorted.sort((a, b) => b.remaining_slots - a.remaining_slots);
    } else if (sort === 'prize') {
      sorted.sort((a, b) => (b.winning_prize_tokens ?? 0) - (a.winning_prize_tokens ?? 0));
    } else {
      return sortTournamentsBySoonest(sorted);
    }
    return sorted;
  }, [tournaments, search, mode, gameMode, status, entryType, sort]);

  return (
    <section id="home-lobby-filter" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="ax-ff-frame ax-ff-ember-glow space-y-4 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="warning" className="mb-1.5">
              <Filter className="mr-1 h-3 w-3" />
              LIVE LOBBY FILTER
            </Badge>
            <h2 className="font-display text-2xl font-bold uppercase text-white sm:text-3xl">
              Active Custom Tournaments
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 font-mono font-bold text-amber-200 tabular-nums">
              {filtered.length} / {tournaments.length} Lobbies
            </span>
            <Link
              href="/tournaments"
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 font-semibold text-cyan-200 transition hover:border-cyan-400 hover:bg-cyan-500/20"
            >
              <span>All Lobbies</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
            {hasActiveFilters && (
              <Button type="button" size="sm" variant="outline" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </Button>
            )}
          </div>
        </div>

        {/* Mode Quick Pills */}
        <div className="flex flex-wrap gap-2">
          {MODE_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setMode(pill.id)}
              className={`cursor-pointer rounded-lg border px-3.5 py-1.5 font-display text-xs font-bold uppercase tracking-wider transition ${
                mode === pill.id
                  ? 'border-amber-400 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md'
                  : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search + Styled Esports Dropdown Filters */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label="Search tournaments"
              className="h-10 border-amber-400/30 bg-slate-950/90 pl-9"
            />
          </div>

          <div className="relative">
            <Gamepad2 className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-cyan-400" />
            <select
              value={gameMode}
              onChange={(e) => setGameMode(e.target.value)}
              aria-label={t('filters.gameMode')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-cyan-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-cyan-400/60 focus:border-cyan-400 focus:outline-none"
            >
              <option value="all">{t('filters.gameMode')}: {tCommon('all')}</option>
              <option value="br_rank">{t('gameModes.br_rank')}</option>
              <option value="cs_rank">{t('gameModes.cs_rank')}</option>
              <option value="battle_royale">{t('gameModes.battle_royale')}</option>
              <option value="clash_squad">{t('gameModes.clash_squad')}</option>
              <option value="custom">{t('gameModes.custom')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-cyan-300" />
          </div>

          <div className="relative">
            <Flame className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-rose-400" />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label={t('filters.status')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-rose-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-rose-400/60 focus:border-rose-400 focus:outline-none"
            >
              <option value="all">{t('filters.status')}: {tCommon('all')}</option>
              <option value="registration_open">{t('statuses.registration_open')}</option>
              <option value="live">{t('statuses.live')}</option>
              <option value="published">{t('statuses.published')}</option>
              <option value="completed">{t('statuses.completed')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-rose-300" />
          </div>

          <div className="relative">
            <Coins className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-amber-400" />
            <select
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as 'all' | 'free' | 'token')}
              aria-label="Entry Type"
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-amber-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-amber-400/60 focus:border-amber-400 focus:outline-none"
            >
              <option value="all">Entry: All Lobbies</option>
              <option value="free">Free Entry (0 Tokens)</option>
              <option value="token">Token Entry (A / AR)</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-amber-300" />
          </div>

          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-emerald-400" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'soonest' | 'newest' | 'slots' | 'prize')}
              aria-label={t('filters.sort')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-emerald-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-emerald-400/60 focus:border-emerald-400 focus:outline-none"
            >
              <option value="soonest">{t('filters.sortSoonest')}</option>
              <option value="newest">{t('filters.sortNewest')}</option>
              <option value="slots">{t('filters.sortSlots')}</option>
              <option value="prize">Sort: Highest Prize</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-emerald-300" />
          </div>
        </div>

        {/* Filtered Results Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-10 text-center">
            <p className="text-sm text-slate-300">{tCommon('noResults')}</p>
            {hasActiveFilters && (
              <Button type="button" size="sm" variant="outline" className="mt-3" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear Filters</span>
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid gap-5 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {(showAll || hasActiveFilters ? filtered : filtered.slice(0, 9)).map((tournament, idx) => (
                <TournamentCard key={tournament.id} tournament={tournament} index={idx} />
              ))}
            </div>
            {!hasActiveFilters && filtered.length > 9 && (
              <div className="flex justify-center pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowAll((prev) => !prev)}
                >
                  <span>
                    {showAll
                      ? 'Show Top 9 Lobbies'
                      : `Show All ${filtered.length} Active Lobbies`}
                  </span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
