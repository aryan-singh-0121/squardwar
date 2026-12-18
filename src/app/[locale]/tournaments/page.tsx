import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Trophy } from 'lucide-react';
import { listPublicTournaments } from '@/features/tournaments/service';
import { TournamentExplorer } from '@/components/tournament/tournament-explorer';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';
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
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <LiveSyncListener
        targets={[{ table: 'tournaments' }, { table: 'matches' }, { table: 'registrations' }]}
        pollIntervalMs={25_000}
      />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: t('title'),
          url: `${siteUrl}/${locale}/tournaments`,
        }}
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-6 w-6 text-amber-400" />
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {t('title')}
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0D1322] px-3.5 py-1.5 font-mono text-xs font-semibold text-white">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <span>{total} Active</span>
        </span>
      </div>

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
    </div>
  );
}
