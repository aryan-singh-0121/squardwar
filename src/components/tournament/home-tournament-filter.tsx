'use client';

/**
 * File: src/components/tournament/home-tournament-filter.tsx
 * Purpose: Tournament UI client component handling lobby cards, filtering, seat maps, or enrollment.
 * Exports: HomeTournamentFilter.
 * Key internal imports: @/i18n/navigation, @/types/database, @/components/ui/input, @/components/ui/but...
 * Client Component ('use client') | Hooks: useState, useEffect, useMemo, useTranslations.
 * Scope: Rendered on /, /tournaments, /[slug] detail pages, and mode-specific SEO landing views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowUpDown,
  Check,
  ChevronRight,
  Coins,
  Crosshair,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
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

type FilterCategory = 'mode' | 'gameMode' | 'status' | 'entryType' | 'sort';

const CATEGORY_TABS: Array<{ id: FilterCategory; label: string; icon: typeof Users }> = [
  { id: 'mode', label: 'Match Mode', icon: Users },
  { id: 'gameMode', label: 'Game Map', icon: Crosshair },
  { id: 'status', label: 'Status', icon: Zap },
  { id: 'entryType', label: 'Entry Type', icon: Coins },
  { id: 'sort', label: 'Sort By', icon: ArrowUpDown },
];

export function HomeTournamentFilter({
  tournaments,
}: {
  tournaments: TournamentWithSlots[];
}) {
  const t = useTranslations('tournaments');
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const [gameMode, setGameMode] = useState('all');
  const [status, setStatus] = useState('all');
  const [entryType, setEntryType] = useState<'all' | 'free' | 'token'>('all');
  const [sort, setSort] = useState<'soonest' | 'newest' | 'slots' | 'prize'>('soonest');
  const [showAll, setShowAll] = useState(false);

  // Flipkart-style filter drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('mode');
  const [draftMode, setDraftMode] = useState('all');
  const [draftGameMode, setDraftGameMode] = useState('all');
  const [draftStatus, setDraftStatus] = useState('all');
  const [draftEntryType, setDraftEntryType] = useState<'all' | 'free' | 'token'>('all');
  const [draftSort, setDraftSort] = useState<'soonest' | 'newest' | 'slots' | 'prize'>('soonest');
  const [cookiesReady, setCookiesReady] = useState(false);

  useEffect(() => {
    const saved = readJsonCookie<{
      search?: string;
      mode?: string;
      gameMode?: string;
      status?: string;
      entryType?: 'all' | 'free' | 'token';
      sort?: 'soonest' | 'newest' | 'slots' | 'prize';
    }>(HOME_FILTER_COOKIE);
    const timer = setTimeout(() => {
      if (saved) {
        if (saved.search) setSearch(saved.search);
        if (saved.mode) setMode(saved.mode);
        if (saved.gameMode) setGameMode(saved.gameMode);
        if (saved.status) setStatus(saved.status);
        if (saved.entryType) setEntryType(saved.entryType);
        if (saved.sort) setSort(saved.sort);
      }
      setCookiesReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    mode !== 'all' ||
    gameMode !== 'all' ||
    status !== 'all' ||
    entryType !== 'all' ||
    sort !== 'soonest';

  useEffect(() => {
    if (!cookiesReady) return;
    if (hasActiveFilters) {
      writeJsonCookie(HOME_FILTER_COOKIE, { search, mode, gameMode, status, entryType, sort }, 14);
    } else {
      deleteClientCookie(HOME_FILTER_COOKIE);
    }
  }, [cookiesReady, hasActiveFilters, search, mode, gameMode, status, entryType, sort]);

  const activeFilterCount =
    (mode !== 'all' ? 1 : 0) +
    (gameMode !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (entryType !== 'all' ? 1 : 0) +
    (sort !== 'soonest' ? 1 : 0);

  const openFilterDrawer = () => {
    setDraftMode(mode);
    setDraftGameMode(gameMode);
    setDraftStatus(status);
    setDraftEntryType(entryType);
    setDraftSort(sort);
    setDrawerOpen(true);
  };

  const applyDrawerFilters = () => {
    setMode(draftMode);
    setGameMode(draftGameMode);
    setStatus(draftStatus);
    setEntryType(draftEntryType);
    setSort(draftSort);
    setDrawerOpen(false);
  };

  const resetFilters = () => {
    setSearch('');
    setMode('all');
    setGameMode('all');
    setStatus('all');
    setEntryType('all');
    setSort('soonest');
    setDraftMode('all');
    setDraftGameMode('all');
    setDraftStatus('all');
    setDraftEntryType('all');
    setDraftSort('soonest');
    setShowAll(false);
    deleteClientCookie(HOME_FILTER_COOKIE);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tournaments.filter((item) => {
      if (mode !== 'all' && item.mode !== mode) return false;
      if (gameMode !== 'all' && item.game_mode !== gameMode) return false;
      if (status !== 'all' && item.status !== status) return false;
      const fee = item.entry_fee ?? 0;
      if (entryType === 'free' && fee > 0) return false;
      if (entryType === 'token' && fee <= 0) return false;
      if (q) {
        const hay = `${item.title_en} ${item.title_hi} ${item.map} ${item.mode} ${item.game_mode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sort === 'prize') {
        const prizeA = Number(a.winning_prize_tokens ?? 0);
        const prizeB = Number(b.winning_prize_tokens ?? 0);
        return prizeB - prizeA;
      }
      if (sort === 'newest') {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      if (sort === 'slots') {
        return b.remaining_slots - a.remaining_slots;
      }
      return new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    });
  }, [tournaments, search, mode, gameMode, status, entryType, sort]);

  const activeCategoryOptions = useMemo(() => {
    switch (activeCategory) {
      case 'mode':
        return {
          current: draftMode,
          set: setDraftMode,
          options: [
            { value: 'all', label: 'All Match Modes' },
            { value: 'solo', label: 'Solo (1v1)' },
            { value: 'duo', label: 'Duo (2v2)' },
            { value: 'squad', label: 'Squad (4v4)' },
            { value: 'custom', label: 'Custom Room' },
          ],
        };
      case 'gameMode':
        return {
          current: draftGameMode,
          set: setDraftGameMode,
          options: [
            { value: 'all', label: 'All Game Modes' },
            { value: 'battle_royale', label: 'Battle Royale (BR)' },
            { value: 'br_rank', label: 'BR Ranked' },
            { value: 'clash_squad', label: 'Clash Squad (CS)' },
            { value: 'cs_rank', label: 'CS Ranked' },
            { value: 'custom', label: 'Custom Arena' },
          ],
        };
      case 'status':
        return {
          current: draftStatus,
          set: setDraftStatus,
          options: [
            { value: 'all', label: 'All Active Lobbies' },
            { value: 'registration_open', label: t('statuses.registration_open') },
            { value: 'live', label: t('statuses.live') },
            { value: 'published', label: t('statuses.published') },
          ],
        };
      case 'entryType':
        return {
          current: draftEntryType,
          set: (val: string) => setDraftEntryType(val as 'all' | 'free' | 'token'),
          options: [
            { value: 'all', label: 'All Entry Types' },
            { value: 'free', label: 'Free Entry (0 Tokens)' },
            { value: 'token', label: 'Token Entry (A / AR)' },
          ],
        };
      case 'sort':
        return {
          current: draftSort,
          set: (val: string) => setDraftSort(val as 'soonest' | 'newest' | 'slots' | 'prize'),
          options: [
            { value: 'soonest', label: t('filters.sortSoonest') },
            { value: 'newest', label: t('filters.sortNewest') },
            { value: 'slots', label: t('filters.sortSlots') },
            { value: 'prize', label: 'Highest A-Token Prize' },
          ],
        };
    }
  }, [activeCategory, draftEntryType, draftGameMode, draftMode, draftSort, draftStatus, t]);

  return (
    <section id="home-lobby-filter" className="mx-auto max-w-7xl px-3 pb-6 pt-3 sm:px-6 lg:px-8">
      <div className="space-y-3.5 rounded-2xl border border-sky-400/20 bg-[radial-gradient(ellipse_at_top_left,rgba(56,189,248,0.12),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(16,185,129,0.09),transparent_52%),linear-gradient(180deg,rgba(15,20,30,0.94)_0%,rgba(8,10,16,0.98)_100%)] p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:space-y-4 sm:p-5">
        {/* Mobile-friendly Search + Filter Toolbar */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center justify-between gap-2 sm:contents">
            <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200 sm:order-1">
              <Trophy className="h-3.5 w-3.5 text-sky-300" />
              <span>
                {filtered.length}/{tournaments.length} Live
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:order-4">
              {hasActiveFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={resetFilters}
                  className="h-9 shrink-0 px-2.5 text-xs text-rose-300 hover:bg-rose-500/10"
                  aria-label="Reset filters"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 shrink-0 rounded-xl border-sky-400/35 bg-gradient-to-b from-sky-500/20 to-blue-600/20 px-3 text-xs font-semibold text-sky-200 hover:border-sky-400/65 hover:text-white"
                asChild
              >
                <Link href="/tournaments">
                  <span>All</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="flex flex-1 items-center gap-2 sm:order-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tournament or map..."
                aria-label="Search tournaments"
                className="h-9 rounded-xl border-white/10 bg-[#070B14] pl-9 text-xs text-white placeholder:text-slate-500"
              />
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={openFilterDrawer}
              className="h-9 shrink-0 gap-1.5 rounded-xl border-sky-400/35 bg-sky-500/12 px-3 text-xs font-semibold text-sky-100 hover:border-sky-400/65 hover:bg-sky-500/20"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-300" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-400 px-1 text-[10px] font-bold text-slate-950">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </div>
        </div>

        {/* Filtered Results Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] bg-[#070B14]/80 px-4 py-4 text-center">
            <p className="text-xs font-medium text-slate-300">
              {hasActiveFilters
                ? 'No active matches match your selected filters.'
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
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {(showAll || hasActiveFilters ? filtered : filtered.slice(0, 9)).map((tournament, idx) => (
                <TournamentCard key={tournament.id} tournament={tournament} index={idx} />
              ))}
            </div>
            {!hasActiveFilters && filtered.length > 9 && (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full border-sky-400/40 bg-sky-500/12 px-4 text-xs font-semibold text-sky-200 hover:border-sky-400/70 hover:bg-sky-500/22 hover:text-white"
                  onClick={() => setShowAll((prev) => !prev)}
                >
                  <span>
                    {showAll
                      ? 'Show Top 9'
                      : `Show All ${filtered.length} Active`}
                  </span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Flipkart-style Split Category/Option Filter Sheet */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Tournament Filters"
        >
          <div className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[#0B101C] shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-sky-300" />
                <span className="font-display text-sm font-bold uppercase tracking-wider text-white">
                  Filter Tournaments
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close filters"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid min-h-[260px] flex-1 grid-cols-12 overflow-hidden">
              {/* Left Category Rail (Flipkart style) */}
              <div className="col-span-5 overflow-y-auto border-r border-white/10 bg-[#070B14] sm:col-span-4">
                {CATEGORY_TABS.map((cat) => {
                  const selected = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`flex w-full cursor-pointer items-center gap-2 border-l-2 px-3 py-3 text-left text-xs font-semibold transition ${
                        selected
                          ? 'border-sky-400 bg-[#0B101C] text-white'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <cat.icon className={`h-3.5 w-3.5 shrink-0 ${selected ? 'text-sky-300' : 'text-slate-500'}`} />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Right Option Selector */}
              <div className="col-span-7 space-y-2 overflow-y-auto p-3.5 sm:col-span-8 sm:p-4">
                {activeCategoryOptions.options.map((opt) => {
                  const checked = activeCategoryOptions.current === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => activeCategoryOptions.set(opt.value)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${
                        checked
                          ? 'border-sky-400/50 bg-sky-500/12 text-sky-200'
                          : 'border-white/[0.06] bg-[#070B14]/80 text-slate-300 hover:border-white/15 hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {checked && <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#070B14] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetFilters}
                className="text-xs text-slate-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={applyDrawerFilters}
                className="min-w-[130px] rounded-full border-0 bg-gradient-to-b from-sky-500 to-blue-600 text-xs font-semibold text-white hover:brightness-110"
              >
                Apply Filters
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
