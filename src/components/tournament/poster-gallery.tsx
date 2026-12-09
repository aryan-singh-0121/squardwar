'use client';

import { useSearchParams } from 'next/navigation';
import { ArrowRight, Crosshair, Flame, ShieldAlert, Trophy } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { ARENAX_CHARACTERS, ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import { EsportsCardMotion, FadeInView } from '@/components/animations/motion-primitives';
import { Badge } from '@/components/ui/badge';

const MODE_CHARACTER_BUTTONS = [
  {
    label: 'Solo vs Solo',
    sub: '1v1 Sniper & Rusher',
    href: '/tournaments?mode=solo#tournaments-results',
    matchType: 'mode' as const,
    matchValue: 'solo',
    char: ARENAX_CHARACTERS.sniper,
    accent: 'from-cyan-500/25 to-slate-900 border-cyan-400/40',
  },
  {
    label: 'Duo Clash',
    sub: '2-Player Squads',
    href: '/tournaments?mode=duo#tournaments-results',
    matchType: 'mode' as const,
    matchValue: 'duo',
    char: ARENAX_CHARACTERS.rusher,
    accent: 'from-violet-500/25 to-slate-900 border-violet-400/40',
  },
  {
    label: 'Squad BR Rank',
    sub: '4-Player Full Map',
    href: '/tournaments?mode=squad#tournaments-results',
    matchType: 'mode' as const,
    matchValue: 'squad',
    char: ARENAX_CHARACTERS.captain,
    accent: 'from-amber-500/25 to-slate-900 border-amber-400/40',
  },
  {
    label: 'CS Rank 4v4',
    sub: 'Close-Range Knockout',
    href: '/tournaments?gameMode=cs_rank#tournaments-results',
    matchType: 'gameMode' as const,
    matchValue: 'cs_rank',
    char: ARENAX_CHARACTERS.striker,
    accent: 'from-orange-500/25 to-slate-900 border-orange-400/40',
  },
  {
    label: 'Booyah! Finals',
    sub: 'Championship Lobbies',
    href: '/tournaments?gameMode=br_rank#tournaments-results',
    matchType: 'gameMode' as const,
    matchValue: 'br_rank',
    char: ARENAX_CHARACTERS.queen,
    accent: 'from-yellow-500/25 to-slate-900 border-yellow-400/45',
  },
  {
    label: 'Custom Rooms',
    sub: 'Lone Wolf & Factory',
    href: '/tournaments?gameMode=custom#tournaments-results',
    matchType: 'gameMode' as const,
    matchValue: 'custom',
    char: ARENAX_CHARACTERS.samurai,
    accent: 'from-rose-500/25 to-slate-900 border-rose-400/40',
  },
];

const FEATURED_FF_STRIP_IDS = [
  'booyah-grand-finals',
  'lone-wolf-1v1',
  'factory-roof-fist',
  'peak-sniper-royale',
];

export function ModeCharacterButtonsBar() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const activeMode = searchParams.get('mode');
  const activeGameMode = searchParams.get('gameMode');

  const scrollToResults = () => {
    if (pathname.startsWith('/tournaments')) {
      setTimeout(() => {
        document.getElementById('tournaments-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 pb-4 sm:px-6 lg:px-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {MODE_CHARACTER_BUTTONS.map((btn) => {
          const isActive =
            (btn.matchType === 'mode' && activeMode === btn.matchValue) ||
            (btn.matchType === 'gameMode' && activeGameMode === btn.matchValue);
          return (
            <Link
              key={btn.label}
              href={btn.href}
              onClick={scrollToResults}
              className={`ax-ff-frame group flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r p-3.5 transition duration-200 hover:-translate-y-1 hover:shadow-[0_12px_28px_-10px_rgba(255,122,0,0.45)] ${btn.accent} ${
                isActive ? 'ring-2 ring-amber-400 shadow-[0_0_24px_-4px_rgba(255,184,0,0.65)]' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <img
                  src={btn.char}
                  alt={btn.label}
                  width={48}
                  height={48}
                  loading="lazy"
                  decoding="async"
                  className="h-12 w-12 rounded-xl border border-amber-400/60 bg-slate-950 object-cover shadow-md transition group-hover:scale-105"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-display text-lg font-bold leading-tight text-white">{btn.label}</p>
                    {isActive && (
                      <span className="rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-slate-950">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">{btn.sub}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-amber-300 transition group-hover:translate-x-1" />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function FreeFireTournamentStrip() {
  const featuredPosters = ARENAX_POSTER_PRESETS.filter((p) =>
    FEATURED_FF_STRIP_IDS.includes(p.id)
  );
  const grandFinals = featuredPosters[0];
  const quickSpotlight = featuredPosters.slice(1);

  return (
    <section className="mb-8 space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        {grandFinals && (
          <Link
            href={`${grandFinals.href}#tournaments-results`}
            className="ax-ff-frame ax-ff-ember-glow group relative flex flex-col overflow-hidden rounded-2xl lg:col-span-7"
          >
            <div className="relative h-56 w-full overflow-hidden sm:h-64">
              <img
                src="/images/hero-arena-bg.webp"
                alt={grandFinals.label}
                width={1024}
                height={576}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover object-center transition duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#08090F] via-[#08090F]/35 to-transparent" />
              <div className="absolute top-3.5 left-4">
                <Badge variant="warning" className="border-amber-400/60 bg-slate-950/85 backdrop-blur-md">
                  <Trophy className="mr-1 h-3 w-3 text-amber-300" />
                  FEATURED BOOYAH EVENT
                </Badge>
              </div>
              <img
                src={grandFinals.characterUrl}
                alt={grandFinals.label}
                width={80}
                height={80}
                loading="lazy"
                decoding="async"
                className="absolute right-4 bottom-4 h-16 w-16 rounded-2xl border-2 border-amber-400 bg-slate-950 object-cover shadow-2xl transition group-hover:scale-110 sm:h-20 sm:w-20"
              />
              <div className="absolute bottom-4 left-4 max-w-[72%]">
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                  {grandFinals.modeLabel}
                </p>
                <h2 className="ax-booyah-text font-display text-2xl font-black uppercase sm:text-3xl">
                  {grandFinals.label}
                </h2>
                <p className="mt-1 text-xs text-slate-200 sm:text-sm">
                  Bermuda &bull; Verified Squad Rooms &bull; Instant A Token Rewards
                </p>
              </div>
            </div>
          </Link>
        )}

        <div className="grid gap-3.5 lg:col-span-5">
          {quickSpotlight.map((poster) => (
            <Link
              key={poster.id}
              href={`${poster.href}#tournaments-results`}
              className="ax-ff-frame group flex items-center gap-3.5 overflow-hidden rounded-xl p-2.5 transition hover:border-amber-400/70 hover:shadow-[0_12px_30px_-14px_rgba(255,122,0,0.5)]"
            >
              <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-lg">
                <img
                  src={poster.url}
                  alt={poster.label}
                  width={128}
                  height={80}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="min-w-0 flex-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  {poster.modeLabel}
                </span>
                <p className="truncate font-display text-lg font-bold text-white">
                  {poster.label}
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-300">
                  <Crosshair className="h-3 w-3" />
                  Filter Lobbies
                </span>
              </div>
              <img
                src={poster.characterUrl}
                alt={poster.label}
                width={48}
                height={48}
                loading="lazy"
                decoding="async"
                className="h-12 w-12 shrink-0 rounded-xl border border-amber-400/60 bg-slate-950 object-cover transition group-hover:scale-105"
              />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

interface GamePostersShowcaseProps {
  modeFilter?: string;
  gameModeFilter?: string;
  searchFilter?: string;
  title?: string;
  subtitle?: string;
  compactContainer?: boolean;
}

export function GamePostersShowcase({
  modeFilter = 'all',
  gameModeFilter = 'all',
  searchFilter = '',
  title = 'Arena Modes & Map Showdowns',
  subtitle = 'Pick your map, form your squad, and enter verified custom lobbies.',
  compactContainer = false,
}: GamePostersShowcaseProps = {}) {
  const normalizedSearch = searchFilter.trim().toLowerCase();

  const filteredPosters = ARENAX_POSTER_PRESETS.filter((poster) => {
    if (modeFilter !== 'all' && poster.modeFilter !== modeFilter) {
      return false;
    }
    if (gameModeFilter !== 'all') {
      const normalizedGameMode =
        gameModeFilter === 'battle_royale'
          ? ['br_rank', 'battle_royale']
          : gameModeFilter === 'clash_squad'
            ? ['cs_rank', 'clash_squad']
            : [gameModeFilter];
      if (!normalizedGameMode.includes(poster.gameModeFilter)) {
        return false;
      }
    }
    if (
      normalizedSearch &&
      !poster.label.toLowerCase().includes(normalizedSearch) &&
      !poster.modeLabel.toLowerCase().includes(normalizedSearch) &&
      !(poster.mapMatch ?? '').toLowerCase().includes(normalizedSearch)
    ) {
      return false;
    }
    return true;
  });

  const displayPosters = filteredPosters.length > 0 ? filteredPosters : ARENAX_POSTER_PRESETS;
  const isFilteredFallback =
    filteredPosters.length === 0 &&
    (modeFilter !== 'all' || gameModeFilter !== 'all' || normalizedSearch.length > 0);

  return (
    <section
      className={
        compactContainer
          ? 'py-10'
          : 'mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8'
      }
    >
      <FadeInView>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1.5 flex items-center gap-2 text-amber-400">
              <Flame className="h-4 w-4" />
              <span className="font-mono text-xs font-bold uppercase tracking-widest">
                BATTLEGROUND TOURNAMENT POSTERS ({displayPosters.length})
              </span>
            </div>
            <h2 className="ax-booyah-text font-display text-3xl font-bold sm:text-4xl">
              {title}
            </h2>
            <p className="mt-1 text-base text-slate-300">{subtitle}</p>
            {isFilteredFallback && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                No single poster matched that exact filter combination — showing all {ARENAX_POSTER_PRESETS.length} featured Free Fire map posters.
              </p>
            )}
          </div>
          <Link
            href="/tournaments"
            className="inline-flex items-center gap-2.5 rounded-xl border border-amber-400/50 bg-gradient-to-r from-[#FF7A00] to-[#FFB800] px-4 py-2 text-sm font-bold text-slate-950 shadow-lg transition hover:brightness-110"
          >
            <img
              src={ARENAX_CHARACTERS.queen}
              alt="All Lobbies"
              width={24}
              height={24}
              loading="lazy"
              decoding="async"
              className="h-6 w-6 rounded-md border border-slate-950/30 object-cover"
            />
            <span>Browse All Lobbies</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {displayPosters.map((poster, idx) => (
            <EsportsCardMotion
              key={poster.id}
              index={idx}
              className="ax-ff-frame group overflow-hidden rounded-2xl transition hover:border-amber-400/65 hover:shadow-[0_18px_40px_-16px_rgba(255,122,0,0.45)]"
            >
              <div className="relative h-52 w-full overflow-hidden">
                <img
                  src={poster.url}
                  alt={poster.label}
                  width={640}
                  height={360}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#08090F] via-[#08090F]/30 to-transparent" />
                <div className="absolute bottom-3.5 left-3.5">
                  <Badge variant="warning">{poster.modeLabel}</Badge>
                </div>
                <img
                  src={poster.characterUrl}
                  alt={poster.label}
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  className="absolute right-3.5 bottom-3 h-14 w-14 rounded-xl border-2 border-amber-400/80 bg-slate-950 object-cover shadow-xl transition group-hover:scale-110"
                />
              </div>

              <div className="p-5">
                <h3 className="font-display text-2xl font-bold text-white">{poster.label}</h3>
                <div className="mt-4">
                  <Link
                    href={poster.href}
                    className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-[var(--ax-primary)] to-[var(--ax-secondary)] px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
                  >
                    <span className="flex items-center gap-2.5">
                      <img
                        src={poster.characterUrl}
                        alt=""
                        width={28}
                        height={28}
                        loading="lazy"
                        decoding="async"
                        className="h-7 w-7 rounded-md border border-slate-950/30 object-cover"
                      />
                      <span>Explore &amp; Join Match</span>
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </EsportsCardMotion>
          ))}
        </div>
      </FadeInView>
    </section>
  );
}
