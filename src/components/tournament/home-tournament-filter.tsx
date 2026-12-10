'use client';

import { useMemo, useState } from 'react';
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
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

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
              {filtered.length} / {activeTournaments.length} Active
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

        {/* Mode Quick Pills — Horizontally scrollable on phones */}
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {MODE_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setMode(pill.id)}
              className={`shrink-0 cursor-pointer rounded-lg border px-3.5 py-2 font-display text-xs font-bold uppercase tracking-wider transition sm:py-1.5 ${
                mode === pill.id
                  ? 'border-amber-400 bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md'
                  : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search + Mobile Filter Toggle + Styled Esports Dropdown Filters */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 sm:hidden">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label="Search tournaments"
                className="h-10 border-amber-400/30 bg-slate-950/90 pl-9"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/35 bg-slate-950/90 px-3 text-xs font-semibold text-amber-200 transition hover:border-amber-400"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              <span>Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-6`}>
            <div className="relative hidden sm:block lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-amber-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                aria-label="Search tournaments"
                className="h-10 border-amber-400/30 bg-slate-950/90 pl-9"
              />
            </div>

          <EsportsSelect
            ariaLabel={t('filters.gameMode')}
            value={gameMode}
            onChange={setGameMode}
            accentClass="border-cyan-400/35 hover:border-cyan-400/70"
            leadingIcon={<Swords className="h-4 w-4 text-cyan-400" />}
            options={[
              { value: 'all', label: `${t('filters.gameMode')}: ${tCommon('all')}`, hint: 'Every Free Fire match type', icon: <Swords className="h-4 w-4 text-cyan-400" /> },
              { value: 'br_rank', label: t('gameModes.br_rank'), hint: '48 Players • Survival BR', icon: <Shield className="h-4 w-4 text-amber-300" /> },
              { value: 'cs_rank', label: t('gameModes.cs_rank'), hint: '8 Players • 4 vs 4 Clash', icon: <Crosshair className="h-4 w-4 text-orange-400" /> },
              { value: 'clash_squad', label: t('gameModes.clash_squad'), hint: '8 Players • Team vs Team 4v4', icon: <Flame className="h-4 w-4 text-rose-400" /> },
              { value: 'battle_royale', label: t('gameModes.battle_royale'), hint: '48 Players • Full Map', icon: <Trophy className="h-4 w-4 text-yellow-300" /> },
              { value: 'custom', label: t('gameModes.custom'), hint: '1v1 Lone Wolf (2P) & Custom', icon: <Sparkles className="h-4 w-4 text-violet-300" /> },
            ]}
          />

          <EsportsSelect
            ariaLabel={t('filters.status')}
            value={status}
            onChange={setStatus}
            accentClass="border-rose-400/35 hover:border-rose-400/70"
            leadingIcon={<Zap className="h-4 w-4 text-rose-400" />}
            options={[
              { value: 'all', label: `${t('filters.status')}: Active`, icon: <Zap className="h-4 w-4 text-rose-400" /> },
              { value: 'registration_open', label: t('statuses.registration_open'), hint: 'Seats available now', icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" /> },
              { value: 'live', label: t('statuses.live'), hint: 'Matches running live', icon: <Radio className="h-4 w-4 animate-pulse text-rose-400" /> },
              { value: 'published', label: t('statuses.published'), hint: 'Opening soon', icon: <Clock3 className="h-4 w-4 text-cyan-400" /> },
            ]}
          />

          <EsportsSelect
            ariaLabel="Entry Type"
            value={entryType}
            onChange={(v) => setEntryType(v as 'all' | 'free' | 'token')}
            accentClass="border-amber-400/35 hover:border-amber-400/70"
            leadingIcon={<Layers className="h-4 w-4 text-amber-400" />}
            options={[
              { value: 'all', label: 'Entry: All Lobbies', hint: 'Free & Token rooms', icon: <Layers className="h-4 w-4 text-amber-400" /> },
              { value: 'free', label: 'Free Entry (0 Tokens)', hint: 'Zero entry fee lobbies', icon: <Ticket className="h-4 w-4 text-emerald-400" /> },
              { value: 'token', label: 'Token Entry (A / AR)', hint: 'Win A Token prize pools', icon: <Coins className="h-4 w-4 text-amber-300" /> },
            ]}
          />

          <EsportsSelect
            ariaLabel={t('filters.sort')}
            value={sort}
            onChange={(v) => setSort(v as 'soonest' | 'newest' | 'slots' | 'prize')}
            accentClass="border-emerald-400/35 hover:border-emerald-400/70"
            leadingIcon={<ArrowUpDown className="h-4 w-4 text-emerald-400" />}
            options={[
              { value: 'soonest', label: t('filters.sortSoonest'), hint: 'Earliest kickoff first', icon: <Clock3 className="h-4 w-4 text-emerald-400" /> },
              { value: 'newest', label: t('filters.sortNewest'), hint: 'Recently created lobbies', icon: <CalendarPlus className="h-4 w-4 text-cyan-300" /> },
              { value: 'slots', label: t('filters.sortSlots'), hint: 'Most open slots left', icon: <Flame className="h-4 w-4 text-amber-300" /> },
              { value: 'prize', label: 'Sort: Highest Prize', hint: 'Top A Token reward pools', icon: <Trophy className="h-4 w-4 text-yellow-300" /> },
            ]}
          />
          </div>
        </div>

        {/* Filtered Results Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-10 text-center">
            <p className="text-sm font-medium text-slate-200">
              {hasActiveFilters
                ? 'No active matches match your current filters.'
                : 'No active tournaments open right now — new custom rooms are added daily!'}
            </p>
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
