import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  Flame,
  Trophy,
  Users,
  Shield,
  Zap,
  ChevronRight,
  HelpCircle,
  Megaphone,
  Mail,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  Smartphone,
  Lock,
  Crown,
  Download,
} from 'lucide-react';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import { Link } from '@/i18n/navigation';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import {
  getPlatformPublicTelemetry,
  listPublicTournaments,
} from '@/features/tournaments/service';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { ARENAX_CHARACTERS, optimizeStaticAssetPath, resolveTournamentPoster } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TournamentCard } from '@/components/tournament/tournament-card';
import { HomeTournamentFilter } from '@/components/tournament/home-tournament-filter';
import { GamePostersShowcase, ModeCharacterButtonsBar } from '@/components/tournament/poster-gallery';
import {
  BroadcastHudSweep,
  FadeInView,
  HeroReveal,
  LivePulseBeacon,
  OrbitCrestRing,
} from '@/components/animations/motion-primitives';
import {
  AnimatedTelemetryNumber,
  FaqAccordion,
  LiveBroadcastTicker,
  TournamentCountdown,
} from '@/components/animations/tournament-hud';
import { BorderBeam } from '@/components/ui/border-beam';
import { Spotlight } from '@/components/ui/spotlight';
import SpotlightCard from '@/components/SpotlightCard';
import ShinyText from '@/components/ShinyText';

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

  const [openResult, liveResult, upcomingResult] = hasAllInMemory
    ? [
        { items: allFeatured.items.filter((t) => t.status === 'registration_open').slice(0, 3) },
        { items: allFeatured.items.filter((t) => t.status === 'live').slice(0, 3) },
        { items: allFeatured.items.filter((t) => t.status === 'published').slice(0, 3) },
      ]
    : await Promise.all([
        listPublicTournaments({ status: 'registration_open', pageSize: 3 }),
        listPublicTournaments({ status: 'live', pageSize: 3 }),
        listPublicTournaments({ status: 'published', pageSize: 3 }),
      ]);

  const tHome = await getTranslations('home');
  const tCommon = await getTranslations('common');

  const activeItems = allFeatured.items.filter(
    (t) => t.status === 'registration_open' || t.status === 'live' || t.status === 'published'
  );
  const featuredTournaments = allFeatured.items.filter((t) => t.is_featured).slice(0, 3);
  const spotlightTournament =
    activeItems.find((t) => t.slug === settings.homepage_config.featuredTournamentSlug) ??
    openResult.items[0] ??
    liveResult.items[0] ??
    upcomingResult.items[0] ??
    null;

  const hero = settings.homepage_config.hero;
  const heroLayout = settings.homepage_config.heroLayout ?? 'split-spotlight';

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
        const isSplit = heroLayout === 'split-spotlight';
        const rawHeroBg =
          !hero.backgroundImage || hero.backgroundImage === '/images/hero-arena.svg'
            ? '/images/hero-arena-bg.webp'
            : hero.backgroundImage;
        const heroBg = optimizeStaticAssetPath(rawHeroBg);
        return (
          <section
            key="hero"
            className="relative overflow-hidden border-b border-amber-500/20 bg-[#060913]"
          >
            <img
              src={heroBg}
              alt=""
              width={1024}
              height={576}
              fetchPriority="high"
              decoding="async"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#07080d]/95 via-[#090710]/72 to-[#140914]/35" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080d] via-transparent to-[#07080d]/45" />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_35%,rgba(255,122,0,0.2),transparent_48%)]" />
            <Spotlight className="-top-32 -left-10 md:-top-24 md:left-32" fill="#ffb800" />
            <BroadcastHudSweep />

            <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-22 lg:px-8">
              <div className={isSplit ? 'grid items-center gap-10 lg:grid-cols-12' : 'mx-auto max-w-4xl text-center'}>
                <HeroReveal className={isSplit ? 'lg:col-span-7' : ''}>
                  <Badge className="ax-magic-pill mb-5 border-amber-400/40 px-3.5 py-1.5 text-xs font-bold tracking-wider text-amber-200">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <ShinyText
                      text={pickLocalized(locale, hero.badgeEn, hero.badgeHi)}
                      color="#FDE68A"
                      shineColor="#FFFFFF"
                      speed={3.2}
                    />
                  </Badge>

                  <h1 className="font-display text-4xl font-black leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-[4rem]">
                    {pickLocalized(locale, hero.headingEn, hero.headingHi)}
                  </h1>

                  <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                    {pickLocalized(locale, hero.descriptionEn, hero.descriptionHi)}
                  </p>

                  <div className={`mt-8 flex flex-wrap gap-4 ${isSplit ? '' : 'justify-center'}`}>
                    <Button size="lg" className="h-13 gap-3 px-5 text-base" asChild>
                      <Link href={session.user ? '/tournaments' : hero.primaryCtaHref || '/register'}>
                        <img
                          src={ARENAX_CHARACTERS.striker}
                          alt=""
                          width={32}
                          height={32}
                          loading="lazy"
                          decoding="async"
                          className="h-8 w-8 rounded-lg border border-slate-950/30 object-cover"
                        />
                        <span>{pickLocalized(locale, hero.primaryCtaEn, hero.primaryCtaHi)}</span>
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button size="lg" variant="outline" className="h-13 gap-3 px-5 text-base" asChild>
                      <Link href={hero.secondaryCtaHref || '/tournaments'}>
                        <img
                          src={ARENAX_CHARACTERS.sniper}
                          alt=""
                          width={32}
                          height={32}
                          loading="lazy"
                          decoding="async"
                          className="h-8 w-8 rounded-lg border border-amber-400/40 object-cover"
                        />
                        <span>{pickLocalized(locale, hero.secondaryCtaEn, hero.secondaryCtaHi)}</span>
                      </Link>
                    </Button>
                    <Button
                      size="lg"
                      variant="secondary"
                      className="h-13 gap-2.5 border border-cyan-400/35 bg-cyan-500/10 px-5 text-base text-cyan-100 hover:bg-cyan-500/20"
                      asChild
                    >
                      <a href={SQUADWAR_APK_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer">
                        <Download className="h-4 w-4 text-cyan-300" />
                        <span>{locale === 'hi' ? 'Android App (APK) डाउनलोड' : 'Download Android App'}</span>
                      </a>
                    </Button>
                  </div>

                  <div className={`mt-8 flex flex-wrap gap-2.5 text-xs sm:text-sm ${isSplit ? '' : 'justify-center'}`}>
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-1.5 font-medium text-amber-200 backdrop-blur-md">
                      <ShieldCheck className="h-4 w-4 text-amber-400" /> A &amp; AR Token Lobbies
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 font-medium text-cyan-200 backdrop-blur-md">
                      <Smartphone className="h-4 w-4 text-cyan-300" /> +91 OTP &amp; Email Auth
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-1.5 font-medium text-rose-200 backdrop-blur-md">
                      <Lock className="h-4 w-4 text-rose-400" /> Private Room Security
                    </span>
                  </div>
                </HeroReveal>

                {isSplit && (
                  <HeroReveal delay={0.14} className="lg:col-span-5">
                    <div className="relative">
                      <OrbitCrestRing className="absolute -inset-6 opacity-60" />
                      {spotlightTournament ? (
                        <div className="ax-glow-border ax-glass-card relative overflow-hidden rounded-2xl">
                          <BorderBeam
                            size={220}
                            duration={9}
                            borderWidth={1.5}
                            colorFrom="#FFB800"
                            colorTo="#FF2E4C"
                          />
                          <div className="relative h-52 overflow-hidden">
                            <img
                              src={optimizeStaticAssetPath(
                                resolveTournamentPoster(
                                  spotlightTournament.banner_url,
                                  spotlightTournament.game_mode,
                                  spotlightTournament.map
                                )
                              )}
                              alt={pickLocalized(locale, spotlightTournament.title_en, spotlightTournament.title_hi)}
                              width={640}
                              height={360}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/40 to-transparent" />
                            <div className="absolute left-4 top-4 flex items-center gap-2">
                              <Badge variant="danger">
                                <LivePulseBeacon color="bg-rose-400" label="SPOTLIGHT" />
                              </Badge>
                              <Badge variant="purple">{spotlightTournament.mode.toUpperCase()}</Badge>
                            </div>
                          </div>
                          <div className="space-y-4 p-5">
                            <div>
                              <h2 className="font-display text-2xl font-bold text-white">
                                {pickLocalized(locale, spotlightTournament.title_en, spotlightTournament.title_hi)}
                              </h2>
                              <p className="mt-1 text-sm text-slate-400">
                                {spotlightTournament.map} • {spotlightTournament.remaining_slots}/{spotlightTournament.maximum_slots} slots open
                              </p>
                            </div>
                            <TournamentCountdown
                              targetIso={
                                spotlightTournament.status === 'registration_open'
                                  ? spotlightTournament.registration_end
                                  : spotlightTournament.start_at
                              }
                              label={spotlightTournament.status === 'registration_open' ? 'Closes' : 'Starts'}
                            />
                            <Button className="w-full" asChild>
                              <Link href={`/tournaments/${spotlightTournament.slug}`}>
                                <span>{tCommon('viewDetails')}</span>
                                <ChevronRight className="h-4 w-4" />
                              </Link>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="ax-glow-border ax-glass-card relative overflow-hidden rounded-2xl">
                          <img
                            src="/images/posters/bermuda-royale.svg"
                            alt="ArenaX Season 1 Championship Poster"
                            className="h-56 w-full object-cover"
                          />
                          <div className="space-y-3 p-5">
                            <div className="flex items-center justify-between">
                              <Badge variant="warning">
                                <LivePulseBeacon color="bg-amber-400" label="BOOYAH LOBBY" />
                              </Badge>
                              <span className="font-mono text-xs font-bold text-amber-300">SEASON 01</span>
                            </div>
                            <h2 className="font-display text-2xl font-bold text-white">
                              Custom Free Fire Lobbies
                            </h2>
                            <p className="text-sm text-slate-300">
                              Atomic slot locking, verified UID rosters, and encrypted room release right before drop time.
                            </p>
                            <Button className="w-full" asChild>
                              <Link href="/tournaments">
                                <span>{pickLocalized(locale, hero.secondaryCtaEn, hero.secondaryCtaHi)}</span>
                                <ChevronRight className="h-4 w-4" />
                              </Link>
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </HeroReveal>
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'stats':
        return (
          <section key="stats" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
            <FadeInView>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[
                  {
                    label: tHome('stats.players'),
                    value: telemetry.totalPlayers,
                    icon: Users,
                    color: 'text-cyan-300',
                    iconBox: 'border-cyan-400/30 bg-cyan-500/12',
                    topBar: 'from-cyan-400/70 via-cyan-300/30 to-transparent',
                    tag: 'Verified',
                  },
                  {
                    label: tHome('stats.tournaments'),
                    value: telemetry.totalTournaments,
                    icon: Trophy,
                    color: 'text-amber-300',
                    iconBox: 'border-amber-400/30 bg-amber-500/12',
                    topBar: 'from-amber-400/70 via-orange-400/30 to-transparent',
                    tag: 'Active',
                  },
                  {
                    label: tHome('stats.liveMatches'),
                    value: telemetry.liveMatches,
                    icon: Flame,
                    color: 'text-rose-300',
                    iconBox: 'border-rose-400/30 bg-rose-500/12',
                    topBar: 'from-rose-400/70 via-rose-300/30 to-transparent',
                    tag: 'Streaming',
                  },
                  {
                    label: tHome('stats.teams'),
                    value: telemetry.verifiedTeams,
                    icon: Shield,
                    color: 'text-emerald-300',
                    iconBox: 'border-emerald-400/30 bg-emerald-500/12',
                    topBar: 'from-emerald-400/70 via-emerald-300/30 to-transparent',
                    tag: 'Screened',
                  },
                ].map((stat) => (
                  <SpotlightCard
                    key={stat.label}
                    spotlightColor="rgba(255, 184, 0, 0.16)"
                    className="ax-glass-card relative overflow-hidden rounded-2xl p-5 sm:p-6"
                  >
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${stat.topBar}`}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {stat.label}
                      </span>
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${stat.iconBox}`}
                      >
                        <stat.icon className={`h-4 w-4 ${stat.color}`} />
                      </span>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between gap-2">
                      <p className="font-display text-3xl font-bold text-white tabular-nums sm:text-4xl">
                        <AnimatedTelemetryNumber value={stat.value} />
                      </p>
                      <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-medium text-slate-300">
                        {stat.tag}
                      </span>
                    </div>
                  </SpotlightCard>
                ))}
              </div>
            </FadeInView>
          </section>
        );

      case 'registration_open': {
        const heading = sectionTitle(sec, tHome('sections.registrationOpen'), tHome('sections.registrationOpenSub'));
        return (
          <section key="registration_open" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {heading.title}
                </h2>
                <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/tournaments?status=registration_open">{tCommon('all')}</Link>
              </Button>
            </div>
            {openResult.items.length === 0 ? (
              <div className="ax-glass-card rounded-xl p-10 text-center text-base text-slate-400">
                {tCommon('noResults')}
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {openResult.items.map((item, i) => (
                  <TournamentCard key={item.id} tournament={item} index={i} />
                ))}
              </div>
            )}
          </section>
        );
      }

      case 'live_matches': {
        if (liveResult.items.length === 0) return null;
        const heading = sectionTitle(sec, tHome('sections.liveMatches'), tHome('sections.liveMatchesSub'));
        return (
          <section key="live_matches" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-rose-400">
                  <LivePulseBeacon color="bg-rose-500" label="LIVE BROADCAST" />
                </div>
                <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {heading.title}
                </h2>
                <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/tournaments?status=live">{tCommon('all')}</Link>
              </Button>
            </div>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {liveResult.items.map((item, i) => (
                <TournamentCard key={item.id} tournament={item} index={i} />
              ))}
            </div>
          </section>
        );
      }

      case 'upcoming': {
        if (upcomingResult.items.length === 0) return null;
        const heading = sectionTitle(sec, tHome('sections.upcoming'), tHome('sections.upcomingSub'));
        return (
          <section key="upcoming" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {heading.title}
                </h2>
                <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/tournaments?status=published">{tCommon('all')}</Link>
              </Button>
            </div>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {upcomingResult.items.map((item, i) => (
                <TournamentCard key={item.id} tournament={item} index={i} />
              ))}
            </div>
          </section>
        );
      }

      case 'featured': {
        if (featuredTournaments.length === 0) return null;
        const heading = sectionTitle(sec, tHome('sections.featured'), tHome('sections.featuredSub'));
        return (
          <section key="featured" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8">
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                {heading.title}
              </h2>
              <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
            </div>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {featuredTournaments.map((item, i) => (
                <TournamentCard key={item.id} tournament={item} index={i} />
              ))}
            </div>
          </section>
        );
      }

      case 'top_players': {
        if (telemetry.topPlayers.length === 0) return null;
        const heading = sectionTitle(sec, tHome('sections.topPlayers'), tHome('sections.topPlayersSub'));
        return (
          <section key="top_players" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {heading.title}
                </h2>
                <p className="mt-1 text-base text-slate-400">{heading.subtitle}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/leaderboard">{tCommon('viewDetails')}</Link>
              </Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {telemetry.topPlayers.map((p, idx) => {
                const rankBadge =
                  idx === 0
                    ? 'border-amber-400/50 bg-amber-400/20 text-amber-300'
                    : idx === 1
                      ? 'border-slate-300/40 bg-slate-300/15 text-slate-200'
                      : idx === 2
                        ? 'border-orange-400/40 bg-orange-500/15 text-orange-300'
                        : 'border-cyan-400/25 bg-cyan-500/15 text-cyan-300';
                return (
                  <div
                    key={p.player_id}
                    className="ax-glass-card ax-spotlight-card flex items-center justify-between rounded-2xl p-5"
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border font-display text-xl font-bold ${rankBadge}`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <p className="text-base font-bold text-white">{p.game_nickname || p.username}</p>
                        <p className="text-xs text-slate-400">@{p.username}</p>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-display text-xl font-bold text-cyan-300">{p.total_points} pts</p>
                      <p className="text-xs text-slate-400">{p.wins} wins</p>
                    </div>
                  </div>
                );
              })}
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
          <section key="how_it_works" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <FadeInView>
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                {heading.title}
              </h2>
              <div className="relative mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="ax-glass-card ax-spotlight-card relative rounded-2xl p-6"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--ax-primary)] to-[var(--ax-secondary)] font-display text-xl font-bold text-slate-950">
                        0{idx + 1}
                      </div>
                      <span className="font-mono text-xs uppercase text-cyan-400/75">STAGE 0{idx + 1}</span>
                    </div>
                    <h3 className="mt-5 font-display text-xl font-bold text-white">
                      {pickLocalized(locale, step.titleEn, step.titleHi)}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      {pickLocalized(locale, step.descEn, step.descHi)}
                    </p>
                  </div>
                ))}
              </div>
            </FadeInView>
          </section>
        );
      }

      case 'announcements': {
        const heading = sectionTitle(sec, tHome('sections.announcements'));
        return (
          <section key="announcements" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex items-center gap-3">
              <Megaphone className="h-6 w-6 text-cyan-400" />
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                {heading.title}
              </h2>
            </div>
            {telemetry.announcements.length === 0 ? (
              <div className="ax-glass-card rounded-xl p-10 text-center text-base text-slate-400">
                {tCommon('noResults')}
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {telemetry.announcements.map((a) => (
                  <div key={a.id} className="ax-glass-card rounded-xl p-6">
                    <p className="font-mono text-xs text-cyan-300">{formatDateTime(a.publish_at, locale)}</p>
                    <h3 className="mt-1.5 font-display text-2xl font-bold text-white">
                      {pickLocalized(locale, a.title_en, a.title_hi)}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
                      {pickLocalized(locale, a.content_en, a.content_hi)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      }

      case 'faq': {
        const heading = sectionTitle(sec, tHome('sections.faq'));
        return (
          <section key="faq" className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 flex items-center gap-3">
              <HelpCircle className="h-6 w-6 text-violet-400" />
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                {heading.title}
              </h2>
            </div>
            <FaqAccordion
              faqs={settings.homepage_config.faqs.map((faq) => ({
                question: pickLocalized(locale, faq.questionEn, faq.questionHi),
                answer: pickLocalized(locale, faq.answerEn, faq.answerHi),
              }))}
            />
          </section>
        );
      }

      case 'contact': {
        const heading = sectionTitle(sec, tHome('sections.contact'));
        return (
          <section key="contact" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="ax-glow-border ax-glass-card flex flex-col items-start justify-between gap-6 rounded-2xl p-8 md:flex-row md:items-center">
              <div>
                <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                  {heading.title}
                </h2>
                <p className="mt-2 text-base text-slate-300">
                  {settings.contact_config.supportEmail === settings.contact_config.grievanceEmail
                    ? `Support & Grievance: ${settings.contact_config.supportEmail} • Response within ${settings.contact_config.responseHours}`
                    : `${settings.contact_config.supportEmail} • ${settings.contact_config.grievanceEmail}`}
                </p>
              </div>
              <Button size="lg" asChild>
                <Link href="/contact">
                  <Mail className="h-4 w-4" />
                  <span>{settings.contact_config.grievanceOfficer}</span>
                </Link>
              </Button>
            </div>
          </section>
        );
      }

      default:
        return null;
    }
  };

  const siteUrl = getSiteUrl();
  const visibleFaqs = settings.homepage_config.faqs
    .map((faq) => ({
      question: pickLocalized(locale, faq.questionEn, faq.questionHi),
      answer: pickLocalized(locale, faq.answerEn, faq.answerHi),
    }))
    .filter((f) => f.question && f.answer);

  const structuredData: Array<Record<string, unknown>> = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: settings.site_name || 'Squad War',
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-512.png`,
      email: settings.contact_config.supportEmail,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: settings.site_name || 'Squad War',
      url: `${siteUrl}/${locale}`,
      inLanguage: locale === 'hi' ? 'hi-IN' : 'en-IN',
    },
  ];

  if (visibleFaqs.length > 0 && orderedSections.some((s) => s.id === 'faq')) {
    structuredData.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: visibleFaqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return (
    <div className={settings.theme_config.showGridPattern !== false ? 'ax-grid-bg' : ''}>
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
          {sec.id === 'hero' && (
            <>
              <HomeTournamentFilter tournaments={allFeatured.items} />
              <ModeCharacterButtonsBar />
            </>
          )}
          {sec.id === 'featured' && <GamePostersShowcase />}
        </div>
      ))}
    </div>
  );
}
