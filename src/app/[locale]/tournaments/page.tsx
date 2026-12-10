import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Flame } from 'lucide-react';
import { listPublicTournaments } from '@/features/tournaments/service';
import { TournamentExplorer } from '@/components/tournament/tournament-explorer';
import {
  FreeFireTournamentStrip,
  GamePostersShowcase,
  ModeCharacterButtonsBar,
} from '@/components/tournament/poster-gallery';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import type { GameMode, TournamentMode, TournamentStatus } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/tournaments',
    title: isHi
      ? 'फ्री फायर कस्टम टूर्नामेंट और लाइव रूम'
      : 'Free Fire Custom Tournaments & Lobbies',
    description: isHi
      ? 'बरमूडा, क्लैश स्क्वाड, लोन वुल्फ 1v1 और कस्टम फ्री फायर टूर्नामेंट खोजें। रियल-टाइम स्लॉट और सुरक्षित रूम पासवर्ड।'
      : 'Browse Solo, Duo, Squad & Clash Squad Free Fire custom tournaments on Squad War. Live slot counters, verified UIDs & 20-minute room release.',
    image: '/images/hero-arena-bg.webp',
  });
}

export default async function TournamentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    search?: string;
    mode?: string;
    gameMode?: string;
    status?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations('tournaments');

  const page = Math.max(1, Number(sp.page ?? '1') || 1);
  const pageSize = 9;
  const search = sp.search ?? '';
  const mode = (sp.mode as TournamentMode | 'all') ?? 'all';
  const gameMode = (sp.gameMode as GameMode | 'all') ?? 'all';
  const rawStatus = sp.status ?? 'all';
  const status: TournamentStatus | 'all' =
    rawStatus === 'registration_open' || rawStatus === 'live' || rawStatus === 'published'
      ? rawStatus
      : 'all';
  const sort = (sp.sort as 'soonest' | 'newest' | 'slots') ?? 'soonest';

  const { items, total } = await listPublicTournaments({
    search,
    mode,
    gameMode,
    status,
    sort,
    page,
    pageSize,
    activeOnly: true,
  });

  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: t('title'),
          url: `${siteUrl}/${locale}/tournaments`,
        }}
      />
      <div className="ax-ff-frame relative mb-6 flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl p-6">
        <img
          src="/images/hero-arena-bg.webp"
          alt=""
          width={1024}
          height={576}
          fetchPriority="high"
          decoding="async"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#07080d]/90 via-[#0d0816]/70 to-[#07080d]/55" />
        <div className="relative z-10">
          <div className="mb-1.5 flex items-center gap-2 text-amber-400">
            <Flame className="h-4 w-4" />
            <span className="font-mono text-xs font-bold uppercase tracking-widest">
              SURVIVOR CUSTOM LOBBIES &bull; BOOYAH ARENA
            </span>
          </div>
          <h1 className="ax-booyah-text font-display text-3xl font-bold sm:text-4xl">
            {t('title')}
          </h1>
          <p className="mt-2 text-sm text-slate-200">{t('subtitle')}</p>
        </div>
        <div className="relative z-10 flex items-center -space-x-2">
          <img
            src={ARENAX_CHARACTERS.queen}
            alt="Booyah Queen"
            width={48}
            height={48}
            className="h-12 w-12 rounded-xl border-2 border-amber-400 bg-slate-950 object-cover shadow-lg"
          />
          <img
            src={ARENAX_CHARACTERS.samurai}
            alt="Samurai Ghost"
            width={48}
            height={48}
            className="h-12 w-12 rounded-xl border-2 border-orange-500 bg-slate-950 object-cover shadow-lg"
          />
          <img
            src={ARENAX_CHARACTERS.sniper}
            alt="Sniper"
            width={48}
            height={48}
            className="h-12 w-12 rounded-xl border-2 border-cyan-400 bg-slate-950 object-cover shadow-lg"
          />
          <img
            src={ARENAX_CHARACTERS.captain}
            alt="Squad Captain"
            width={48}
            height={48}
            className="h-12 w-12 rounded-xl border-2 border-yellow-400 bg-slate-950 object-cover shadow-lg"
          />
        </div>
      </div>

      <div className="-mx-4 mb-6 sm:-mx-6 lg:-mx-8">
        <ModeCharacterButtonsBar />
      </div>

      <FreeFireTournamentStrip />

      <TournamentExplorer
        key={`${search}|${mode}|${gameMode}|${status}|${sort}`}
        items={items}
        total={total}
        currentPage={page}
        pageSize={pageSize}
        initialSearch={search}
        initialMode={mode}
        initialGameMode={gameMode}
        initialStatus={status}
        initialSort={sort}
      />

      <div className="mt-8 border-t border-amber-500/20 pt-2">
        <GamePostersShowcase
          modeFilter={mode}
          gameModeFilter={gameMode}
          searchFilter={search}
          title="Free Fire Map & Mode Posters"
          subtitle="Click any Free Fire tournament poster below to jump straight into matching custom lobbies."
          compactContainer
        />
      </div>
    </div>
  );
}
