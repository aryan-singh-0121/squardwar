'use client';

import { useLocale, useTranslations } from 'next-intl';
import { motion } from 'framer-motion';
import { Calendar, MapPin, Trophy, Users, Clock, ArrowRight, Coins, Sparkles } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { TournamentWithSlots } from '@/types/database';
import { formatDateTime, pickLocalized, resolveEffectiveTournamentStatus } from '@/lib/utilities/cn';
import {
  optimizeStaticAssetPath,
  resolveCharacterForMode,
  resolveTournamentPoster,
} from '@/lib/utilities/posters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EsportsCardMotion, LivePulseBeacon } from '@/components/animations/motion-primitives';
import { TournamentCountdown } from '@/components/animations/tournament-hud';

const STATUS_BADGE_VARIANT: Record<string, 'default' | 'purple' | 'success' | 'warning' | 'danger' | 'muted'> = {
  registration_open: 'success',
  live: 'danger',
  published: 'default',
  registration_closed: 'warning',
  completed: 'purple',
  cancelled: 'muted',
  draft: 'muted',
};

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
  const reward = pickLocalized(
    locale,
    tournament.reward_description_en,
    tournament.reward_description_hi
  );

  const rawPoster =
    tournament.banner_url && tournament.banner_url.trim().length > 0
      ? tournament.banner_url
      : tournament.icon_url && tournament.icon_url.trim().length > 0
        ? tournament.icon_url
        : resolveTournamentPoster(null, tournament.game_mode, tournament.map);
  const poster = optimizeStaticAssetPath(rawPoster);
  const iconUrl = optimizeStaticAssetPath(tournament.icon_url);

  const fillPercent = Math.min(
    100,
    Math.round((tournament.reserved_slots / Math.max(1, tournament.maximum_slots)) * 100)
  );

  const countdownTarget =
    tournament.status === 'registration_open' ? tournament.registration_end : tournament.start_at;

  const entryFee = tournament.entry_fee ?? 0;
  const prizeTokens = tournament.winning_prize_tokens ?? 0;
  const effectiveStatus = resolveEffectiveTournamentStatus(tournament);
  const canJoinNow = effectiveStatus === 'registration_open' && tournament.remaining_slots > 0;

  return (
    <EsportsCardMotion
      index={index}
      className="ax-ff-frame ax-spotlight-card ax-esports-shine group flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:border-amber-400/75"
    >
      {/* Clean unobstructed admin-uploaded banner/image container */}
      <div className="relative h-52 w-full overflow-hidden bg-slate-950">
        <img
          src={poster}
          alt={title}
          width={640}
          height={360}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060913] via-[#060913]/25 to-transparent" />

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

        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="rounded-md border border-cyan-400/35 bg-slate-950/90 px-2.5 py-1 font-semibold text-cyan-300 backdrop-blur-sm">
            {t(`gameModes.${tournament.game_mode}`)}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {prizeTokens > 0 && (
              <motion.span
                animate={{ boxShadow: ['0 0 8px rgba(255,184,0,0.25)', '0 0 18px rgba(255,184,0,0.65)', '0 0 8px rgba(255,184,0,0.25)'] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center gap-1 rounded-md border border-amber-400/60 bg-gradient-to-r from-amber-500/25 to-orange-500/25 px-2.5 py-1 font-mono font-bold text-amber-200 backdrop-blur-sm"
              >
                <motion.span
                  animate={{ y: [0, -2, 0], rotate: [0, -8, 8, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="inline-flex"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                </motion.span>
                <span>Win {prizeTokens} A</span>
              </motion.span>
            )}

            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 font-mono font-bold text-emerald-300 backdrop-blur-sm">
              <Coins className="h-3.5 w-3.5 text-emerald-300" />
              <span>{entryFee > 0 ? `Entry ${entryFee} Tokens` : tCommon('freeEntry')}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <Badge variant={STATUS_BADGE_VARIANT[effectiveStatus] ?? 'default'}>
            {effectiveStatus === 'live' && <LivePulseBeacon color="bg-rose-400" />}
            <span>{t(`statuses.${effectiveStatus}`)}</span>
          </Badge>
          <Badge variant="purple">{t(`modes.${tournament.mode}`)}</Badge>
          {tournament.is_team_vs_team && (
            <Badge variant="warning" className="font-mono text-[10px]">
              TEAM VS TEAM • 1-PAY
            </Badge>
          )}
        </div>

        <h3 className="font-display text-2xl font-bold leading-snug text-white line-clamp-2">
          {title}
        </h3>

        {canJoinNow || effectiveStatus === 'published' ? (
          <div className="mt-3">
            <TournamentCountdown targetIso={countdownTarget} />
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-300">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-cyan-400" />
            <span className="truncate font-medium">{tournament.map}</span>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-violet-400" />
            <span className="truncate tabular-nums font-medium">
              {tournament.remaining_slots > 0
                ? t('labels.slotsRemaining', {
                    remaining: tournament.remaining_slots,
                    total: tournament.maximum_slots,
                  })
                : t('labels.slotsFull')}
            </span>
          </div>
          <div className="col-span-2 flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate" suppressHydrationWarning>
              {t('labels.regDeadline')}: {formatDateTime(tournament.registration_end, locale, tournament.timezone)}
            </span>
          </div>
          <div className="col-span-2 flex items-center gap-2 text-xs text-slate-400">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate" suppressHydrationWarning>
              {t('labels.startsAt')}: {formatDateTime(tournament.start_at, locale, tournament.timezone)}
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-xs text-slate-400 tabular-nums">
            <span>Slots Filled</span>
            <span>{fillPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[var(--ax-primary)] to-[var(--ax-secondary)] transition-all duration-500"
              style={{ width: `${fillPercent}%` }}
            />
          </div>
        </div>

        {(reward || prizeTokens > 0) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-slate-950/85 to-slate-950/90 p-3 text-sm text-slate-200">
            <motion.span
              animate={{ scale: [1, 1.15, 1] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
              className="mt-0.5 shrink-0"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
            </motion.span>
            <span className="line-clamp-2 text-xs leading-relaxed sm:text-sm">
              {prizeTokens > 0 ? `${prizeTokens} A Token Prize Pool • ` : ''}
              {reward}
            </span>
          </div>
        )}

        <div className="mt-auto pt-5">
          <Button className="w-full justify-between" size="lg" variant={canJoinNow ? 'default' : 'outline'} asChild>
            <Link href={`/tournaments/${tournament.slug}`}>
              <span className="flex items-center gap-2.5">
                <img
                  src={resolveCharacterForMode(tournament.mode, tournament.game_mode)}
                  alt=""
                  width={28}
                  height={28}
                  loading="lazy"
                  decoding="async"
                  className="h-7 w-7 rounded-md border border-slate-950/30 object-cover"
                />
                <span>
                  {canJoinNow
                    ? 'Pick Seat & Join'
                    : effectiveStatus === 'registration_closed'
                      ? 'Registration Closed'
                      : tCommon('viewDetails')}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </Button>
        </div>
      </div>
    </EsportsCardMotion>
  );
}
