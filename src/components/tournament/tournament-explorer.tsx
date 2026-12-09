'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpDown, ChevronDown, Flame, Gamepad2, RotateCcw, Search, SlidersHorizontal, Users } from 'lucide-react';
import { useRouter, usePathname } from '@/i18n/navigation';
import type { TournamentWithSlots } from '@/types/database';
import { TournamentCard } from './tournament-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface ExplorerProps {
  items: TournamentWithSlots[];
  total: number;
  currentPage: number;
  pageSize: number;
  initialSearch: string;
  initialMode: string;
  initialGameMode: string;
  initialStatus: string;
  initialSort: string;
}

const MODE_QUICK_CHIPS = [
  { id: 'all', label: 'All Formats' },
  { id: 'solo', label: 'Solo 1v1' },
  { id: 'duo', label: 'Duo 2v2' },
  { id: 'squad', label: 'Squad 4v4' },
  { id: 'custom', label: 'Custom Room' },
] as const;

export function TournamentExplorer({
  items,
  total,
  currentPage,
  pageSize,
  initialSearch,
  initialMode,
  initialGameMode,
  initialStatus,
  initialSort,
}: ExplorerProps) {
  const t = useTranslations('tournaments');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const pathname = usePathname();

  const [search, setSearch] = useState(initialSearch);
  const [mode, setMode] = useState(initialMode);
  const [gameMode, setGameMode] = useState(initialGameMode);
  const [status, setStatus] = useState(initialStatus);
  const [sort, setSort] = useState(initialSort);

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

    const params = new URLSearchParams();
    if (next.search) params.set('search', next.search);
    if (next.mode !== 'all') params.set('mode', next.mode);
    if (next.gameMode !== 'all') params.set('gameMode', next.gameMode);
    if (next.status !== 'all') params.set('status', next.status);
    if (next.sort !== 'soonest') params.set('sort', next.sort);
    if (next.page > 1) params.set('page', String(next.page));

    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}#tournaments-results` : `${pathname}#tournaments-results`);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(search || mode !== 'all' || gameMode !== 'all' || status !== 'all' || sort !== 'soonest');

  return (
    <div id="tournaments-results" className="scroll-mt-20 space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters({ page: 1 });
        }}
        className="ax-ff-frame ax-ff-ember-glow space-y-4 rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <SlidersHorizontal className="h-4 w-4 text-amber-400" />
            <span>Filter &amp; Sort Lobbies ({total} Available)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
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
                  className={`cursor-pointer rounded-full border px-3 py-1 font-display text-xs font-bold uppercase tracking-wider transition ${
                    active
                      ? 'border-amber-300 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-[0_0_14px_rgba(255,184,0,0.45)]'
                      : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-6">
          <div className="relative flex gap-2 md:col-span-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="h-10 border-amber-400/30 bg-slate-950/90 pl-9"
              />
            </div>
            <Button type="submit" size="sm" className="ax-ff-btn-gold h-10 shrink-0 border-0 px-4">
              Search
            </Button>
            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10 shrink-0 border-rose-500/40 px-2.5 text-rose-300 hover:bg-rose-500/15"
                aria-label="Reset filters"
                onClick={() => {
                  setSearch('');
                  setMode('all');
                  setGameMode('all');
                  setStatus('all');
                  setSort('soonest');
                  router.push(`${pathname}#tournaments-results`);
                }}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="relative">
            <Users className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-amber-400" />
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                applyFilters({ mode: e.target.value, page: 1 });
              }}
              aria-label={t('filters.mode')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-amber-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-amber-400/60 focus:border-amber-400 focus:outline-none"
            >
              <option value="all">{t('filters.mode')}: {tCommon('all')}</option>
              <option value="solo">{t('modes.solo')}</option>
              <option value="duo">{t('modes.duo')}</option>
              <option value="squad">{t('modes.squad')}</option>
              <option value="custom">{t('modes.custom')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-amber-300" />
          </div>

          <div className="relative">
            <Gamepad2 className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-cyan-400" />
            <select
              value={gameMode}
              onChange={(e) => {
                setGameMode(e.target.value);
                applyFilters({ gameMode: e.target.value, page: 1 });
              }}
              aria-label={t('filters.gameMode')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-cyan-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-cyan-400/60 focus:border-cyan-400 focus:outline-none"
            >
              <option value="all">{t('filters.gameMode')}: {tCommon('all')}</option>
              <option value="custom">{t('gameModes.custom')}</option>
              <option value="cs_rank">{t('gameModes.cs_rank')}</option>
              <option value="br_rank">{t('gameModes.br_rank')}</option>
              <option value="battle_royale">{t('gameModes.battle_royale')}</option>
              <option value="clash_squad">{t('gameModes.clash_squad')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-cyan-300" />
          </div>

          <div className="relative">
            <Flame className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-rose-400" />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                applyFilters({ status: e.target.value, page: 1 });
              }}
              aria-label={t('filters.status')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-rose-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-rose-400/60 focus:border-rose-400 focus:outline-none"
            >
              <option value="all">{t('filters.status')}: {tCommon('all')}</option>
              <option value="published">{t('statuses.published')}</option>
              <option value="registration_open">{t('statuses.registration_open')}</option>
              <option value="live">{t('statuses.live')}</option>
              <option value="completed">{t('statuses.completed')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-rose-300" />
          </div>

          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-emerald-400" />
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                applyFilters({ sort: e.target.value, page: 1 });
              }}
              aria-label={t('filters.sort')}
              className="h-10 w-full cursor-pointer appearance-none rounded-xl border border-emerald-400/30 bg-slate-950/90 pr-8 pl-9 text-xs font-semibold text-white transition hover:border-emerald-400/60 focus:border-emerald-400 focus:outline-none"
            >
              <option value="soonest">{t('filters.sortSoonest')}</option>
              <option value="newest">{t('filters.sortNewest')}</option>
              <option value="slots">{t('filters.sortSlots')}</option>
            </select>
            <ChevronDown className="pointer-events-none absolute top-3 right-2.5 h-4 w-4 text-emerald-300" />
          </div>
        </div>
      </form>

      {items.length === 0 ? (
        <div className="ax-glass-card rounded-xl p-12 text-center text-slate-400">
          {tCommon('noResults')}
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((tournament, idx) => (
            <TournamentCard key={tournament.id} tournament={tournament} index={idx} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() => applyFilters({ page: currentPage - 1 })}
          >
            {tCommon('back')}
          </Button>
          <span className="text-sm text-slate-400">
            {currentPage} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() => applyFilters({ page: currentPage + 1 })}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
