'use client';

/**
 * File: src/components/tournament/tournament-match-status-box.tsx
 * Kya Kam Hai (Job): Displays a compact status box in place of the countdown timer once a match has started, ended/winners declared, or been cancelled.
 * Controls Features: Red "STARTED" box during live matches and "TOURNAMENT OVER / MATCH ENDED" box after completion or winner declaration.
 * Security & Parity: Zero countdown digits once started and preserves card grid height parity across upcoming, live, and completed cards.
 * Exports: TournamentMatchStatusBox, getTournamentTimingBoxContent.
 * Dependencies: react, lucide-react, @/types/database, @/components/animations/motion-primitives.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { Ban, Trophy } from 'lucide-react';
import { LivePulseBeacon } from '@/components/animations/motion-primitives';
import type { TournamentStatus } from '@/types/database';

export type StartedBoxStatus = Extract<TournamentStatus, 'live' | 'completed' | 'cancelled'>;

interface StatusBoxTheme {
  badgeLabelEn: string;
  badgeLabelHi: string;
  captionEn: string;
  captionHi: string;
  headlineEn: string;
  headlineHi: string;
  wrapperClass: string;
  badgeClass: string;
  captionClass: string;
  headlineBoxClass: string;
  headlineTextClass: string;
  barTrackClass: string;
  barFillClass: string;
}

const STATUS_BOX_THEMES: Record<StartedBoxStatus, StatusBoxTheme> = {
  live: {
    badgeLabelEn: 'LIVE MATCH',
    badgeLabelHi: 'लाइव मैच',
    captionEn: 'Match Started',
    captionHi: 'मैच शुरू',
    headlineEn: 'STARTED',
    headlineHi: 'STARTED • शुरू',
    wrapperClass:
      'border-[#ff4d6d]/35 bg-[linear-gradient(135deg,rgba(255,77,109,0.14)_0%,rgba(12,15,26,0.96)_55%,rgba(7,9,15,0.98)_100%)] shadow-[0_14px_30px_-18px_rgba(255,77,109,0.6)]',
    badgeClass: 'border-[#ff4d6d]/40 bg-[#ff4d6d]/16 text-[#ffd6de]',
    captionClass: 'text-[#ff8fa3]',
    headlineBoxClass:
      'border-[#ff4d6d]/35 bg-[linear-gradient(180deg,rgba(255,77,109,0.18)_0%,rgba(18,12,24,0.9)_100%)] shadow-[inset_0_1px_0_rgba(255,143,163,0.3)]',
    headlineTextClass: 'text-white [text-shadow:0_0_14px_rgba(255,77,109,0.5)]',
    barTrackClass: 'bg-white/[0.08]',
    barFillClass: 'bg-gradient-to-r from-[#e11d48] via-[#ff4d6d] to-[#ff8fa3]',
  },
  completed: {
    badgeLabelEn: 'MATCH ENDED',
    badgeLabelHi: 'मैच समाप्त',
    captionEn: 'Winners Declared',
    captionHi: 'विजेता घोषित',
    headlineEn: 'TOURNAMENT OVER',
    headlineHi: 'TOURNAMENT OVER',
    wrapperClass:
      'border-amber-400/40 bg-gradient-to-br from-slate-900/95 via-[#131826] to-[#080d16] shadow-[0_0_20px_rgba(245,158,11,0.08)]',
    badgeClass: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
    captionClass: 'text-slate-400',
    headlineBoxClass: 'border-slate-700/80 bg-slate-950/85',
    headlineTextClass: 'text-amber-100',
    barTrackClass: 'bg-slate-800/90',
    barFillClass: 'bg-gradient-to-r from-amber-500/85 via-slate-400/75 to-amber-400/85',
  },
  cancelled: {
    badgeLabelEn: 'CANCELLED',
    badgeLabelHi: 'रद्द',
    captionEn: 'Match Ended',
    captionHi: 'टूर्नामेंट रद्द',
    headlineEn: 'TOURNAMENT CANCELLED',
    headlineHi: 'TOURNAMENT CANCELLED',
    wrapperClass:
      'border-slate-700/70 bg-gradient-to-br from-slate-900/90 via-[#0d121d] to-[#070a11]',
    badgeClass: 'border-slate-600/50 bg-slate-800/75 text-slate-300',
    captionClass: 'text-slate-400',
    headlineBoxClass: 'border-slate-700/70 bg-slate-950/80',
    headlineTextClass: 'text-slate-200',
    barTrackClass: 'bg-slate-800',
    barFillClass: 'bg-slate-600/80',
  },
};

/**
 * Resolves normalized copy & visual variant key for started/completed/cancelled tournaments.
 */
export function getTournamentTimingBoxContent(status: TournamentStatus, locale = 'en') {
  const normalized: StartedBoxStatus =
    status === 'completed' ? 'completed' : status === 'cancelled' ? 'cancelled' : 'live';
  const theme = STATUS_BOX_THEMES[normalized];
  const isHi = locale === 'hi';

  return {
    normalizedStatus: normalized,
    badgeLabel: isHi ? theme.badgeLabelHi : theme.badgeLabelEn,
    caption: isHi ? theme.captionHi : theme.captionEn,
    headline: isHi ? theme.headlineHi : theme.headlineEn,
    theme,
  };
}

/**
 * Renders the red "STARTED" box or "TOURNAMENT OVER / MATCH ENDED" box in the countdown slot.
 */
export function TournamentMatchStatusBox({
  status,
  locale = 'en',
}: {
  status: TournamentStatus;
  locale?: string;
}) {
  const { normalizedStatus, badgeLabel, caption, headline, theme } =
    getTournamentTimingBoxContent(status, locale);

  return (
    <div
      data-status-box={normalizedStatus}
      aria-label={`${headline} — ${caption}`}
      className={`relative overflow-hidden rounded-xl border p-2 sm:p-2.5 ${theme.wrapperClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] ${theme.badgeClass}`}
        >
          {normalizedStatus === 'live' ? (
            <LivePulseBeacon color="bg-rose-400" />
          ) : normalizedStatus === 'completed' ? (
            <Trophy className="h-3 w-3 shrink-0 text-amber-300" />
          ) : (
            <Ban className="h-3 w-3 shrink-0 text-slate-400" />
          )}
          <span>{badgeLabel}</span>
        </span>
        <span className={`truncate text-[10px] font-semibold uppercase tracking-wider ${theme.captionClass}`}>
          {caption}
        </span>
      </div>

      <div className={`mt-1.5 rounded-lg border px-3 py-1.5 text-center ${theme.headlineBoxClass}`}>
        <span
          className={`block font-display text-xs font-black uppercase tracking-[0.18em] sm:text-sm ${theme.headlineTextClass}`}
        >
          {headline}
        </span>
      </div>

      <div className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${theme.barTrackClass}`}>
        <div className={`h-full w-full rounded-full ${theme.barFillClass}`} />
      </div>
    </div>
  );
}
