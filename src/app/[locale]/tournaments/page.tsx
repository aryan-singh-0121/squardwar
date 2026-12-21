/**
 * File: src/app/[locale]/tournaments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/tournaments.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, TournamentsPage.
 * Schemas: CollectionPage, BreadcrumbList, ListItem, ItemList.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Trophy, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { listPublicTournaments } from '@/features/tournaments/service';
import { TournamentExplorer } from '@/components/tournament/tournament-explorer';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { compactTournamentListItems } from '@/lib/utilities/cn';
import { JsonLd } from '@/components/seo/json-ld';

export const revalidate = 60;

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
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('tournaments');

  const pageSize = 9;
  const { items, total } = await listPublicTournaments({
    pageSize: 60,
    activeOnly: true,
  });

  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <LiveSyncListener
        targets={[{ table: 'tournaments' }, { table: 'matches' }, { table: 'registrations' }]}
        pollIntervalMs={60_000}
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
          <Trophy className="h-6 w-6 text-sky-400" />
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {t('title')}
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0D1322] px-3.5 py-1.5 font-mono text-xs font-semibold text-white">
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <span>{total} Active</span>
        </span>
      </div>

      <Suspense
        fallback={
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.slice(0, pageSize).map((tournament) => (
              <div key={tournament.id} className="h-72 rounded-xl border border-white/10 bg-[#0B101C]/70 p-4" />
            ))}
          </div>
        }
      >
        <TournamentExplorer items={compactTournamentListItems(items)} pageSize={pageSize} />
      </Suspense>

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
          <Link href="/how-to-join" className="text-sky-300 hover:text-sky-200 hover:underline">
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
