/**
 * File: src/app/[locale]/tournaments/[slug]/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/tournaments/[slug].
 * Controls Features: Room seat booking, Team A/B selection & seat switching, SEO/SXO canonical metadata, JSON-LD & AI crawler headers, Match countdown HUD & IST start-time scheduler.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, dynamicParams, generateStaticParams, generateMetadata, TournamentDetailPage.
 * Schemas: SportsEvent, VirtualLocation, Organization, Offer (+2 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  Coins,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getTournamentDetailBySlug, listPublicTournaments } from '@/features/tournaments/service';
import {
  formatDateTime,
  pickLocalized,
  resolveEffectiveTournamentStatus,
  teamSizeForMode,
} from '@/lib/utilities/cn';
import { optimizeStaticAssetPath, resolveTournamentPoster } from '@/lib/utilities/posters';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SegmentedHudCountdown } from '@/components/animations/tournament-hud';
import { TournamentMatchStatusBox } from '@/components/tournament/tournament-match-status-box';
import {
  TournamentDetailAccessProvider,
  TournamentDetailActionSlot,
  TournamentRoomAccessSlot,
  TournamentSeatMapSlot,
  TournamentSeatsHint,
} from '@/components/tournament/tournament-detail-interactive';
import { TournamentRulesToggle } from '@/components/tournament/tournament-rules-toggle';
import { TournamentScoringToggle } from '@/components/tournament/tournament-scoring-toggle';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';

export const revalidate = 60;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const active = await listPublicTournaments({ pageSize: 12, activeOnly: true });
    const rows =
      active.items.length > 0
        ? active.items
        : (await listPublicTournaments({ pageSize: 6, activeOnly: false })).items;
    return rows.slice(0, 12).map((item) => ({ slug: item.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const detail = await getTournamentDetailBySlug(slug);
  if (!detail) {
    return buildPageMetadata({
      locale,
      pathname: `/tournaments/${slug}`,
      title: 'Tournament Not Found',
      description: 'Requested Free Fire custom tournament could not be found.',
      noindex: true,
    });
  }

  const { tournament } = detail;
  const title = pickLocalized(locale, tournament.title_en, tournament.title_hi);
  const rawDesc = pickLocalized(locale, tournament.description_en, tournament.description_hi);
  const fallbackDesc =
    locale === 'hi'
      ? `${title} — ${tournament.map} (${tournament.mode.toUpperCase()}) फ्री फायर कस्टम रूम टूर्नामेंट में शामिल हों।`
      : `Join ${title} on Squad War — ${tournament.map} (${tournament.mode.toUpperCase()}) custom Free Fire tournament in India.`;
  const description = (rawDesc && rawDesc.length >= 115 ? rawDesc : fallbackDesc).slice(0, 158);
  const banner = optimizeStaticAssetPath(
    resolveTournamentPoster(tournament.banner_url, tournament.game_mode, tournament.map)
  );

  return buildPageMetadata({
    locale,
    pathname: `/tournaments/${slug}`,
    title: `${title} (${tournament.map})`,
    description,
    image: banner,
  });
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [detail, t, tCommon] = await Promise.all([
    getTournamentDetailBySlug(slug),
    getTranslations('tournaments'),
    getTranslations('common'),
  ]);

  if (!detail) {
    notFound();
  }

  const { tournament, scoringRules, roomSeats = [], leaderboard, pauseState } = detail;
  const title = pickLocalized(locale, tournament.title_en, tournament.title_hi);
  const description = pickLocalized(locale, tournament.description_en, tournament.description_hi);
  const highlights = pickLocalized(locale, tournament.highlights_en ?? '', tournament.highlights_hi ?? '');
  const rules = pickLocalized(locale, tournament.rules_en, tournament.rules_hi);
  const parsedRules = (rules || '1. Valid 8–15 digit Free Fire UID mandatory.\n2. Room ID releases automatically before start.\n3. Anti-cheat & fair-play checks active.')
    .split(/\\n|\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  const shortRuleTeaser = parsedRules[0]
    ? `${parsedRules[0]} (${parsedRules.length} rule${parsedRules.length === 1 ? '' : 's'})`
    : 'Valid Free Fire UID required.';

  const banner = optimizeStaticAssetPath(
    resolveTournamentPoster(tournament.banner_url, tournament.game_mode, tournament.map)
  );
  const siteUrl = getSiteUrl();

  const isPaused = Boolean(pauseState?.isPaused);
  const effectiveStatus = resolveEffectiveTournamentStatus(tournament);
  const nowMs = Date.parse(new Date().toISOString());
  const startMs = Date.parse(tournament.start_at);
  const hasStarted =
    ['live', 'completed', 'cancelled'].includes(effectiveStatus) ||
    (Number.isFinite(startMs) && nowMs >= startMs);
  const canRegister =
    !isPaused &&
    !hasStarted &&
    effectiveStatus === 'registration_open' &&
    tournament.remaining_slots > 0;

  const isBrMode = tournament.game_mode === 'br_rank' || tournament.game_mode === 'battle_royale';
  const brTeamSize = Math.max(1, Number(tournament.custom_team_size ?? 1));
  const formatLabel = isBrMode
    ? brTeamSize === 2
      ? 'BR Duo (2P/Team)'
      : brTeamSize >= 4
        ? `BR Squad (${brTeamSize}P/Team)`
        : 'BR Solo'
    : tournament.mode === 'solo'
      ? '1v1 Solo'
      : tournament.mode === 'duo'
        ? '2v2 Duo'
        : tournament.mode === 'squad'
          ? '4v4 Squad'
          : 'Custom';

  const statusMap: Record<string, string> = {
    cancelled: 'https://schema.org/EventCancelled',
    completed: 'https://schema.org/EventScheduled',
    live: 'https://schema.org/EventScheduled',
    registration_open: 'https://schema.org/EventScheduled',
    registration_closed: 'https://schema.org/EventScheduled',
    published: 'https://schema.org/EventScheduled',
  };

  return (
    <TournamentDetailAccessProvider tournamentId={tournament.id}>
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6 lg:px-8">
        <LiveSyncListener
          targets={[
            { table: 'tournaments', filter: `id=eq.${tournament.id}` },
            { table: 'matches', filter: `tournament_id=eq.${tournament.id}` },
            { table: 'registrations', filter: `tournament_id=eq.${tournament.id}` },
          ]}
          pollIntervalMs={60_000}
        />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'SportsEvent',
            name: title,
            description,
            sport: 'Garena Free Fire',
            startDate: tournament.start_at,
            ...(tournament.registration_end ? { endDate: tournament.start_at } : {}),
            eventStatus: statusMap[tournament.status] ?? 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
            maximumAttendeeCapacity: tournament.maximum_slots,
            location: {
              '@type': 'VirtualLocation',
              name: `Free Fire Custom Lobby — ${tournament.map}`,
              url: `${siteUrl}/${locale}/tournaments/${tournament.slug}`,
            },
            organizer: {
              '@type': 'Organization',
              name: 'Squad War',
              url: siteUrl,
            },
            offers: {
              '@type': 'Offer',
              price: String(tournament.entry_fee ?? 0),
              priceCurrency: 'INR',
              availability: canRegister
                ? 'https://schema.org/InStock'
                : 'https://schema.org/SoldOut',
              url: `${siteUrl}/${locale}/tournaments/${tournament.slug}`,
            },
            image: banner.startsWith('http') ? banner : `${siteUrl}${banner}`,
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
              { '@type': 'ListItem', position: 2, name: 'Tournaments', item: `${siteUrl}/${locale}/tournaments` },
              { '@type': 'ListItem', position: 3, name: title, item: `${siteUrl}/${locale}/tournaments/${tournament.slug}` },
            ],
          },
        ]}
      />

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
        <Link href="/" className="hover:text-cyan-300">
          {locale === 'hi' ? 'होम' : 'Home'}
        </Link>
        <span>/</span>
        <Link href="/tournaments" className="hover:text-cyan-300">
          {locale === 'hi' ? 'टूर्नामेंट' : 'Tournaments'}
        </Link>
        <span>/</span>
        <span className="truncate font-medium text-slate-200">{title}</span>
      </nav>

      {/* Clean Focused Match Header: Map, Format, Prize Pool & Join */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
        <img
          src={banner}
          alt={title}
          width={1200}
          height={560}
          fetchPriority="high"
          decoding="async"
          className="h-40 w-full object-cover opacity-55 sm:h-56"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/75 to-transparent" />
        <div className="relative -mt-20 p-4 sm:-mt-28 sm:p-7">
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            <Badge
              variant={
                effectiveStatus === 'live'
                  ? 'danger'
                  : effectiveStatus === 'registration_open'
                    ? 'success'
                    : effectiveStatus === 'completed'
                      ? 'purple'
                      : effectiveStatus === 'cancelled'
                        ? 'muted'
                        : 'warning'
              }
            >
              {t(`statuses.${effectiveStatus}`)}
            </Badge>
            <Badge variant="purple">{formatLabel}</Badge>
            <Badge variant="muted">{tournament.map}</Badge>
          </div>
          <h1 className="mt-2 font-display text-xl font-bold leading-snug text-white sm:mt-2.5 sm:text-4xl">{title}</h1>
          <p className="mt-1 text-xs text-slate-300 sm:mt-1.5 sm:text-sm">
            {t(`gameModes.${tournament.game_mode}`)}
            {!hasStarted && ` • ${formatDateTime(tournament.start_at, locale, tournament.timezone)}`}
          </p>

          {!hasStarted && (
            <div className="mt-4 flex flex-col items-stretch gap-3 sm:mt-5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <TournamentDetailActionSlot
                canRegister={canRegister}
                hasStarted={hasStarted}
                isPaused={isPaused}
                pauseReason={pauseState?.reason}
                disabledLabel={
                  isPaused
                    ? 'PAUSED BY ADMIN'
                    : effectiveStatus === 'registration_closed' && tournament.remaining_slots <= 0
                      ? 'Slots Full — Registration Closed'
                      : t(`statuses.${effectiveStatus}`)
                }
                tournamentId={tournament.id}
                tournamentSlug={tournament.slug}
                tournamentTitle={title}
                mode={tournament.mode}
                gameMode={tournament.game_mode}
                mapName={tournament.map}
                bannerUrl={banner}
                killPoints={scoringRules?.kill_point_value ?? 1}
                isTeamVsTeam={Boolean(tournament.is_team_vs_team)}
                teamSize={teamSizeForMode(tournament.mode, tournament.custom_team_size ?? 4)}
                maximumSlots={tournament.maximum_slots}
                perKillTokens={tournament.per_kill_tokens ?? 0}
                roomSeats={roomSeats}
                entryFee={tournament.entry_fee ?? 0}
                winningPrizeTokens={tournament.winning_prize_tokens ?? 0}
                locale={locale}
              />
              <SegmentedHudCountdown
                targetIso={tournament.start_at}
                createdAtIso={tournament.created_at}
                label="STARTS IN"
              />
            </div>
          )}

          {hasStarted && (
            <div className="mt-4 max-w-sm sm:mt-5">
              <TournamentMatchStatusBox status={effectiveStatus} locale={locale} />
            </div>
          )}
        </div>
      </div>

      {/* Concise 3-Metric Match Strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="ax-glass-card rounded-2xl border border-emerald-400/25 p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
            <span className="truncate">Entry Fee</span>
            <Coins className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          </div>
          <p className="mt-1 font-display text-base font-bold text-emerald-300 sm:text-2xl">
            {(tournament.entry_fee ?? 0) > 0 ? `${tournament.entry_fee} Tokens` : tCommon('freeEntry')}
          </p>
        </div>

        <div className="ax-glass-card rounded-2xl border border-amber-400/30 p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
            <span className="truncate">Prize Pool</span>
            <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          </div>
          <p className="mt-1 font-display text-base font-bold text-amber-300 sm:text-2xl">
            {(tournament.winning_prize_tokens ?? 0) > 0 ? `${tournament.winning_prize_tokens} A` : 'Standard'}
          </p>
          {(tournament.per_kill_tokens ?? 0) > 0 && (
            <p className="mt-0.5 text-[10px] font-semibold text-emerald-300 sm:text-[11px]">
              +{tournament.per_kill_tokens} A / Kill
            </p>
          )}
        </div>

        <div className="ax-glass-card rounded-2xl border border-cyan-400/25 p-2.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase text-slate-400 sm:text-[11px]">
            <span className="truncate">Seats</span>
            <Users className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          </div>
          <p className="mt-1 font-display text-base font-bold text-white tabular-nums sm:text-2xl">
            {roomSeats.length} / {tournament.maximum_slots}
          </p>
        </div>
      </div>

      {/* Joined Player Room ID, Password & Start Time Access (Private to Joined Users) */}
      <TournamentRoomAccessSlot timezone={tournament.timezone} locale={locale} />

      {/* Match Highlights Strip */}
      {highlights && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 sm:text-sm">
          <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3 w-3" /> Highlights
          </span>
          <span className="font-medium">{highlights}</span>
        </div>
      )}

      {/* Live Joined Players & Interactive Seat Switch Grid */}
      <Card className="ax-ff-frame border-cyan-400/30">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="font-display text-lg uppercase text-white sm:text-xl">
            Players &amp; Room Seats ({roomSeats.length} / {tournament.maximum_slots})
          </CardTitle>
          <TournamentSeatsHint roomSeats={roomSeats} canRegister={canRegister} />
        </CardHeader>
        <CardContent>
          <TournamentSeatMapSlot
            tournamentId={tournament.id}
            tournamentSlug={tournament.slug}
            locale={locale}
            canRegister={canRegister}
            maximumSlots={tournament.maximum_slots}
            roomSeats={roomSeats}
            isTeamVsTeam={Boolean(tournament.is_team_vs_team)}
            startAtIso={tournament.start_at}
            roomInfo={{
              title,
              map: tournament.map,
              bannerUrl: banner,
              mode: tournament.mode,
              gameMode: tournament.game_mode,
              entryFee: tournament.entry_fee ?? 0,
              winningPrizeTokens: tournament.winning_prize_tokens ?? 0,
              killPoints: scoringRules?.kill_point_value ?? 1,
            }}
          />
        </CardContent>
      </Card>

      {/* Concise Rules & Collapsible Pts Details */}
      <div className="space-y-4">
        <TournamentRulesToggle
          labelTitle={t('labels.rules')}
          summaryLine={shortRuleTeaser}
          rules={parsedRules}
          mapName={tournament.map}
          regEndLabel={hasStarted ? undefined : formatDateTime(tournament.registration_end, locale, tournament.timezone)}
          modeLabel={`${tournament.mode} • ${tournament.game_mode}`}
        />

        {(tournament.game_mode === 'br_rank' ||
          tournament.game_mode === 'battle_royale' ||
          (tournament.maximum_slots ?? 0) > 12) && (
          <TournamentScoringToggle
            killPoints={scoringRules?.kill_point_value ?? 1}
            placementPoints={scoringRules?.placement_points}
          />
        )}
      </div>

      {leaderboard.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('labels.results')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <th className="py-2">#</th>
                    <th className="py-2">Player / Team</th>
                    <th className="py-2">Kills</th>
                    <th className="py-2 text-right">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((row, i) => (
                    <tr key={row.team_id} className="border-b border-slate-800/60">
                      <td className="py-2.5 font-bold text-cyan-300">#{i + 1}</td>
                      <td className="py-2.5 font-medium text-white">{row.team_name}</td>
                      <td className="py-2.5 text-slate-300">{row.total_kills}</td>
                      <td className="py-2.5 text-right font-bold text-white">{row.total_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
      </div>
    </TournamentDetailAccessProvider>
  );
}
