/**
 * File: src/app/[locale]/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale].
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, HomePage.
 * Schemas: Organization, ContactPoint, PostalAddress, WebSite (+5 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  Trophy,
  ChevronRight,
  AlertTriangle,
  Crown,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { HeroDashboardCta } from '@/components/layout/hero-dashboard-cta';
import {
  getPlatformPublicTelemetry,
  listPublicTournaments,
} from '@/features/tournaments/service';
import { compactTournamentListItems, pickLocalized } from '@/lib/utilities/cn';
import { optimizeStaticAssetPath } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { HomeTournamentFilter } from '@/components/tournament/home-tournament-filter';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';
import { HeroReveal } from '@/components/animations/motion-primitives';
import { LiveBroadcastTicker } from '@/components/animations/tournament-hud';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  const title = isHi
    ? 'Squad War — फ्री फायर कस्टम टूर्नामेंट और रूम एरिना'
    : 'Squad War — Free Fire Custom Tournament Arena India';
  const description = isHi
    ? 'सोलो, डुओ और स्क्वाड फ्री फायर कस्टम टूर्नामेंट में भाग लें। सत्यापित UID लॉबी, लाइव लीडरबोर्ड और सुरक्षित मैच रूम टिकट।'
    : 'Join verified Free Fire Solo, Duo & Squad custom tournaments on Squad War. Live leaderboards, anti-bot UID lobbies & secure room tickets.';

  const meta = buildPageMetadata({
    locale,
    pathname: '/',
    title,
    description,
    image: '/images/hero-arena-bg.webp',
  });

  return {
    ...meta,
    title: { absolute: title },
  };
}

async function DeferredTopPlayersSection({ title }: { title: string }) {
  const telemetry = await getPlatformPublicTelemetry();
  return (
    <section className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.03] px-4 py-3.5 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-sky-300" />
            <h2 className="font-display text-sm font-semibold text-white sm:text-base">{title}</h2>
            {telemetry.topPlayers.length === 0 && (
              <span className="text-xs text-slate-400">&bull; Win today to claim #1</span>
            )}
          </div>
          <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs text-sky-300 hover:bg-sky-500/10 hover:text-sky-200" asChild>
            <Link href="/winners">Leaderboard &rarr;</Link>
          </Button>
        </div>

        {telemetry.topPlayers.length > 0 && (
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
            {telemetry.topPlayers.slice(0, 3).map((p, idx) => (
              <div
                key={p.player_id}
                className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0B0F18]/90 px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono font-bold text-sky-300">#{idx + 1}</span>
                  <span className="truncate font-semibold text-white">
                    {p.game_nickname || p.username}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-emerald-300 tabular-nums">
                  {p.wins}W • {p.total_points}p
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

async function DeferredChampionsSection({
  title,
  subtitle,
  viewDetailsLabel,
}: {
  title: string;
  subtitle: string;
  viewDetailsLabel: string;
}) {
  const telemetry = await getPlatformPublicTelemetry();
  if (telemetry.champions.length === 0) return null;
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">{title}</h2>
          <p className="mt-1 text-base text-slate-400">{subtitle}</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/winners">{viewDetailsLabel}</Link>
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {telemetry.champions.map((c) => (
          <div key={`${c.tournament_id}-${c.team_id}`} className="ax-glass-card ax-glow-border rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                <Crown className="h-5 w-5 text-sky-300" />
                {c.team_name}
              </span>
              <Badge variant="default">{c.booyahs} Booyah</Badge>
            </div>
            <p className="mt-2 text-sm text-emerald-300 tabular-nums">
              {c.total_points} Verified Tournament Points
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function HomeRankersSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
      <div className="h-12 animate-pulse rounded-xl border border-white/[0.06] bg-[#0D111A]" />
    </div>
  );
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const supabaseConfigured = getSupabasePublicConfig().configured;
  const [settings, allFeatured] = await Promise.all([
    getPublishedSiteSettings(false),
    listPublicTournaments({ pageSize: 48 }),
  ]);

  const hasAllInMemory = allFeatured.total <= allFeatured.items.length;

  const [openResult, liveResult] = hasAllInMemory
    ? [
        { items: allFeatured.items.filter((t) => t.status === 'registration_open').slice(0, 3) },
        { items: allFeatured.items.filter((t) => t.status === 'live').slice(0, 3) },
      ]
    : await Promise.all([
        listPublicTournaments({ status: 'registration_open', pageSize: 3 }),
        listPublicTournaments({ status: 'live', pageSize: 3 }),
      ]);

  const tHome = await getTranslations('home');
  const tCommon = await getTranslations('common');

  const activeItems = allFeatured.items.filter(
    (t) => t.status === 'registration_open' || t.status === 'live' || t.status === 'published'
  );

  const hero = settings.homepage_config.hero;

  const tickerItems: string[] = [];
  const cmsTicker = pickLocalized(
    locale,
    settings.homepage_config.tickerTextEn,
    settings.homepage_config.tickerTextHi
  );
  if (cmsTicker) tickerItems.push(cmsTicker);
  liveResult.items.forEach((tr) =>
    tickerItems.push(`LIVE NOW: ${pickLocalized(locale, tr.title_en, tr.title_hi)} (${tr.map})`)
  );
  openResult.items.forEach((tr) =>
    tickerItems.push(
      `REGISTRATION OPEN: ${pickLocalized(locale, tr.title_en, tr.title_hi)} • ${tr.remaining_slots} slots left`
    )
  );

  const orderedSections = [...settings.homepage_config.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);

  const sectionTitle = (sec: (typeof orderedSections)[number], defaultTitle: string, defaultSub?: string) => ({
    title: pickLocalized(locale, sec.titleEn, sec.titleHi) || defaultTitle,
    subtitle: pickLocalized(locale, sec.subtitleEn, sec.subtitleHi) || defaultSub || '',
  });

  const renderSection = (sec: (typeof orderedSections)[number]) => {
    switch (sec.id) {
      case 'hero': {
        const rawHeroBg =
          !hero.backgroundImage || hero.backgroundImage === '/images/hero-arena.svg'
            ? '/images/hero-arena-bg.webp'
            : hero.backgroundImage;
        const heroBg = optimizeStaticAssetPath(rawHeroBg);
        const isDefaultHeroArt = heroBg === '/images/hero-arena-bg.webp';
        const rawBadge = pickLocalized(locale, hero.badgeEn, hero.badgeHi);
        const conciseBadge = /free fire custom tournaments/i.test(rawBadge)
          ? locale === 'hi'
            ? 'सीज़न 1 • सत्यापित अरीना'
            : 'SEASON 1 • VERIFIED ARENA'
          : rawBadge;
        const rawHeroDesc = pickLocalized(locale, hero.descriptionEn, hero.descriptionHi);
        const isLegacyVerboseDesc =
          /lock your slots atomically|encrypted room credentials|स्लॉट बुक करें, सुरक्षित रूम विवरण पाएं/i.test(
            rawHeroDesc
          ) || rawHeroDesc.length > 90;
        const conciseDesc = isLegacyVerboseDesc
          ? locale === 'hi'
            ? 'सीट चुनें, रूम ID पाएं और A टोकन जीतें।'
            : 'Pick a seat, unlock Room ID & win A Tokens.'
          : rawHeroDesc;

        return (
          <section
            key="hero"
            className="relative overflow-hidden border-b border-white/[0.08] bg-[#06090F]"
          >
            {isDefaultHeroArt ? (
              <>
                <link
                  rel="preload"
                  as="image"
                  type="image/avif"
                  href="/images/hero-arena-bg-sm.avif"
                  media="(max-width: 640px)"
                  fetchPriority="high"
                />
                <link
                  rel="preload"
                  as="image"
                  type="image/avif"
                  href="/images/hero-arena-bg.avif"
                  media="(min-width: 641px)"
                  fetchPriority="high"
                />
                <picture className="pointer-events-none absolute inset-0 block h-full w-full">
                  <source media="(max-width: 640px)" srcSet="/images/hero-arena-bg-sm.avif" type="image/avif" />
                  <source media="(max-width: 640px)" srcSet="/images/hero-arena-bg-sm.webp" type="image/webp" />
                  <source srcSet="/images/hero-arena-bg.avif" type="image/avif" />
                  <img
                    src="/images/hero-arena-bg.webp"
                    alt=""
                    width={1024}
                    height={576}
                    fetchPriority="high"
                    decoding="async"
                    aria-hidden="true"
                    className="h-full w-full object-cover object-center opacity-50"
                  />
                </picture>
              </>
            ) : (
              <img
                src={heroBg}
                alt=""
                width={1024}
                height={576}
                fetchPriority="high"
                decoding="async"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-50"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#060A13]/80 via-[#070B14]/70 to-[#06090F]" />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.16),transparent_62%)]" />

            <div className="relative mx-auto max-w-4xl px-3.5 py-6 sm:px-6 sm:py-11 lg:px-8">
              <div className="mx-auto max-w-2xl text-center">
                <HeroReveal>
                  <p className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/12 px-3 py-1 text-[11px] font-semibold tracking-wide text-sky-200 backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    <span>{conciseBadge}</span>
                  </p>

                  <h1 className="font-display text-[1.65rem] font-semibold leading-[1.16] tracking-tight text-white sm:text-4xl lg:text-[2.6rem]">
                    {pickLocalized(locale, hero.headingEn, hero.headingHi)}
                  </h1>

                  <p className="mx-auto mt-2 max-w-xl text-xs font-medium text-slate-300/95 sm:text-sm">
                    {conciseDesc}
                  </p>

                  <div className="mt-4 flex flex-col items-stretch justify-center gap-2.5 sm:mt-5 sm:flex-row sm:items-center">
                    <Button
                      size="lg"
                      className="h-11 w-full gap-2 rounded-full border-0 bg-gradient-to-b from-sky-500 to-blue-600 px-6 text-sm font-semibold text-white shadow-[0_12px_28px_-8px_rgba(14,165,233,0.65),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110 sm:w-auto"
                      asChild
                    >
                      <Link href={hero.secondaryCtaHref || '/tournaments'}>
                        <Trophy className="h-4 w-4" />
                        <span>{pickLocalized(locale, hero.secondaryCtaEn, hero.secondaryCtaHi)}</span>
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    <HeroDashboardCta locale={locale} />
                  </div>
                </HeroReveal>
              </div>
            </div>
          </section>
        );
      }

      case 'stats':
      case 'registration_open':
      case 'live_matches':
      case 'upcoming':
      case 'featured':
        // Matches render once in HomeTournamentFilter right below Hero so 1 live match appears in 1 single place.
        return null;

      case 'top_players': {
        const rawHeading = sectionTitle(sec, tHome('sections.topPlayers'), tHome('sections.topPlayersSub'));
        const isLegacyHeading = /top ranked|ranked players|custom lobbies/i.test(
          `${rawHeading.title} ${rawHeading.subtitle}`
        );
        const heading = isLegacyHeading
          ? { title: tHome('sections.topPlayers'), subtitle: tHome('sections.topPlayersSub') }
          : rawHeading;
        return (
          <Suspense key="top_players" fallback={<HomeRankersSkeleton />}>
            <DeferredTopPlayersSection title={heading.title} />
          </Suspense>
        );
      }

      case 'champions': {
        const heading = sectionTitle(sec, tHome('sections.champions'), tHome('sections.championsSub'));
        return (
          <Suspense key="champions" fallback={null}>
            <DeferredChampionsSection
              title={heading.title}
              subtitle={heading.subtitle}
              viewDetailsLabel={tCommon('viewDetails')}
            />
          </Suspense>
        );
      }

      case 'how_it_works':
      case 'announcements':
      case 'faq':
      case 'contact':
        return null;

      default:
        return null;
    }
  };

  const siteUrl = getSiteUrl();
  const supportEmail = settings.contact_config.supportEmail || 'squardsupport@gmail.com';
  const sameAsLinks = [
    settings.social_config?.youtube,
    settings.social_config?.instagram,
    settings.social_config?.discord,
    settings.social_config?.x,
  ].filter((url): url is string => typeof url === 'string' && /^https?:\/\//.test(url));

  const structuredData: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: settings.site_name || 'Squad War',
      alternateName: 'Squad War Arena',
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-512.png`,
      description:
        'Independent competitive Free Fire custom tournament arena in India featuring UID-verified Solo, Duo, Squad 4v4, Clash Squad, and 1v1 Lone Wolf lobbies.',
      email: supportEmail,
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: supportEmail,
        areaServed: 'IN',
        availableLanguage: ['en', 'hi'],
      },
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'IN',
      },
      sameAs: sameAsLinks,
      knowsAbout: [
        'Free Fire Custom Tournaments',
        'Free Fire 1v1 Lone Wolf',
        'Clash Squad 4v4 Custom Rooms',
        'Free Fire Battle Royale Solo Duo Squad',
        'Esports Tournament Arena India',
      ],
      keywords:
        'Squad War, Free Fire Custom Tournaments India, 1v1 Lone Wolf, Clash Squad 4v4, Free Fire Esports',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: settings.site_name || 'Squad War',
      url: `${siteUrl}/${locale}`,
      inLanguage: 'en-IN',
      potentialAction: {
        '@type': 'SearchAction',
        target: `${siteUrl}/en/tournaments?search={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Squad War — Free Fire Custom Tournament Arena',
      url: `${siteUrl}/${locale}`,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Android, Web',
      inLanguage: 'en-IN',
      keywords:
        'Free Fire Custom Tournaments, Solo BR, Duo BR, Squad 4v4, Lone Wolf 1v1, Squad War',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'INR',
        description: 'Free-entry and AR/A Token competitive Free Fire custom lobbies',
      },
    },
  ];

  if (activeItems.length > 0) {
    structuredData.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Active Free Fire Custom Tournaments on Squad War',
      itemListElement: activeItems.slice(0, 10).map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.title_en,
        url: `${siteUrl}/en/tournaments/${item.slug}`,
      })),
    });
  }

  const filterableActiveItems = compactTournamentListItems(activeItems);

  return (
    <div className="overflow-x-clip bg-[#06090F]">
      <LiveSyncListener
        targets={[{ table: 'tournaments' }, { table: 'matches' }, { table: 'registrations' }]}
        pollIntervalMs={60_000}
      />
      <JsonLd data={structuredData} />
      {!supabaseConfigured && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-200 sm:text-sm">
          <AlertTriangle className="mr-1.5 inline h-4 w-4" />
          <strong>{tCommon('setupRequiredTitle')}:</strong> {tCommon('setupRequiredBody')}
        </div>
      )}
      {settings.homepage_config.showTicker !== false && (
        <LiveBroadcastTicker items={tickerItems} liveCount={liveResult.items.length} />
      )}
      {orderedSections.map((sec) => (
        <div key={sec.id}>
          {renderSection(sec)}
          {sec.id === 'hero' && <HomeTournamentFilter tournaments={filterableActiveItems} />}
        </div>
      ))}
    </div>
  );
}
