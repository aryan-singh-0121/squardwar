import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  Coins,
  Crosshair,
  Shield,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getTournamentDetailBySlug } from '@/features/tournaments/service';
import { getPlayerTournamentRoomAccess } from '@/features/tournaments/room-access';
import { getAuthSessionContext } from '@/features/auth/session';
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SegmentedHudCountdown } from '@/components/animations/tournament-hud';
import { QuickEnrollModal } from '@/components/tournament/quick-enroll-modal';
import { InteractiveRoomSeatMap } from '@/components/tournament/interactive-room-seat-map';
import { TournamentRoomAccessCard } from '@/components/tournament/tournament-room-access-card';
import { TournamentRulesToggle } from '@/components/tournament/tournament-rules-toggle';

export const dynamic = 'force-dynamic';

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
  const [detail, session] = await Promise.all([
    getTournamentDetailBySlug(slug),
    getAuthSessionContext(),
  ]);

  if (!detail) {
    notFound();
  }

  const t = await getTranslations('tournaments');
  const tCommon = await getTranslations('common');

  const { tournament, matches, scoringRules, roomSeats = [], leaderboard, pauseState } = detail;
  const roomAccess = await getPlayerTournamentRoomAccess({
    tournamentId: tournament.id,
    userId: session.user?.id,
    matches,
  });
  const title = pickLocalized(locale, tournament.title_en, tournament.title_hi);
  const description = pickLocalized(locale, tournament.description_en, tournament.description_hi);
  const highlights = pickLocalized(locale, tournament.highlights_en ?? '', tournament.highlights_hi ?? '');
  const rules = pickLocalized(locale, tournament.rules_en, tournament.rules_hi);
  const parsedRules = (rules || '1. Valid 10-digit Free Fire UID mandatory.\n2. Room ID releases automatically before start.\n3. Anti-cheat & fair-play checks active.')
    .split(/\\n|\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  const shortRuleTeaser = parsedRules[0]
    ? `${parsedRules[0]} (${parsedRules.length} rule${parsedRules.length === 1 ? '' : 's'} — click "Read Rules" to expand)`
    : 'Valid 10-digit Free Fire UID mandatory — click "Read Rules" to view all match rules.';

  const banner = optimizeStaticAssetPath(
    resolveTournamentPoster(tournament.banner_url, tournament.game_mode, tournament.map)
  );
  const siteUrl = getSiteUrl();

  const isPaused = Boolean(pauseState?.isPaused);
  const effectiveStatus = resolveEffectiveTournamentStatus(tournament);
  const nowMs = Date.parse(new Date().toISOString());
  const startMs = Date.parse(tournament.start_at);
  const canRegister =
    !isPaused &&
    effectiveStatus === 'registration_open' &&
    tournament.remaining_slots > 0 &&
    (!Number.isFinite(startMs) || nowMs < startMs);

  const formatLabel =
    tournament.mode === 'solo'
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'SportsEvent',
            name: title,
            description,
            startDate: tournament.start_at,
            eventStatus: statusMap[tournament.status] ?? 'https://schema.org/EventScheduled',
            eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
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
          className="h-44 w-full object-cover opacity-55 sm:h-56"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/75 to-transparent" />
        <div className="relative -mt-28 p-5 sm:p-7">
          <div className="flex flex-wrap gap-2">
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
          <h1 className="mt-2.5 font-display text-2xl font-bold text-white sm:text-4xl">{title}</h1>
          <p className="mt-1.5 text-xs text-slate-300 sm:text-sm">
            {t(`gameModes.${tournament.game_mode}`)} &bull; {formatDateTime(tournament.start_at, locale, tournament.timezone)}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            {canRegister ? (
              <QuickEnrollModal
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
                roomSeats={roomSeats}
                entryFee={tournament.entry_fee ?? 0}
                winningPrizeTokens={tournament.winning_prize_tokens ?? 0}
                isSignedIn={Boolean(session.user)}
                locale={locale}
                defaultIgn={session.profile?.game_nickname ?? ''}
                defaultUid={session.profile?.freefire_uid ?? ''}
                userId={session.user?.id}
              />
            ) : (
              <div className="space-y-1.5">
                <Button size="lg" variant="secondary" disabled>
                  {isPaused
                    ? 'PAUSED BY ADMIN'
                    : effectiveStatus === 'registration_closed' && tournament.remaining_slots <= 0
                      ? 'Slots Full — Registration Closed'
                      : t(`statuses.${effectiveStatus}`)}
                </Button>
                {isPaused && pauseState?.reason && (
                  <p className="text-xs text-amber-200">{pauseState.reason}</p>
                )}
              </div>
            )}
            <SegmentedHudCountdown targetIso={tournament.start_at} label="STARTS IN" />
          </div>
        </div>
      </div>

      {/* Concise 3-Metric Match Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="ax-glass-card rounded-2xl border border-emerald-400/25 p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-400">
            <span>Entry Fee</span>
            <Coins className="h-3.5 w-3.5 text-emerald-300" />
          </div>
          <p className="mt-1 font-display text-lg font-bold text-emerald-300 sm:text-2xl">
            {(tournament.entry_fee ?? 0) > 0 ? `${tournament.entry_fee} Tokens` : tCommon('freeEntry')}
          </p>
        </div>

        <div className="ax-glass-card rounded-2xl border border-amber-400/30 p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-400">
            <span>Prize Pool</span>
            <Trophy className="h-3.5 w-3.5 text-amber-300" />
          </div>
          <p className="mt-1 font-display text-lg font-bold text-amber-300 sm:text-2xl">
            {(tournament.winning_prize_tokens ?? 0) > 0 ? `${tournament.winning_prize_tokens} A` : 'Standard'}
          </p>
        </div>

        <div className="ax-glass-card rounded-2xl border border-cyan-400/25 p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-400">
            <span>Seats</span>
            <Users className="h-3.5 w-3.5 text-cyan-300" />
          </div>
          <p className="mt-1 font-display text-lg font-bold text-white tabular-nums sm:text-2xl">
            {roomSeats.length} / {tournament.maximum_slots}
          </p>
        </div>
      </div>

      {/* Joined Player Room ID, Password & Start Time Access (Private to Joined Users) */}
      <TournamentRoomAccessCard
        access={roomAccess}
        timezone={tournament.timezone}
        locale={locale}
      />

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
          <span className="font-mono text-xs text-cyan-300">
            {session.user && roomSeats.some((s) => s.captain_id === session.user?.id)
              ? 'Tap any OPEN seat to switch'
              : 'Tap any OPEN seat to join'}
          </span>
        </CardHeader>
        <CardContent>
          <InteractiveRoomSeatMap
            tournamentId={tournament.id}
            tournamentSlug={tournament.slug}
            locale={locale}
            canRegister={canRegister}
            isSignedIn={Boolean(session.user)}
            maximumSlots={tournament.maximum_slots}
            roomSeats={roomSeats}
            isTeamVsTeam={Boolean(tournament.is_team_vs_team)}
            currentUserId={session.user?.id}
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

      {/* Arranged Match Details: Rules Toggle & Scoring */}
      <div className="grid gap-5 lg:grid-cols-2">
        <TournamentRulesToggle
          labelTitle={t('labels.rules')}
          summaryLine={shortRuleTeaser}
          rules={parsedRules}
          mapName={tournament.map}
          regEndLabel={formatDateTime(tournament.registration_end, locale, tournament.timezone)}
          modeLabel={`${tournament.mode} • ${tournament.game_mode}`}
        />

        <Card className="ax-ff-frame border-cyan-400/30">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <CardTitle className="flex items-center gap-2 font-display text-lg uppercase text-white">
              <Shield className="h-4 w-4 text-cyan-400" />
              <span>Scoring &amp; Matches</span>
            </CardTitle>
            <Badge variant="success" className="gap-1 font-mono text-[10px]">
              <Crosshair className="h-3 w-3" /> +{scoringRules?.kill_point_value ?? 1} / Kill
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              {Object.entries(
                scoringRules?.placement_points ?? {
                  '1': 12,
                  '2': 9,
                  '3': 8,
                }
              )
                .slice(0, 6)
                .map(([rank, pts]) => (
                  <div key={rank} className="rounded-xl border border-slate-800 bg-slate-950/75 px-2 py-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-slate-400">Rank #{rank}</p>
                    <p className="font-display text-base font-black text-white">{pts} pts</p>
                  </div>
                ))}
            </div>

            {matches.length > 0 && (
              <div className="space-y-2 border-t border-slate-800/80 pt-3">
                {matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-white">
                      Match #{m.match_number} &bull; {m.map}
                    </span>
                    <Badge variant={m.status === 'room_released' ? 'success' : 'muted'}>{m.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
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
  );
}
