'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowUpDown,
  CalendarPlus,
  ChevronDown,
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
import { useRouter, usePathname } from '@/i18n/navigation';
import type { TournamentWithSlots } from '@/types/database';
import { TournamentCard } from './tournament-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  deleteClientCookie,
  readJsonCookie,
  writeJsonCookie,
} from '@/lib/utilities/client-cookies';

const EXPLORER_FILTER_COOKIE = 'ax_explorer_filters';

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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    const hasInitialUrlFilters =
      Boolean(initialSearch) ||
      initialMode !== 'all' ||
      initialGameMode !== 'all' ||
      initialStatus !== 'all' ||
      initialSort !== 'soonest';
    if (hasInitialUrlFilters) {
      writeJsonCookie(
        EXPLORER_FILTER_COOKIE,
        {
          search: initialSearch,
          mode: initialMode,
          gameMode: initialGameMode,
          status: initialStatus,
          sort: initialSort,
        },
        14
      );
      return;
    }
    const saved = readJsonCookie<{
      search?: string;
      mode?: string;
      gameMode?: string;
      status?: string;
      sort?: string;
    }>(EXPLORER_FILTER_COOKIE);
    if (!saved) return;
    const params = new URLSearchParams();
    if (saved.search) params.set('search', saved.search);
    if (saved.mode && saved.mode !== 'all') params.set('mode', saved.mode);
    if (saved.gameMode && saved.gameMode !== 'all') params.set('gameMode', saved.gameMode);
    if (saved.status && saved.status !== 'all') params.set('status', saved.status);
    if (saved.sort && saved.sort !== 'soonest') params.set('sort', saved.sort);
    const qs = params.toString();
    if (qs) {
      router.replace(`${pathname}?${qs}#tournaments-results`);
    }
  }, [initialSearch, initialMode, initialGameMode, initialStatus, initialSort, pathname, router]);

  const activeAdvancedCount =
    (mode !== 'all' ? 1 : 0) +
    (gameMode !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (sort !== 'soonest' ? 1 : 0);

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
    } else {
      deleteClientCookie(EXPLORER_FILTER_COOKIE);
    }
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
        className="space-y-4 rounded-2xl border border-white/[0.07] bg-[#0B101C]/95 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
            <SlidersHorizontal className="h-4 w-4 text-amber-400" />
            <span>Active Lobbies Only ({total} Open / Upcoming)</span>
          </div>
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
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
                  className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider transition sm:py-1 ${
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

        <div className="flex items-center gap-2 md:hidden">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="h-10 border-amber-400/30 bg-slate-950/90 pl-9"
            />
          </div>
          <Button type="submit" size="sm" className="ax-ff-btn-gold h-10 shrink-0 border-0 px-3">
            Go
          </Button>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-amber-400/35 bg-slate-950/90 px-2.5 text-xs font-semibold text-amber-200"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
            <span>{activeAdvancedCount > 0 ? activeAdvancedCount : 'Filter'}</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} gap-3 md:grid md:grid-cols-6`}>
          <div className="relative hidden gap-2 md:col-span-2 md:flex">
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
                  deleteClientCookie(EXPLORER_FILTER_COOKIE);
                  router.push(`${pathname}#tournaments-results`);
                }}
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
          </div>

          <EsportsSelect
            ariaLabel={t('filters.mode')}
            value={mode}
            onChange={(val) => {
              setMode(val);
              applyFilters({ mode: val, page: 1 });
            }}
            accentClass="border-amber-400/35 hover:border-amber-400/70"
            leadingIcon={<Users className="h-4 w-4 text-amber-400" />}
            options={[
              { value: 'all', label: `${t('filters.mode')}: ${tCommon('all')}`, icon: <Users className="h-4 w-4 text-amber-400" /> },
              { value: 'solo', label: t('modes.solo'), hint: '1v1 (2P) or Solo BR (48P)' },
              { value: 'duo', label: t('modes.duo'), hint: '2v2 (4P) or Duo BR (24 Teams)' },
              { value: 'squad', label: t('modes.squad'), hint: '4v4 (8P) or Squad BR (12 Teams)' },
              { value: 'custom', label: t('modes.custom'), hint: 'Custom room specs' },
            ]}
          />

          <EsportsSelect
            ariaLabel={t('filters.gameMode')}
            value={gameMode}
            onChange={(val) => {
              setGameMode(val);
              applyFilters({ gameMode: val, page: 1 });
            }}
            accentClass="border-cyan-400/35 hover:border-cyan-400/70"
            leadingIcon={<Swords className="h-4 w-4 text-cyan-400" />}
            options={[
              { value: 'all', label: `${t('filters.gameMode')}: ${tCommon('all')}`, icon: <Swords className="h-4 w-4 text-cyan-400" /> },
              { value: 'custom', label: t('gameModes.custom'), hint: '1v1 Lone Wolf (2P) & Custom', icon: <Sparkles className="h-4 w-4 text-violet-300" /> },
              { value: 'cs_rank', label: t('gameModes.cs_rank'), hint: '8 Players • 4 vs 4 Clash', icon: <Crosshair className="h-4 w-4 text-orange-400" /> },
              { value: 'br_rank', label: t('gameModes.br_rank'), hint: '48 Players • Survival BR', icon: <Shield className="h-4 w-4 text-amber-300" /> },
              { value: 'battle_royale', label: t('gameModes.battle_royale'), hint: '48 Players • Full Map', icon: <Trophy className="h-4 w-4 text-yellow-300" /> },
              { value: 'clash_squad', label: t('gameModes.clash_squad'), hint: '8 Players • Team vs Team 4v4', icon: <Flame className="h-4 w-4 text-rose-400" /> },
            ]}
          />

          <EsportsSelect
            ariaLabel={t('filters.status')}
            value={status}
            onChange={(val) => {
              setStatus(val);
              applyFilters({ status: val, page: 1 });
            }}
            accentClass="border-rose-400/35 hover:border-rose-400/70"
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
            accentClass="border-emerald-400/35 hover:border-emerald-400/70"
            leadingIcon={<ArrowUpDown className="h-4 w-4 text-emerald-400" />}
            options={[
              { value: 'soonest', label: t('filters.sortSoonest'), hint: 'Earliest kickoff first', icon: <Clock3 className="h-4 w-4 text-emerald-400" /> },
              { value: 'newest', label: t('filters.sortNewest'), hint: 'Recently created lobbies', icon: <CalendarPlus className="h-4 w-4 text-cyan-300" /> },
              { value: 'slots', label: t('filters.sortSlots'), hint: 'Most open slots left', icon: <Flame className="h-4 w-4 text-amber-300" /> },
            ]}
          />
        </div>
      </form>

      {items.length === 0 ? (
        <div className="ax-glass-card space-y-2 rounded-xl p-10 text-center text-slate-300">
          <p className="font-display text-lg font-bold text-white">No Active Tournaments Open Right Now</p>
          <p className="text-sm text-slate-400">
            Only live, upcoming, and joinable lobbies are shown here to keep things simple. New matches are scheduled daily!
          </p>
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
