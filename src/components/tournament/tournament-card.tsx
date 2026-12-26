'use client';

/**
 * File: src/components/tournament/tournament-card.tsx
 * Kya Kam Hai (Job): Tournament UI component (tournament-card) managing cards, filters, countdowns, or seat maps.
 * Controls Features: Match countdown HUD & IST start-time scheduler.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TournamentCard.
 * Dependencies: next-intl, lucide-react, @/i18n/navigation, @/types/database, @/lib/utilities/cn (+4 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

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
import { TournamentCountdown, useLiveNowMs } from '@/components/animations/tournament-hud';
import { TournamentMatchStatusBox } from './tournament-match-status-box';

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

  const nowMs = useLiveNowMs();
  const effectiveStatus = resolveEffectiveTournamentStatus(tournament, nowMs);
  const hasStarted = ['live', 'completed', 'cancelled'].includes(effectiveStatus);
  const countdownTarget = tournament.start_at;

  const entryFee = tournament.entry_fee ?? 0;
  const prizeTokens = tournament.winning_prize_tokens ?? 0;
  const canJoinNow = !hasStarted && effectiveStatus === 'registration_open' && tournament.remaining_slots > 0;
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

  const totalSlots = Math.max(1, tournament.maximum_slots || 1);
  const remainingSlots = Math.max(0, tournament.remaining_slots ?? 0);
  const filledPct = Math.min(
    100,
    Math.max(0, Math.round(((totalSlots - remainingSlots) / totalSlots) * 100))
  );

  return (
    <EsportsCardMotion
      index={index}
      className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-[#0F1626] to-[#080C15] shadow-[0_18px_40px_-22px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.07)] transition duration-200 hover:-translate-y-0.5 hover:border-sky-400/45 hover:shadow-[0_22px_48px_-20px_rgba(14,165,233,0.22)] sm:rounded-2xl"
    >
      {/* Artwork header with clean top-corner status/format badges and bottom title gradient */}
      <div className="relative h-24 w-full overflow-hidden bg-slate-950 sm:h-40 md:h-44">
        <img
          src={poster}
          alt={title}
          width={640}
          height={360}
          loading={index === 0 ? 'eager' : 'lazy'}
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F1626] via-[#0F1626]/25 to-black/35" />

        {/* Top-left format & game mode pill */}
        <div className="absolute top-2 left-2 flex max-w-[56%] items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] font-bold tracking-wide text-slate-100 backdrop-blur-md sm:top-3 sm:left-3 sm:max-w-[54%] sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[10px]">
          <span className="truncate text-sky-300">{modePillLabel}</span>
          <span className="text-white/30">&bull;</span>
          <span className="truncate text-slate-200">{t(`gameModes.${tournament.game_mode}`)}</span>
        </div>

        {/* Top-right live/registration status pill */}
        <div
          className={`absolute top-2 right-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold backdrop-blur-md sm:top-3 sm:right-3 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[10px] ${
            effectiveStatus === 'registration_open'
              ? 'border-emerald-400/40 bg-emerald-950/75 text-emerald-300'
              : effectiveStatus === 'live'
                ? 'border-rose-400/45 bg-rose-950/80 text-rose-200'
                : 'border-amber-400/40 bg-amber-950/75 text-amber-200'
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
        </div>

        {iconUrl && iconUrl !== poster && (
          <img
            src={iconUrl}
            alt=""
            width={36}
            height={36}
            loading="lazy"
            decoding="async"
            className="absolute bottom-2 left-2 h-7 w-7 rounded-lg border border-white/25 bg-slate-950/90 object-cover shadow-lg sm:bottom-3 sm:left-3 sm:h-9 sm:w-9 sm:rounded-xl"
          />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3 sm:gap-3.5 sm:p-5">
        <h3 className="font-display text-[15px] font-bold leading-snug tracking-tight text-white line-clamp-2 sm:text-lg md:text-xl">
          {title}
        </h3>

        {/* Clean 2-tile Prize & Entry Stat Bar */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
          <div className="rounded-lg border border-amber-400/20 bg-amber-500/[0.07] px-2.5 py-1.5 sm:rounded-xl sm:px-3 sm:py-2">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-amber-300/80 sm:text-[10px]">
              <span>Win Prize</span>
              <Trophy className="h-2.5 w-2.5 text-amber-300 sm:h-3 sm:w-3" />
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-1 font-mono sm:gap-1.5">
              <span className="text-xs font-extrabold text-amber-200 tabular-nums sm:text-sm">
                {prizeTokens > 0 ? `${prizeTokens} A` : 'Open Room'}
              </span>
              {(tournament.per_kill_tokens ?? 0) > 0 && (
                <span className="text-[9px] font-bold text-cyan-300 sm:text-[10px]">
                  +{tournament.per_kill_tokens}/Kill
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-sky-400/20 bg-sky-500/[0.07] px-2.5 py-1.5 sm:rounded-xl sm:px-3 sm:py-2">
            <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-sky-300/80 sm:text-[10px]">
              <span>Entry Fee</span>
              <Coins className="h-2.5 w-2.5 text-sky-300 sm:h-3 sm:w-3" />
            </div>
            <div className="mt-0.5 font-mono text-xs font-extrabold text-white tabular-nums sm:text-sm">
              {entryFee > 0 ? `${entryFee} Tokens` : tCommon('freeEntry')}
            </div>
          </div>
        </div>

        {!hasStarted && (
          <TournamentCountdown
            targetIso={countdownTarget}
            createdAtIso={tournament.created_at}
            label="Starts In"
          />
        )}

        {hasStarted && (
          <TournamentMatchStatusBox status={effectiveStatus} locale={locale} />
        )}

        {/* Map & Slot Progress */}
        <div className="space-y-1 sm:space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300 sm:gap-3 sm:text-xs">
            <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
              <MapPin className="h-3 w-3 shrink-0 text-sky-400 sm:h-3.5 sm:w-3.5" />
              <span className="truncate font-medium">{tournament.map}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <Users className="h-3 w-3 shrink-0 text-sky-300 sm:h-3.5 sm:w-3.5" />
              <span className="tabular-nums font-medium text-slate-200">
                {hasStarted
                  ? `${Math.max(0, totalSlots - remainingSlots)} / ${totalSlots} Joined`
                  : remainingSlots > 0
                    ? t('labels.slotsRemaining', {
                        remaining: remainingSlots,
                        total: totalSlots,
                      })
                    : t('labels.slotsFull')}
              </span>
            </div>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${filledPct}%` }}
            />
          </div>
        </div>

        <div className="mt-auto pt-0.5">
          <Button
            className={`h-9 w-full justify-between rounded-lg px-3 text-xs font-bold sm:h-11 sm:rounded-xl sm:px-4 sm:text-sm ${
              canJoinNow
                ? 'border-0 bg-gradient-to-b from-sky-500 to-blue-600 text-white shadow-[0_10px_24px_-8px_rgba(14,165,233,0.6),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110'
                : effectiveStatus === 'registration_closed'
                  ? 'border border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                  : 'border border-sky-400/35 bg-gradient-to-b from-sky-500/20 to-blue-600/20 text-sky-100 hover:border-sky-400/65 hover:bg-sky-500/25 hover:text-white'
            }`}
            size="lg"
            variant={canJoinNow ? 'default' : 'outline'}
            asChild
          >
            <Link href={`/tournaments/${tournament.slug}`}>
              <span className="flex items-center gap-1.5 sm:gap-2">
                <Users className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span>
                  {canJoinNow
                    ? 'Join Match'
                    : effectiveStatus === 'registration_closed'
                      ? 'Registration Closed'
                      : tCommon('viewDetails')}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
            </Link>
          </Button>
        </div>
      </div>
    </EsportsCardMotion>
  );
}
