'use client';

import { useLocale, useTranslations } from 'next-intl';
import { MapPin, Trophy, Users, ChevronRight, Coins } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { TournamentWithSlots } from '@/types/database';
import { pickLocalized, resolveEffectiveTournamentStatus } from '@/lib/utilities/cn';
import {
  optimizeStaticAssetPath,
  resolveTournamentPoster,
} from '@/lib/utilities/posters';
import { Button } from '@/components/ui/button';
import { EsportsCardMotion, LivePulseBeacon } from '@/components/animations/motion-primitives';
import { TournamentCountdown } from '@/components/animations/tournament-hud';

export function TournamentCard({
  tournament,
  index = 0,
}: {
  tournament: TournamentWithSlots;
  index?: number;
}) {
  const locale = useLocale();
  const t = useTranslations('tournaments');
  const tCommon = useTranslations('common');

  const title = pickLocalized(locale, tournament.title_en, tournament.title_hi);

  const rawPoster =
    tournament.banner_url && tournament.banner_url.trim().length > 0
      ? tournament.banner_url
      : tournament.icon_url && tournament.icon_url.trim().length > 0
        ? tournament.icon_url
        : resolveTournamentPoster(null, tournament.game_mode, tournament.map);
  const poster = optimizeStaticAssetPath(rawPoster);
  const iconUrl = optimizeStaticAssetPath(tournament.icon_url);

  const effectiveStatus = resolveEffectiveTournamentStatus(tournament);
  const countdownTarget = tournament.start_at;

  const entryFee = tournament.entry_fee ?? 0;
  const prizeTokens = tournament.winning_prize_tokens ?? 0;
  const canJoinNow = effectiveStatus === 'registration_open' && tournament.remaining_slots > 0;
  const isBrMode = tournament.game_mode === 'br_rank' || tournament.game_mode === 'battle_royale';
  const modePillLabel = isBrMode
    ? tournament.mode === 'duo' || tournament.custom_team_size === 2
      ? 'DUO BR'
      : tournament.mode === 'squad' || (tournament.custom_team_size ?? 1) >= 4
        ? 'SQUAD BR'
        : 'SOLO BR'
    : tournament.mode === 'solo'
      ? '1 VS 1'
      : tournament.mode === 'duo'
        ? '2 VS 2'
        : tournament.mode === 'squad'
          ? '4 VS 4'
          : 'CUSTOM';

  return (
    <EsportsCardMotion
      index={index}
      className="group flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0B101C] transition duration-200 hover:border-sky-400/50"
    >
      {/* Clean unobstructed admin-uploaded banner/image container */}
      <div className="relative h-48 w-full overflow-hidden bg-slate-950 sm:h-52">
        <img
          src={poster}
          alt={title}
          width={640}
          height={360}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B101C] via-[#0B101C]/20 to-transparent" />

        {iconUrl && iconUrl !== poster && (
          <img
            src={iconUrl}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            className="absolute top-3 left-3 h-10 w-10 rounded-xl border-2 border-amber-400/80 bg-slate-950/90 object-cover shadow-lg"
          />
        )}

        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-nowrap items-center gap-1 overflow-x-auto text-[10px] sm:gap-1.5 sm:text-[11px]">
          <span className="shrink-0 whitespace-nowrap rounded-full border border-cyan-400/45 bg-[#070B14]/92 px-2 py-0.5 font-semibold text-cyan-300">
            {t(`gameModes.${tournament.game_mode}`)}
          </span>

          {prizeTokens > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-400/55 bg-amber-950/90 px-2 py-0.5 font-mono font-bold text-amber-200">
              <Trophy className="h-3 w-3 shrink-0 text-amber-300" />
              <span>Win {prizeTokens} A</span>
            </span>
          )}
          {(tournament.per_kill_tokens ?? 0) > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-cyan-400/50 bg-cyan-950/90 px-2 py-0.5 font-mono font-bold text-cyan-200">
              <span>+{tournament.per_kill_tokens}/Kill</span>
            </span>
          )}

          <span className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-400/45 bg-emerald-950/90 px-2 py-0.5 font-mono font-bold text-emerald-300">
            <Coins className="h-3 w-3 shrink-0 text-emerald-300" />
            <span>{entryFee > 0 ? `Entry ${entryFee} Tokens` : tCommon('freeEntry')}</span>
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              effectiveStatus === 'registration_open'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                : effectiveStatus === 'live'
                  ? 'border-rose-400/45 bg-rose-500/15 text-rose-300'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
            }`}
          >
            {effectiveStatus === 'live' ? (
              <LivePulseBeacon color="bg-rose-400" />
            ) : (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  effectiveStatus === 'registration_open' ? 'bg-emerald-400' : 'bg-amber-300'
                }`}
              />
            )}
            <span>{t(`statuses.${effectiveStatus}`)}</span>
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-slate-200">
            {modePillLabel}
          </span>
        </div>

        <h3 className="font-display text-xl font-bold leading-snug text-white line-clamp-2 sm:text-2xl">
          {title}
        </h3>

        {!['completed', 'cancelled'].includes(effectiveStatus) && (
          <div className="mt-3">
            <TournamentCountdown
              targetIso={countdownTarget}
              createdAtIso={tournament.created_at}
              label={canJoinNow || effectiveStatus === 'published' ? 'Starts In' : 'Match'}
            />
          </div>
        )}

        <div className="mt-3.5 flex items-center justify-between gap-3 text-xs text-slate-300 sm:text-sm">
          <div className="flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate font-medium">{tournament.map}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <span className="tabular-nums font-medium text-slate-300">
              {tournament.remaining_slots > 0
                ? t('labels.slotsRemaining', {
                    remaining: tournament.remaining_slots,
                    total: tournament.maximum_slots,
                  })
                : t('labels.slotsFull')}
            </span>
          </div>
        </div>

        <div className="mt-auto pt-3.5">
          <Button
            className={`h-11 w-full justify-between rounded-xl px-4 font-bold ${
              canJoinNow
                ? 'border-0 bg-gradient-to-b from-sky-500 to-blue-600 text-white shadow-[0_10px_24px_-8px_rgba(14,165,233,0.6),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110'
                : 'border-white/15 bg-white/[0.04] text-slate-200 hover:border-sky-400/45 hover:bg-sky-500/10 hover:text-white'
            }`}
            size="lg"
            variant={canJoinNow ? 'default' : 'outline'}
            asChild
          >
            <Link href={`/tournaments/${tournament.slug}`}>
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0" />
                <span>
                  {canJoinNow
                    ? 'Pick Seat & Join'
                    : effectiveStatus === 'registration_closed'
                      ? 'Registration Closed'
                      : tCommon('viewDetails')}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </Button>
        </div>
      </div>
    </EsportsCardMotion>
  );
}
