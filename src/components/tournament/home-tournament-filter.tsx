'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowUpDown,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Coins,
  Crosshair,
  Filter,
  Flame,
  Layers,
  Radio,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Ticket,
  Trophy,
  Zap,
} from 'lucide-react';
import { EsportsSelect } from '@/components/ui/esports-select';
import { Link } from '@/i18n/navigation';
import {
  isActiveUserTournamentStatus,
  resolveEffectiveTournamentStatus,
  sortTournamentsBySoonest,
} from '@/lib/utilities/cn';
import type { TournamentWithSlots } from '@/types/database';
import { TournamentCard } from './tournament-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  deleteClientCookie,
  readJsonCookie,
  writeJsonCookie,
} from '@/lib/utilities/client-cookies';

const HOME_FILTER_COOKIE = 'ax_tourn_filters';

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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = readJsonCookie<{
        search?: string;
        mode?: string;
        gameMode?: string;
        status?: string;
        entryType?: 'all' | 'free' | 'token';
        sort?: 'soonest' | 'newest' | 'slots' | 'prize';
      }>(HOME_FILTER_COOKIE);
      if (saved) {
        if (typeof saved.search === 'string') setSearch(saved.search);
        if (typeof saved.mode === 'string') setMode(saved.mode);
        if (typeof saved.gameMode === 'string') setGameMode(saved.gameMode);
        if (typeof saved.status === 'string') setStatus(saved.status);
        if (saved.entryType === 'free' || saved.entryType === 'token' || saved.entryType === 'all') {
          setEntryType(saved.entryType);
        }
        if (
          saved.sort === 'soonest' ||
          saved.sort === 'newest' ||
          saved.sort === 'slots' ||
          saved.sort === 'prize'
        ) {
          setSort(saved.sort);
        }
      }
      hydratedRef.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (
      !search &&
      mode === 'all' &&
      gameMode === 'all' &&
      status === 'all' &&
      entryType === 'all' &&
      sort === 'soonest'
    ) {
      deleteClientCookie(HOME_FILTER_COOKIE);
      return;
    }
    writeJsonCookie(
      HOME_FILTER_COOKIE,
      { search, mode, gameMode, status, entryType, sort },
      14
    );
  }, [search, mode, gameMode, status, entryType, sort]);

  const activeAdvancedCount =
    (gameMode !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (entryType !== 'all' ? 1 : 0) +
    (sort !== 'soonest' ? 1 : 0);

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
    deleteClientCookie(HOME_FILTER_COOKIE);
  };

  const activeTournaments = useMemo(
    () =>
      tournaments
        .map((item) => ({
          ...item,
          status: resolveEffectiveTournamentStatus(item),
        }))
        .filter((item) => isActiveUserTournamentStatus(item.status)),
    [tournaments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = activeTournaments.filter((item) => {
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
  }, [activeTournaments, search, mode, gameMode, status, entryType, sort]);

  return (
    <section id="home-lobby-filter" className="mx-auto max-w-7xl px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
      <div className="ax-ff-frame space-y-2 rounded-xl p-3 sm:p-3.5">
        {/* Ultra-Compact Header + Inline Mode Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-amber-400/35 bg-amber-500/12 text-amber-300">
              <Filter className="h-3 w-3" />
            </span>
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-white sm:text-base">
              Active Tournaments
            </h2>
            <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 tabular-nums">
              {filtered.length}/{activeTournaments.length}
            </span>
            <div className="hidden flex-wrap items-center gap-1 lg:flex">
              {MODE_PILLS.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setMode(pill.id)}
                  className={`shrink-0 cursor-pointer rounded border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider transition ${
                    mode === pill.id
                      ? 'border-amber-400 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
                      : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px]">
            {hasActiveFilters && (
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={resetFilters}>
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </Button>
            )}
            <Link
              href="/tournaments"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/10 px-2 text-[11px] font-semibold text-cyan-200 transition hover:border-cyan-400 hover:bg-cyan-500/20"
            >
              <span>All Lobbies</span>
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Mode Quick Pills — Compact row on mobile/tablet only */}
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 lg:hidden">
          {MODE_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setMode(pill.id)}
              className={`shrink-0 cursor-pointer rounded border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider transition ${
                mode === pill.id
                  ? 'border-amber-400 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
                  : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Compact Search + Slim Dropdown Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5 sm:hidden">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label="Search tournaments"
                className="h-8 border-amber-400/30 bg-slate-950/90 pl-8 text-[11px]"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-amber-400/35 bg-slate-950/90 px-2 text-[11px] font-semibold text-amber-200 transition hover:border-amber-400"
            >
              <SlidersHorizontal className="h-3 w-3 text-amber-400" />
              <span>Filter{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}</span>
              <ChevronDown className={`h-3 w-3 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} grid-cols-2 gap-1.5 sm:grid sm:grid-cols-3 lg:grid-cols-6`}>
            <div className="relative hidden sm:block lg:col-span-2">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label="Search tournaments"
                className="h-8 border-amber-400/30 bg-slate-950/90 pl-8 text-[11px]"
              />
            </div>

          <EsportsSelect
            compact
            ariaLabel={t('filters.gameMode')}
            value={gameMode}
            onChange={setGameMode}
            accentClass="border-cyan-400/35 hover:border-cyan-400/70"
            leadingIcon={<Swords className="h-3.5 w-3.5 text-cyan-400" />}
            options={[
              { value: 'all', label: `${t('filters.gameMode')}: ${tCommon('all')}`, hint: 'Every Free Fire match type', icon: <Swords className="h-3.5 w-3.5 text-cyan-400" /> },
              { value: 'br_rank', label: t('gameModes.br_rank'), hint: '48 Players • Survival BR', icon: <Shield className="h-3.5 w-3.5 text-amber-300" /> },
              { value: 'cs_rank', label: t('gameModes.cs_rank'), hint: '8 Players • 4 vs 4 Clash', icon: <Crosshair className="h-3.5 w-3.5 text-orange-400" /> },
              { value: 'clash_squad', label: t('gameModes.clash_squad'), hint: '8 Players • Team vs Team 4v4', icon: <Flame className="h-3.5 w-3.5 text-rose-400" /> },
              { value: 'battle_royale', label: t('gameModes.battle_royale'), hint: '48 Players • Full Map', icon: <Trophy className="h-3.5 w-3.5 text-yellow-300" /> },
              { value: 'custom', label: t('gameModes.custom'), hint: '1v1 Lone Wolf (2P) & Custom', icon: <Sparkles className="h-3.5 w-3.5 text-violet-300" /> },
            ]}
          />

          <EsportsSelect
            compact
            ariaLabel={t('filters.status')}
            value={status}
            onChange={setStatus}
            accentClass="border-rose-400/35 hover:border-rose-400/70"
            leadingIcon={<Zap className="h-3.5 w-3.5 text-rose-400" />}
            options={[
              { value: 'all', label: `${t('filters.status')}: Active`, icon: <Zap className="h-3.5 w-3.5 text-rose-400" /> },
              { value: 'registration_open', label: t('statuses.registration_open'), hint: 'Seats available now', icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> },
              { value: 'live', label: t('statuses.live'), hint: 'Matches running live', icon: <Radio className="h-3.5 w-3.5 animate-pulse text-rose-400" /> },
              { value: 'published', label: t('statuses.published'), hint: 'Opening soon', icon: <Clock3 className="h-3.5 w-3.5 text-cyan-400" /> },
            ]}
          />

          <EsportsSelect
            compact
            ariaLabel="Entry Type"
            value={entryType}
            onChange={(v) => setEntryType(v as 'all' | 'free' | 'token')}
            accentClass="border-amber-400/35 hover:border-amber-400/70"
            leadingIcon={<Layers className="h-3.5 w-3.5 text-amber-400" />}
            options={[
              { value: 'all', label: 'Entry: All', hint: 'Free & Token rooms', icon: <Layers className="h-3.5 w-3.5 text-amber-400" /> },
              { value: 'free', label: 'Free Entry (0 Tokens)', hint: 'Zero entry fee lobbies', icon: <Ticket className="h-3.5 w-3.5 text-emerald-400" /> },
              { value: 'token', label: 'Token Entry (A / AR)', hint: 'Win A Token prize pools', icon: <Coins className="h-3.5 w-3.5 text-amber-300" /> },
            ]}
          />

          <EsportsSelect
            compact
            ariaLabel={t('filters.sort')}
            value={sort}
            onChange={(v) => setSort(v as 'soonest' | 'newest' | 'slots' | 'prize')}
            accentClass="border-emerald-400/35 hover:border-emerald-400/70"
            leadingIcon={<ArrowUpDown className="h-3.5 w-3.5 text-emerald-400" />}
            options={[
              { value: 'soonest', label: t('filters.sortSoonest'), hint: 'Earliest kickoff first', icon: <Clock3 className="h-3.5 w-3.5 text-emerald-400" /> },
              { value: 'newest', label: t('filters.sortNewest'), hint: 'Recently created lobbies', icon: <CalendarPlus className="h-3.5 w-3.5 text-cyan-300" /> },
              { value: 'slots', label: t('filters.sortSlots'), hint: 'Most open slots left', icon: <Flame className="h-3.5 w-3.5 text-amber-300" /> },
              { value: 'prize', label: 'Sort: Highest Prize', hint: 'Top A Token reward pools', icon: <Trophy className="h-3.5 w-3.5 text-yellow-300" /> },
            ]}
          />
          </div>
        </div>

        {/* Filtered Results Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2.5 text-center">
            <p className="text-[11px] font-medium text-slate-300 sm:text-xs">
              {hasActiveFilters
                ? 'No active matches match your current filters.'
                : 'No active tournaments open right now — new custom rooms are added daily!'}
            </p>
            {hasActiveFilters && (
              <Button type="button" size="sm" variant="outline" className="mt-2 h-7 text-[11px]" onClick={resetFilters}>
                <RotateCcw className="h-3 w-3" />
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
