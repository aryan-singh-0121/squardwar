import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  Trophy,
  Zap,
  ChevronRight,
  AlertTriangle,
  Crown,
  LayoutDashboard,
  Wallet,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import {
  getPlatformPublicTelemetry,
  listPublicTournaments,
} from '@/features/tournaments/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { optimizeStaticAssetPath } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { HomeTournamentFilter } from '@/components/tournament/home-tournament-filter';
import { HeroReveal } from '@/components/animations/motion-primitives';
import { LiveBroadcastTicker } from '@/components/animations/tournament-hud';

export const dynamic = 'force-dynamic';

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

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;

  const session = await getAuthSessionContext();
  const isDraftPreview = sp.preview === 'draft' && isAnyAdmin(session.roles);

  const [settings, telemetry, allFeatured] = await Promise.all([
    getPublishedSiteSettings(isDraftPreview),
    getPlatformPublicTelemetry(),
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
  telemetry.announcements.forEach((a) =>
    tickerItems.push(pickLocalized(locale, a.title_en, a.title_hi))
  );

  const steps = settings.homepage_config.steps?.length
    ? settings.homepage_config.steps
    : [1, 2, 3, 4].map((num) => ({
        titleEn: tHome(`steps.step${num}Title`),
        titleHi: tHome(`steps.step${num}Title`),
        descEn: tHome(`steps.step${num}Desc`),
        descHi: tHome(`steps.step${num}Desc`),
      }));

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
        return (
          <section
            key="hero"
            className="relative overflow-hidden border-b border-white/[0.08] bg-[#080B12]"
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
                    className="h-full w-full object-cover object-center opacity-60"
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
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-60"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-[#080B12]/70 via-[#080B12]/65 to-[#080B12]" />

            <div className="relative mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
              <div className="mx-auto max-w-3xl text-center">
                <HeroReveal>
                  <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-[#121723]/90 px-3.5 py-1 text-xs font-semibold text-amber-300">
                    {pickLocalized(locale, hero.badgeEn, hero.badgeHi)}
                  </p>

                  <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
                    {pickLocalized(locale, hero.headingEn, hero.headingHi)}
                  </h1>

                  <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                    {pickLocalized(locale, hero.descriptionEn, hero.descriptionHi)}
                  </p>

                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Button size="lg" className="h-11 gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400 sm:text-base" asChild>
                      <Link href={hero.secondaryCtaHref || '/tournaments'}>
                        <Trophy className="h-4 w-4" />
                        <span>{pickLocalized(locale, hero.secondaryCtaEn, hero.secondaryCtaHi)}</span>
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    {session.user && (
                      <>
                        <Button size="lg" variant="outline" className="h-11 gap-2 rounded-xl border-white/15 bg-[#121723]/90 px-4 text-sm text-white hover:bg-[#192030]" asChild>
                          <Link href="/dashboard">
                            <LayoutDashboard className="h-4 w-4 text-amber-300" />
                            <span>{locale === 'hi' ? 'डैशबोर्ड' : 'Dashboard'}</span>
                          </Link>
                        </Button>
                        <Button size="lg" variant="outline" className="h-11 gap-2 rounded-xl border-white/15 bg-[#121723]/90 px-4 text-sm text-white hover:bg-[#192030]" asChild>
                          <Link href="/dashboard/wallet">
                            <Wallet className="h-4 w-4 text-emerald-300" />
                            <span>{locale === 'hi' ? 'वॉलेट' : 'Wallet'}</span>
                          </Link>
                        </Button>
                      </>
                    )}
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
          <section key="top_players" className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <h2 className="font-display text-sm font-bold text-white sm:text-base">
                    {heading.title}
                  </h2>
                  {telemetry.topPlayers.length === 0 && (
                    <span className="text-xs text-slate-400">&bull; Win today to claim #1</span>
                  )}
                </div>
                <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs text-amber-300 hover:text-amber-200" asChild>
                  <Link href="/winners">Leaderboard &rarr;</Link>
                </Button>
              </div>

              {telemetry.topPlayers.length > 0 && (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                  {telemetry.topPlayers.slice(0, 3).map((p, idx) => (
                    <div
                      key={p.player_id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#080B12] px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-bold text-amber-300">#{idx + 1}</span>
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

      case 'champions': {
        if (telemetry.champions.length === 0) return null;
        const heading = sectionTitle(sec, tHome('sections.champions'), tHome('sections.championsSub'));
        return (
          <section key="champions" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {heading.title}
                </h2>
                <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/winners">{tCommon('viewDetails')}</Link>
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {telemetry.champions.map((c) => (
                <div key={`${c.tournament_id}-${c.team_id}`} className="ax-glass-card ax-glow-border rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-display text-xl font-bold text-white">
                      <Crown className="h-5 w-5 text-amber-400" />
                      {c.team_name}
                    </span>
                    <Badge variant="purple">{c.booyahs} Booyah</Badge>
                  </div>
                  <p className="mt-2 text-sm text-cyan-300 tabular-nums">
                    {c.total_points} Verified Tournament Points
                  </p>
                </div>
              ))}
            </div>
          </section>
        );
      }

      case 'how_it_works': {
        const heading = sectionTitle(sec, tHome('sections.howItWorks'));
        return (
          <section key="how_it_works" className="mx-auto max-w-7xl px-4 py-3 pb-6 sm:px-6 lg:px-8">
            <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] px-3.5 py-2.5 sm:px-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-white sm:text-base">
                  {heading.title}
                </h2>
                <Link
                  href="/how-to-join"
                  className="text-xs font-medium text-amber-300 transition hover:text-amber-200"
                >
                  Guide &rarr;
                </Link>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
                {steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#080B12] px-2.5 py-2"
                  >
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-400/15 font-mono text-[10px] font-bold text-amber-300">
                      0{idx + 1}
                    </span>
                    <span className="text-[11px] font-semibold leading-tight text-slate-200 sm:text-xs">
                      {pickLocalized(locale, step.titleEn, step.titleHi)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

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
        addressLocality: 'New Delhi',
        addressRegion: 'Delhi',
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

  return (
    <div className="overflow-x-clip">
      <JsonLd data={structuredData} />
      {!session.configured && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-xs text-amber-200 sm:text-sm">
          <AlertTriangle className="mr-1.5 inline h-4 w-4" />
          <strong>{tCommon('setupRequiredTitle')}:</strong> {tCommon('setupRequiredBody')}
        </div>
      )}
      {isDraftPreview && (
        <div className="border-b border-violet-500/40 bg-violet-500/20 px-4 py-2 text-center text-xs font-semibold text-violet-200">
          <Zap className="mr-1 inline h-3.5 w-3.5" />
          CMS DRAFT PREVIEW MODE (Visible to Administrators Only)
        </div>
      )}
      {settings.homepage_config.showTicker !== false && (
        <LiveBroadcastTicker items={tickerItems} liveCount={telemetry.liveMatches} />
      )}
      {orderedSections.map((sec) => (
        <div key={sec.id}>
          {renderSection(sec)}
          {sec.id === 'hero' && <HomeTournamentFilter tournaments={activeItems} />}
        </div>
      ))}

      <section
        aria-label="Free Fire Custom Tournament Guide"
        className="mx-auto max-w-7xl px-4 pb-8 pt-2 sm:px-6 lg:px-8"
      >
        <div className="rounded-2xl border border-white/10 bg-[#0d111a]/90 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl space-y-1.5">
              <h2 className="font-display text-base font-bold text-white sm:text-lg">
                Free Fire Custom Tournament Arena India — Verified UIDs &amp; Fair Play
              </h2>
              <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                Squad War organizes daily Free Fire Solo Battle Royale, Duo, 4v4 Clash Squad, and
                1v1 Lone Wolf custom rooms across Bermuda, Purgatory, Kalahari, Alpine, and
                Nexterra. Players reserve seats with verified Free Fire UIDs, receive encrypted Room
                ID and Password alerts before drop time, compete fairly using play-only AR Tokens,
                and earn withdrawable A Tokens backed by immutable result logs and support at{' '}
                {supportEmail}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <Link
                href="/tournaments"
                className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-amber-200 transition hover:bg-amber-500/20"
              >
                All Lobbies
              </Link>
              <Link
                href="/winners"
                className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-slate-200 transition hover:border-amber-400/30 hover:text-white"
              >
                Daily Winners
              </Link>
              <Link
                href="/how-to-join"
                className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-slate-200 transition hover:border-amber-400/30 hover:text-white"
              >
                How to Join
              </Link>
              <Link
                href="/rules"
                className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-slate-200 transition hover:border-amber-400/30 hover:text-white"
              >
                Fair Play Rules
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
