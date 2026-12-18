import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Trophy, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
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
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: t('title'),
            url: `${siteUrl}/${locale}/tournaments`,
            description:
              'Live Solo, Duo, Squad & Clash Squad Free Fire custom tournaments on Squad War with atomic seat locking.',
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
              { '@type': 'ListItem', position: 2, name: t('title'), item: `${siteUrl}/${locale}/tournaments` },
            ],
          },
          ...(items.length > 0
            ? [
                {
                  '@context': 'https://schema.org',
                  '@type': 'ItemList',
                  name: 'Active Free Fire Custom Tournaments',
                  numberOfItems: items.length,
                  itemListElement: items.slice(0, 12).map((item, idx) => ({
                    '@type': 'ListItem',
                    position: idx + 1,
                    name: item.title_en,
                    url: `${siteUrl}/${locale}/tournaments/${item.slug}`,
                  })),
                },
              ]
            : []),
        ]}
      />
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-xs text-slate-400">
        <Link href="/" className="hover:text-cyan-300">
          {locale === 'hi' ? 'होम' : 'Home'}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
        <span className="font-medium text-slate-200">{t('title')}</span>
      </nav>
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

      <nav
        aria-label="Tournament Categories & Guides"
        className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0D1322]/75 px-4 py-3 text-xs text-slate-300"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-white">Modes:</span>
          <Link href="/solo-tournaments" className="text-cyan-300 hover:underline">
            Solo &amp; 1v1
          </Link>
          <Link href="/duo-tournaments" className="text-cyan-300 hover:underline">
            Duo 2v2
          </Link>
          <Link href="/squad-tournaments" className="text-cyan-300 hover:underline">
            Squad 4v4
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/how-to-join" className="text-amber-300 hover:underline">
            How to Join
          </Link>
          <Link href="/rules" className="text-slate-300 hover:text-white hover:underline">
            Fair Play Rules
          </Link>
          <Link href="/winners" className="text-slate-300 hover:text-white hover:underline">
            Daily Winners
          </Link>
        </div>
      </nav>
    </div>
  );
}
