'use client';

/**
 * File: src/components/tournament/tournament-explorer.tsx
 * Kya Kam Hai (Job): Tournament UI component (tournament-explorer) managing cards, filters, countdowns, or seat maps.
 * Controls Features: @/components/ui/esports-select, @/types/database, @/components/ui/input.
 * Additional Controls: @/components/ui/button, @/lib/utilities/cn, @/lib/utilities/client-cookies.
 * Exports: TournamentExplorer.
 * Dependencies: react, next/navigation, next-intl, lucide-react, @/components/ui/esports-select (+6 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowUpDown,
  CalendarPlus,
  Clock3,
  Crosshair,
  Flame,
  Radio,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { EsportsSelect } from '@/components/ui/esports-select';
import type { TournamentWithSlots } from '@/types/database';
import { TournamentCard } from './tournament-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { resolveEffectiveTournamentStatus, sortTournamentsBySoonest } from '@/lib/utilities/cn';
import {
  deleteClientCookie,
  readJsonCookie,
  writeJsonCookie,
} from '@/lib/utilities/client-cookies';

const EXPLORER_FILTER_COOKIE = 'ax_explorer_filters';

interface ExplorerProps {
  items: TournamentWithSlots[];
  pageSize?: number;
}

const MODE_QUICK_CHIPS = [
  { id: 'all', label: 'All Formats' },
  { id: 'solo', label: 'Solo 1v1' },
  { id: 'duo', label: 'Duo 2v2' },
  { id: 'squad', label: 'Squad 4v4' },
  { id: 'custom', label: 'Custom Room' },
] as const;

function normalizeStatusParam(raw: string | null): string {
  if (raw === 'registration_open' || raw === 'live' || raw === 'published') return raw;
  return 'all';
}

export function TournamentExplorer({ items, pageSize = 9 }: ExplorerProps) {
  const t = useTranslations('tournaments');
  const tCommon = useTranslations('common');
  const urlSearchParams = useSearchParams();
  const urlQueryKey = urlSearchParams.toString();

  const initialFromUrl = useMemo(() => {
    const sp = new URLSearchParams(urlQueryKey);
    return {
      search: sp.get('search') ?? '',
      mode: sp.get('mode') ?? 'all',
      gameMode: sp.get('gameMode') ?? 'all',
      status: normalizeStatusParam(sp.get('status')),
      sort: sp.get('sort') ?? 'soonest',
      page: Math.max(1, Number(sp.get('page') ?? '1') || 1),
    };
  }, [urlQueryKey]);

  const [search, setSearch] = useState(initialFromUrl.search);
  const [mode, setMode] = useState(initialFromUrl.mode);
  const [gameMode, setGameMode] = useState(initialFromUrl.gameMode);
  const [status, setStatus] = useState(initialFromUrl.status);
  const [sort, setSort] = useState(initialFromUrl.sort);
  const [currentPage, setCurrentPage] = useState(initialFromUrl.page);

  useEffect(() => {
    const hasInitialUrlFilters =
      Boolean(initialFromUrl.search) ||
      initialFromUrl.mode !== 'all' ||
      initialFromUrl.gameMode !== 'all' ||
      initialFromUrl.status !== 'all' ||
      initialFromUrl.sort !== 'soonest';

    if (hasInitialUrlFilters) {
      writeJsonCookie(
        EXPLORER_FILTER_COOKIE,
        {
          search: initialFromUrl.search,
          mode: initialFromUrl.mode,
          gameMode: initialFromUrl.gameMode,
          status: initialFromUrl.status,
          sort: initialFromUrl.sort,
        },
        14
      );
      const syncTimer = window.setTimeout(() => {
        setSearch(initialFromUrl.search);
        setMode(initialFromUrl.mode);
        setGameMode(initialFromUrl.gameMode);
        setStatus(initialFromUrl.status);
        setSort(initialFromUrl.sort);
        setCurrentPage(initialFromUrl.page);
      }, 0);
      return () => window.clearTimeout(syncTimer);
    }

    const saved = readJsonCookie<{
      search?: string;
      mode?: string;
      gameMode?: string;
      status?: string;
      sort?: string;
    }>(EXPLORER_FILTER_COOKIE);
    if (!saved) return;

    const restoredSearch = saved.search ?? '';
    const restoredMode = saved.mode ?? 'all';
    const restoredGameMode = saved.gameMode ?? 'all';
    const restoredStatus = normalizeStatusParam(saved.status ?? null);
    const restoredSort = saved.sort ?? 'soonest';

    const params = new URLSearchParams();
    if (restoredSearch) params.set('search', restoredSearch);
    if (restoredMode !== 'all') params.set('mode', restoredMode);
    if (restoredGameMode !== 'all') params.set('gameMode', restoredGameMode);
    if (restoredStatus !== 'all') params.set('status', restoredStatus);
    if (restoredSort !== 'soonest') params.set('sort', restoredSort);
    const qs = params.toString();
    if (!qs) return;

    const restoreTimer = window.setTimeout(() => {
      setSearch(restoredSearch);
      setMode(restoredMode);
      setGameMode(restoredGameMode);
      setStatus(restoredStatus);
      setSort(restoredSort);
      setCurrentPage(1);
      window.history.replaceState(null, '', `${window.location.pathname}?${qs}#tournaments-results`);
    }, 0);
    return () => window.clearTimeout(restoreTimer);
  }, [initialFromUrl]);

  const applyFilters = (overrides?: Partial<{
    search: string;
    mode: string;
    gameMode: string;
    status: string;
    sort: string;
    page: number;
  }>) => {
    const next = {
      search: overrides?.search ?? search,
      mode: overrides?.mode ?? mode,
      gameMode: overrides?.gameMode ?? gameMode,
      status: overrides?.status ?? status,
      sort: overrides?.sort ?? sort,
      page: overrides?.page ?? 1,
    };

    setSearch(next.search);
    setMode(next.mode);
    setGameMode(next.gameMode);
    setStatus(next.status);
    setSort(next.sort);
    setCurrentPage(next.page);

    const params = new URLSearchParams();
    if (next.search) params.set('search', next.search);
    if (next.mode !== 'all') params.set('mode', next.mode);
    if (next.gameMode !== 'all') params.set('gameMode', next.gameMode);
    if (next.status !== 'all') params.set('status', next.status);
    if (next.sort !== 'soonest') params.set('sort', next.sort);
    if (next.page > 1) params.set('page', String(next.page));

    const qs = params.toString();
    if (qs) {
      writeJsonCookie(
        EXPLORER_FILTER_COOKIE,
        {
          search: next.search,
          mode: next.mode,
          gameMode: next.gameMode,
          status: next.status,
          sort: next.sort,
        },
        14
      );
      window.history.replaceState(null, '', `${window.location.pathname}?${qs}#tournaments-results`);
    } else {
      deleteClientCookie(EXPLORER_FILTER_COOKIE);
      window.history.replaceState(null, '', `${window.location.pathname}#tournaments-results`);
    }
  };

  const { filteredTotal, pagedItems, totalPages, safePage } = useMemo(() => {
    let filtered = items.map((item) => ({
      ...item,
      status: resolveEffectiveTournamentStatus(item),
    }));

    if (mode !== 'all') {
      filtered = filtered.filter((item) => item.mode === mode);
    }
    if (gameMode !== 'all') {
      filtered = filtered.filter((item) => item.game_mode === gameMode);
    }
    if (status !== 'all') {
      filtered = filtered.filter((item) => item.status === status);
    }
    if (search.trim().length > 0) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.title_en.toLowerCase().includes(q) ||
          item.title_hi.toLowerCase().includes(q) ||
          item.map.toLowerCase().includes(q)
      );
    }

    if (sort === 'newest') {
      filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    } else if (sort === 'slots') {
      filtered.sort((a, b) => b.remaining_slots - a.remaining_slots);
    } else {
      filtered = sortTournamentsBySoonest(filtered);
    }

    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const boundedPage = Math.min(Math.max(1, currentPage), pages);
    const from = (boundedPage - 1) * pageSize;

    return {
      filteredTotal: filtered.length,
      pagedItems: filtered.slice(from, from + pageSize),
      totalPages: pages,
      safePage: boundedPage,
    };
  }, [items, mode, gameMode, status, search, sort, currentPage, pageSize]);

  const hasFilters = Boolean(search || mode !== 'all' || gameMode !== 'all' || status !== 'all' || sort !== 'soonest');

  return (
    <div id="tournaments-results" className="scroll-mt-20 space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters({ page: 1 });
        }}
        className="space-y-3.5 rounded-2xl border border-white/10 bg-[#0B101C]/95 p-3.5 shadow-xl sm:p-4"
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-300">
            <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
            <span>Active Lobbies Only ({filteredTotal} Open / Upcoming)</span>
          </div>
          <div className="ax-no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {MODE_QUICK_CHIPS.map((chip) => {
              const active = mode === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setMode(chip.id);
                    applyFilters({ mode: chip.id, page: 1 });
                  }}
                  className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 font-display text-[11px] font-bold uppercase tracking-wider transition ${
                    active
                      ? 'border-sky-400/75 bg-gradient-to-b from-sky-500 to-blue-600 text-white shadow-[0_8px_20px_-6px_rgba(14,165,233,0.55),inset_0_1px_0_rgba(255,255,255,0.28)]'
                      : 'border-white/15 bg-[#090D16] text-slate-200 hover:border-sky-400/55 hover:bg-sky-500/10 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 lg:items-center">
          <div className="flex items-center gap-2 lg:col-span-4">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-sky-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder={t('searchPlaceholder')}
                className="h-10 rounded-xl border-white/15 bg-[#070B14] pl-9 text-xs text-white placeholder:text-slate-400 focus-visible:border-sky-400/60"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-10 shrink-0 rounded-xl border-0 bg-gradient-to-b from-sky-500 to-blue-600 px-4 text-xs font-bold text-white shadow-[0_8px_20px_-6px_rgba(14,165,233,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110"
            >
              Search
            </Button>
            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10 shrink-0 rounded-xl border-rose-400/45 bg-rose-500/10 px-2.5 text-rose-200 hover:bg-rose-500/20"
                aria-label="Reset filters"
                onClick={() => {
                  applyFilters({
                    search: '',
                    mode: 'all',
                    gameMode: 'all',
                    status: 'all',
                    sort: 'soonest',
                    page: 1,
                  });
                }}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-8">
            <EsportsSelect
              ariaLabel={t('filters.mode')}
              value={mode}
              onChange={(val) => {
                setMode(val);
                applyFilters({ mode: val, page: 1 });
              }}
              accentClass="border-sky-400/35 bg-[#090E1A] hover:border-sky-400/75 hover:bg-sky-500/10"
              leadingIcon={<Users className="h-4 w-4 text-sky-400" />}
              options={[
                { value: 'all', label: `${t('filters.mode')}: ${tCommon('all')}`, icon: <Users className="h-4 w-4 text-sky-400" /> },
                { value: 'solo', label: t('modes.solo'), hint: '1v1 • Solo BR' },
                { value: 'duo', label: t('modes.duo'), hint: '2v2 • Duo BR' },
                { value: 'squad', label: t('modes.squad'), hint: '4v4 • Squad BR' },
                { value: 'custom', label: t('modes.custom'), hint: 'Custom specs' },
              ]}
            />

            <EsportsSelect
              ariaLabel={t('filters.gameMode')}
              value={gameMode}
              onChange={(val) => {
                setGameMode(val);
                applyFilters({ gameMode: val, page: 1 });
              }}
              accentClass="border-sky-400/35 bg-[#090E1A] hover:border-sky-400/75 hover:bg-sky-500/10"
              leadingIcon={<Swords className="h-4 w-4 text-cyan-400" />}
              options={[
                { value: 'all', label: `${t('filters.gameMode')}: ${tCommon('all')}`, icon: <Swords className="h-4 w-4 text-cyan-400" /> },
                { value: 'custom', label: t('gameModes.custom'), hint: '1v1 & Custom', icon: <Sparkles className="h-4 w-4 text-violet-300" /> },
                { value: 'cs_rank', label: t('gameModes.cs_rank'), hint: '4v4 Clash', icon: <Crosshair className="h-4 w-4 text-orange-400" /> },
                { value: 'br_rank', label: t('gameModes.br_rank'), hint: '48P Survival', icon: <Shield className="h-4 w-4 text-amber-300" /> },
                { value: 'battle_royale', label: t('gameModes.battle_royale'), hint: '48P Full Map', icon: <Trophy className="h-4 w-4 text-yellow-300" /> },
                { value: 'clash_squad', label: t('gameModes.clash_squad'), hint: '4v4 Team', icon: <Flame className="h-4 w-4 text-rose-400" /> },
              ]}
            />

            <EsportsSelect
              ariaLabel={t('filters.status')}
              value={status}
              onChange={(val) => {
                setStatus(val);
                applyFilters({ status: val, page: 1 });
              }}
              accentClass="border-sky-400/35 bg-[#090E1A] hover:border-sky-400/75 hover:bg-sky-500/10"
              leadingIcon={<Radio className="h-4 w-4 text-rose-400" />}
              options={[
                { value: 'all', label: `${t('filters.status')}: All Active`, icon: <Radio className="h-4 w-4 text-rose-400" /> },
                { value: 'registration_open', label: t('statuses.registration_open'), icon: <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> },
                { value: 'live', label: t('statuses.live'), icon: <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400" /> },
                { value: 'published', label: t('statuses.published'), icon: <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> },
              ]}
            />

            <EsportsSelect
              ariaLabel={t('filters.sort')}
              value={sort}
              onChange={(val) => {
                setSort(val);
                applyFilters({ sort: val, page: 1 });
              }}
              accentClass="border-sky-400/35 bg-[#090E1A] hover:border-sky-400/75 hover:bg-sky-500/10"
              leadingIcon={<ArrowUpDown className="h-4 w-4 text-emerald-400" />}
              options={[
                { value: 'soonest', label: t('filters.sortSoonest'), icon: <Clock3 className="h-4 w-4 text-emerald-400" /> },
                { value: 'newest', label: t('filters.sortNewest'), icon: <CalendarPlus className="h-4 w-4 text-cyan-300" /> },
                { value: 'slots', label: t('filters.sortSlots'), icon: <Flame className="h-4 w-4 text-amber-300" /> },
              ]}
            />
          </div>
        </div>
      </form>

      {pagedItems.length === 0 ? (
        <div className="ax-glass-card space-y-2 rounded-xl p-10 text-center text-slate-300">
          <p className="font-display text-lg font-bold text-white">No Active Matches</p>
          <p className="text-sm text-slate-400">
            New matches are added daily.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {pagedItems.map((tournament, idx) => (
            <TournamentCard key={tournament.id} tournament={tournament} index={idx} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl border-white/15 bg-[#080C17] text-slate-200 hover:border-sky-400/55 hover:bg-sky-500/10 hover:text-white"
            disabled={safePage <= 1}
            onClick={() => applyFilters({ page: safePage - 1 })}
          >
            {tCommon('back')}
          </Button>
          <span className="text-sm text-slate-400">
            {safePage} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl border-white/15 bg-[#080C17] text-slate-200 hover:border-sky-400/55 hover:bg-sky-500/10 hover:text-white"
            disabled={safePage >= totalPages}
            onClick={() => applyFilters({ page: safePage + 1 })}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
