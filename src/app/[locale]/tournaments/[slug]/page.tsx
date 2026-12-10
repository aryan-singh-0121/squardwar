import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  Calendar,
  Clock,
  Crosshair,
  Crown,
  Flame,
  Lock,
  MapPin,
  Shield,
  Sparkles,
  Trophy,
  Users,
  ArrowRight,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getTournamentDetailBySlug } from '@/features/tournaments/service';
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
      ? `${title} — ${tournament.map} (${tournament.mode.toUpperCase()}) फ्री फायर कस्टम रूम टूर्नामेंट में शामिल हों। सत्यापित UID सीटें और स्कोरिंग।`
      : `Join ${title} on Squad War — ${tournament.map} (${tournament.mode.toUpperCase()}) custom Free Fire tournament in India with verified UID seats & live scoring.`;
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

  const { tournament, matches, scoringRules, participants, roomSeats = [], leaderboard, pauseState } = detail;
  const title = pickLocalized(locale, tournament.title_en, tournament.title_hi);
  const description = pickLocalized(locale, tournament.description_en, tournament.description_hi);
  const rules = pickLocalized(locale, tournament.rules_en, tournament.rules_hi);
  const reward = pickLocalized(
    locale,
    tournament.reward_description_en,
    tournament.reward_description_hi
  );
  const parsedRules = (rules || 'Standard ArenaX fair-play Free Fire custom lobby rules apply.')
    .split(/\\n|\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);
  const slotFillPct =
    tournament.maximum_slots > 0
      ? Math.min(100, Math.round((tournament.reserved_slots / tournament.maximum_slots) * 100))
      : 0;
  const seatA = roomSeats.find((s) => s.seat_number === 1) ?? roomSeats[0];
  const seatB = roomSeats.find((s) => s.seat_number === 2) ?? roomSeats[1];

  const banner = optimizeStaticAssetPath(
    resolveTournamentPoster(tournament.banner_url, tournament.game_mode, tournament.map)
  );
  const siteUrl = getSiteUrl();

  const isPaused = Boolean(pauseState?.isPaused);
  const effectiveStatus = resolveEffectiveTournamentStatus(tournament);
  const canRegister =
    !isPaused &&
    effectiveStatus === 'registration_open' &&
    tournament.remaining_slots > 0;

  const statusMap: Record<string, string> = {
    cancelled: 'https://schema.org/EventCancelled',
    completed: 'https://schema.org/EventScheduled',
    live: 'https://schema.org/EventScheduled',
    registration_open: 'https://schema.org/EventScheduled',
    registration_closed: 'https://schema.org/EventScheduled',
    published: 'https://schema.org/EventScheduled',
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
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
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
        <img
          src={banner}
          alt={title}
          width={1200}
          height={640}
          fetchPriority="high"
          decoding="async"
          className="h-64 w-full object-cover opacity-60 sm:h-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/65 to-transparent" />
        <div className="relative -mt-36 p-6 sm:p-8">
          <div className="flex flex-wrap gap-2">
            <Badge>{t(`statuses.${effectiveStatus}`)}</Badge>
            <Badge variant="purple">{t(`modes.${tournament.mode}`)}</Badge>
            <Badge variant="muted">{t(`gameModes.${tournament.game_mode}`)}</Badge>
            {tournament.is_team_vs_team && (
              <Badge variant="warning">TEAM VS TEAM • 2 FULL SLOTS (1-PAY)</Badge>
            )}
            <Badge variant="success">
              {(tournament.entry_fee ?? 0) > 0
                ? tournament.is_team_vs_team
                  ? `Full Team Entry ${tournament.entry_fee} Tokens`
                  : `Entry ${tournament.entry_fee} Tokens`
                : tCommon('freeEntry')}
            </Badge>
            {(tournament.winning_prize_tokens ?? 0) > 0 && (
              <Badge variant="warning">{tournament.winning_prize_tokens} Game Tokens Prize</Badge>
            )}
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold text-white sm:text-5xl">{title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
            {description}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            {canRegister ? (
              <>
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
                  paymentQrUrl={tournament.payment_qr_url ?? null}
                  isSignedIn={Boolean(session.user)}
                  locale={locale}
                  defaultIgn={session.profile?.game_nickname ?? ''}
                  defaultUid={session.profile?.freefire_uid ?? ''}
                  userId={session.user?.id}
                />
                {session.user && (
                  <Button size="lg" variant="outline" asChild>
                    <Link href={`/dashboard/teams?tournamentId=${tournament.id}`}>
                      <span>Full Team Roster Builder</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                )}
              </>
            ) : (
              <div className="space-y-2">
                <Button size="lg" variant="secondary" disabled>
                  {isPaused
                    ? 'PAUSED BY ADMIN'
                    : tournament.remaining_slots <= 0
                      ? t('labels.slotsFull')
                      : t(`statuses.${tournament.status}`)}
                </Button>
                {isPaused && pauseState?.reason && (
                  <p className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200">
                    Paused Reason: {pauseState.reason}
                  </p>
                )}
              </div>
            )}
            <SegmentedHudCountdown targetIso={tournament.start_at} label="MATCH COUNTDOWN" />
          </div>
        </div>
      </div>

      {/* Tournament-Specific Lobby Telemetry & Added Players Overview */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="ax-glass-card relative overflow-hidden rounded-2xl border border-cyan-400/25 p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Added Players</span>
            <Users className="h-4 w-4 text-cyan-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
            {roomSeats.length > 0 ? roomSeats.length : tournament.reserved_slots}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-cyan-300">
            {slotFillPct}% Lobby Filled
          </p>
        </div>

        <div className="ax-glass-card relative overflow-hidden rounded-2xl border border-amber-400/25 p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Seats Status</span>
            <Shield className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
            {tournament.reserved_slots} / {tournament.maximum_slots}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-amber-300">
            {tournament.remaining_slots} Seats Open
          </p>
        </div>

        <div className="ax-glass-card relative overflow-hidden rounded-2xl border border-emerald-400/25 p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Verified Teams</span>
            <Trophy className="h-4 w-4 text-emerald-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
            {participants.length}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-emerald-300 uppercase">
            {tournament.mode} • {tournament.map}
          </p>
        </div>

        <div className="ax-glass-card relative overflow-hidden rounded-2xl border border-rose-400/25 p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Matches Scheduled</span>
            <Flame className="h-4 w-4 text-rose-300" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
            {matches.length}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-rose-300 uppercase">
            {t(`statuses.${effectiveStatus}`)}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {tournament.is_team_vs_team && (
            <Card className="ax-ff-frame ax-ff-ember-glow border-amber-400/40">
              <CardHeader>
                <CardTitle className="ax-booyah-text font-display text-2xl uppercase">
                  Team vs Team Matchup (2 Full Team Slots)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid items-center gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 p-4 text-center">
                  <p className="font-mono text-[11px] font-bold uppercase text-cyan-300">Team Slot A (#1)</p>
                  <p className="mt-1 font-display text-xl font-bold text-white">
                    {seatA?.team_name ??
                      (Array.isArray(participants[0]?.teams) ? participants[0].teams[0] : participants[0]?.teams)
                        ?.team_name ??
                      (tournament.reserved_slots >= 1 ? 'Booked Squad #1' : 'Open Full Slot')}
                  </p>
                  {seatA?.player_uid ? (
                    <p className="mt-1 font-mono text-[11px] text-cyan-200">
                      {seatA.player_ign} &bull; UID: {seatA.player_uid}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-400">
                      {teamSizeForMode(tournament.mode, tournament.custom_team_size ?? 4)} Players &bull; 1-Pay Ticket
                    </p>
                  )}
                </div>

                <div className="text-center">
                  <span className="ax-ff-vs-badge font-display text-4xl font-black italic">VS</span>
                  <p className="mt-1 font-mono text-[10px] uppercase text-amber-300">
                    {tournament.remaining_slots > 0 ? `${tournament.remaining_slots} Slot Left` : 'Both Teams Locked'}
                  </p>
                </div>

                <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-4 text-center">
                  <p className="font-mono text-[11px] font-bold uppercase text-rose-300">Team Slot B (#2)</p>
                  <p className="mt-1 font-display text-xl font-bold text-white">
                    {seatB?.team_name ??
                      (Array.isArray(participants[1]?.teams) ? participants[1].teams[0] : participants[1]?.teams)
                        ?.team_name ??
                      (tournament.reserved_slots >= 2 ? 'Booked Squad #2' : 'Open Full Slot')}
                  </p>
                  {seatB?.player_uid ? (
                    <p className="mt-1 font-mono text-[11px] text-rose-200">
                      {seatB.player_ign} &bull; UID: {seatB.player_uid}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-400">
                      {teamSizeForMode(tournament.mode, tournament.custom_team_size ?? 4)} Players &bull; 1-Pay Ticket
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="ax-ff-frame border-cyan-400/30">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <Badge variant="warning" className="mb-2 gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> LIVE MATCH ROOM SEATS &bull; 1-TIME FIXED CHOICE
                </Badge>
                <CardTitle className="font-display text-xl uppercase text-white">
                  Match Room Seat Map ({roomSeats.length} / {tournament.maximum_slots} Locked)
                </CardTitle>
              </div>
              <span className="font-mono text-xs text-cyan-300">
                Players&apos; Free Fire IGN &amp; UID Shown Below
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

          <Card className="ax-ff-frame border-amber-500/25">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 font-display text-xl uppercase text-white">
                  <Calendar className="h-5 w-5 text-amber-400" />
                  <span>{t('labels.schedule')}</span>
                </CardTitle>
                <Badge variant="muted" className="font-mono text-[10px]">
                  20M AUTO ROOM RELEASE
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {matches.length === 0 ? (
                <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
                  {tCommon('noResults')}
                </p>
              ) : (
                matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-slate-950/75 p-4"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 font-display text-sm font-black text-amber-300">
                        #{m.match_number}
                      </span>
                      <div>
                        <p className="font-display text-lg font-bold text-white">
                          Match #{m.match_number} &bull; {m.map}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatDateTime(m.scheduled_at, locale, tournament.timezone)}
                        </p>
                      </div>
                    </div>
                    <Badge variant={m.status === 'room_released' ? 'success' : 'warning'}>{m.status}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="ax-ff-frame border-amber-500/30">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 font-display text-xl uppercase text-white">
                  <Flame className="h-5 w-5 text-orange-400" />
                  <span>{t('labels.rules')}</span>
                </CardTitle>
                <Badge variant="warning" className="text-[10px]">
                  FAIR PLAY PROTOCOL
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2.5 sm:grid-cols-1">
              {parsedRules.map((ruleText, idx) => (
                <div
                  key={`${idx}-${ruleText.slice(0, 20)}`}
                  className="flex items-start gap-3 rounded-xl border border-slate-800/90 bg-slate-950/75 p-3.5 transition hover:border-amber-400/40"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-gradient-to-br from-amber-500/25 to-orange-500/15 font-mono text-xs font-black text-amber-300">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <p className="pt-0.5 text-sm leading-relaxed text-slate-200">{ruleText}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('labels.participants')} ({participants.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {participants.length === 0 ? (
                <p className="text-sm text-slate-400">{tCommon('noResults')}</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {participants.map((p) => {
                    const team = Array.isArray(p.teams) ? p.teams[0] : p.teams;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                      >
                        <span className="font-semibold text-white">
                          {team?.team_name ?? 'Verified Team'}
                        </span>
                        {team?.team_tag && <Badge variant="muted">[{team.team_tag}]</Badge>}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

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
                        <th className="py-2">Team</th>
                        <th className="py-2">Matches</th>
                        <th className="py-2">Kills</th>
                        <th className="py-2 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.map((row, i) => (
                        <tr key={row.team_id} className="border-b border-slate-800/60">
                          <td className="py-2.5 font-bold text-cyan-300">#{i + 1}</td>
                          <td className="py-2.5 font-medium text-white">{row.team_name}</td>
                          <td className="py-2.5 text-slate-300">{row.matches_played}</td>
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

        <div className="space-y-6">
          <Card className="ax-ff-frame border-cyan-400/30">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 font-display text-lg uppercase text-white">
                  <Sparkles className="h-4 w-4 text-cyan-400" />
                  <span>Match Telemetry</span>
                </CardTitle>
                <Badge variant="muted" className="font-mono text-[10px] text-cyan-300">
                  {slotFillPct}% FULL
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="overflow-hidden rounded-full border border-slate-800 bg-slate-900 p-0.5">
                <div
                  className="h-2 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-cyan-400 transition-all"
                  style={{ width: `${slotFillPct}%` }}
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/75 px-3 py-2">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400" /> {t('labels.map')}
                  </span>
                  <span className="font-semibold text-white">{tournament.map}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/75 px-3 py-2">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <Users className="h-3.5 w-3.5 text-violet-400" /> {t('labels.slots')}
                  </span>
                  <span className="font-mono font-bold text-amber-300">
                    {tournament.reserved_slots} / {tournament.maximum_slots}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/75 px-3 py-2">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <Clock className="h-3.5 w-3.5 text-amber-400" /> {t('labels.regDeadline')}
                  </span>
                  <span className="text-right font-mono text-xs font-semibold text-white">
                    {formatDateTime(tournament.registration_end, locale, tournament.timezone)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/75 px-3 py-2">
                  <span className="flex items-center gap-2 text-xs text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-emerald-400" /> {t('labels.startsAt')}
                  </span>
                  <span className="text-right font-mono text-xs font-semibold text-emerald-300">
                    {formatDateTime(tournament.start_at, locale, tournament.timezone)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="ax-ff-frame ax-ff-ember-glow border-amber-400/40">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 font-display text-lg uppercase text-amber-300">
                <Trophy className="h-5 w-5 text-amber-400" />
                <span>{t('labels.reward')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-300">
              {(tournament.winning_prize_tokens ?? 0) > 0 && (
                <div className="rounded-xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-transparent p-3.5">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    Tournament Winner Pool
                  </p>
                  <p className="ax-booyah-text mt-0.5 font-display text-3xl font-black text-amber-300">
                    {tournament.winning_prize_tokens} A Tokens
                  </p>
                  <p className="mt-1 text-[11px] text-amber-100/80">
                    Credited to winner wallet ledger; real ₹ cashouts activate only after payment compliance.
                  </p>
                </div>
              )}
              <p className="text-xs leading-relaxed text-slate-200">
                {reward || 'Season prestige, verified leaderboard points, and champion hall-of-fame badge.'}
              </p>
              {tournament.highlights_en && (
                <div className="rounded-xl border border-violet-500/35 bg-violet-500/10 p-3 text-xs text-violet-200">
                  <strong className="text-violet-100">Highlights:</strong>{' '}
                  {pickLocalized(locale, tournament.highlights_en, tournament.highlights_hi)}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="ax-ff-frame border-cyan-400/35">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 font-display text-lg uppercase text-white">
                  <Shield className="h-5 w-5 text-cyan-400" />
                  <span>{t('labels.scoring')}</span>
                </CardTitle>
                <Badge variant="success" className="gap-1 font-mono text-[10px]">
                  <Crosshair className="h-3 w-3" /> +{scoringRules?.kill_point_value ?? 1} / KILL
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-300">
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(
                  scoringRules?.placement_points ?? {
                    '1': 12,
                    '2': 9,
                    '3': 8,
                    '4': 7,
                    '5': 6,
                    '6': 5,
                  }
                )
                  .slice(0, 9)
                  .map(([rank, pts]) => {
                    const tierClass =
                      rank === '1'
                        ? 'border-amber-400/70 bg-gradient-to-br from-amber-500/25 to-orange-500/15 text-amber-200'
                        : rank === '2'
                          ? 'border-slate-300/50 bg-slate-400/15 text-slate-100'
                          : rank === '3'
                            ? 'border-orange-500/50 bg-orange-500/15 text-orange-200'
                            : 'border-slate-800 bg-slate-950/80 text-slate-300';
                    return (
                      <div key={rank} className={`rounded-xl border px-2.5 py-2 text-center ${tierClass}`}>
                        <div className="flex items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase opacity-80">
                          {rank === '1' && <Crown className="h-3 w-3 text-amber-300" />}
                          <span>Rank #{rank}</span>
                        </div>
                        <p className="mt-0.5 font-display text-base font-black text-white">{pts} pts</p>
                      </div>
                    );
                  })}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
