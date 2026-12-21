/**
 * File: src/lib/utilities/cn.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: cn, pickLocalized, slugify, formatDateTime, teamSizeForMode, sortTournamentsBySoonest (+8 mo...
 * Key internal imports: @/types/database.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Locale } from '@/types/database';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function pickLocalized(
  locale: Locale | string,
  enValue: string | null | undefined,
  hiValue: string | null | undefined
): string {
  if (locale === 'hi' && hiValue && hiValue.trim().length > 0) {
    return hiValue;
  }
  return enValue ?? '';
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

export function formatDateTime(dateIso: string, locale: Locale | string = 'en', timeZone = 'Asia/Kolkata'): string {
  try {
    const formatted = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(dateIso));
    // Normalize Node vs browser ICU casing differences (am/pm -> AM/PM) to prevent SSR hydration mismatch
    return formatted.replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
  } catch {
    return dateIso;
  }
}

export function teamSizeForMode(mode: 'solo' | 'duo' | 'squad' | 'custom', customSize = 4): number {
  switch (mode) {
    case 'solo':
      return 1;
    case 'duo':
      return 2;
    case 'squad':
      return 4;
    case 'custom':
      return Math.max(1, Math.min(12, customSize));
  }
}

/**
 * Sorts matches/tournaments so the nearest upcoming/live event (smallest time until start_at)
 * appears first (e.g., 5 min -> 1st, 20 min -> 2nd), while completed/cancelled/past events go last.
 */
export function sortTournamentsBySoonest<
  T extends { start_at: string; status?: string },
>(items: T[], nowMs = Date.now()): T[] {
  const activeGraceMs = 15 * 60_000;
  return [...items].sort((a, b) => {
    const aTime = new Date(a.start_at).getTime();
    const bTime = new Date(b.start_at).getTime();
    const aFinished = a.status === 'completed' || a.status === 'cancelled';
    const bFinished = b.status === 'completed' || b.status === 'cancelled';
    const aUpcoming = !aFinished && aTime >= nowMs - activeGraceMs;
    const bUpcoming = !bFinished && bTime >= nowMs - activeGraceMs;

    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    if (aUpcoming && bUpcoming) {
      return Math.abs(aTime - nowMs) - Math.abs(bTime - nowMs) || aTime - bTime;
    }
    return bTime - aTime;
  });
}

export type EffectiveTournamentStatus =
  | 'draft'
  | 'published'
  | 'registration_open'
  | 'registration_closed'
  | 'live'
  | 'completed'
  | 'cancelled';

/**
 * Computes the single source-of-truth match status from database status + schedule dates + slot capacity
 * so expired matches never show "Registration Open" alongside a closed countdown or join button.
 */
export function resolveEffectiveTournamentStatus(
  tournament: {
    status: string;
    registration_end: string;
    start_at: string;
    remaining_slots?: number | null;
  },
  nowMs = Date.now()
): EffectiveTournamentStatus {
  const status = (tournament.status || 'published') as EffectiveTournamentStatus;
  if (status === 'draft' || status === 'cancelled' || status === 'completed') {
    return status;
  }

  const regEndMs = Date.parse(tournament.registration_end);
  const startMs = Date.parse(tournament.start_at);
  const completedCutoffMs = Number.isFinite(startMs) ? startMs + 4 * 3_600_000 : NaN;

  if (Number.isFinite(completedCutoffMs) && nowMs >= completedCutoffMs) {
    return 'completed';
  }

  // Auto-transition to live ("Tournament Started") as soon as scheduled start time arrives
  if (
    Number.isFinite(startMs) &&
    nowMs >= startMs &&
    (status === 'published' || status === 'registration_open' || status === 'registration_closed' || status === 'live')
  ) {
    return 'live';
  }

  if (status === 'registration_open') {
    if (Number.isFinite(regEndMs) && nowMs >= regEndMs) {
      return 'registration_closed';
    }
    if (typeof tournament.remaining_slots === 'number' && tournament.remaining_slots <= 0) {
      return 'registration_closed';
    }
  }

  return status;
}

export function getTournamentStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'registration_open':
      return 'Registration Started';
    case 'registration_closed':
      return 'Registration Closed';
    case 'live':
      return 'Tournament Started';
    case 'completed':
      return 'Tournament Closed';
    case 'cancelled':
      return 'Cancelled';
    case 'published':
      return 'Upcoming';
    case 'draft':
      return 'Draft';
    default:
      return 'Registration Started';
  }
}

const ACTIVE_USER_TOURNAMENT_STATUSES: EffectiveTournamentStatus[] = [
  'registration_open',
  'live',
  'published',
];

const POST_START_LOCK_MS = 8 * 60_000;

export function isTournamentPostStartLocked(
  tournament: { status?: string | null; start_at: string },
  nowMs = Date.now()
): boolean {
  const status = tournament.status || '';
  if (status === 'completed' || status === 'cancelled' || status === 'draft') {
    return false;
  }
  const startMs = Date.parse(tournament.start_at);
  return Number.isFinite(startMs) && nowMs >= startMs + POST_START_LOCK_MS;
}

/**
 * Entry tokens may ONLY be refunded on tournament deletion when the tournament
 * has not started or been played yet, is deleted strictly BEFORE start_at, and
 * has zero win rewards released.
 */
export function isTournamentDeleteRefundEligible(
  tournament: { status?: string | null; start_at?: string | null },
  hasRewards = false,
  nowMs = Date.now()
): boolean {
  if (hasRewards) return false;
  const status = (tournament.status || '').toLowerCase();
  if (status === 'live' || status === 'completed' || status === 'cancelled') {
    return false;
  }
  const startMs = tournament.start_at ? Date.parse(tournament.start_at) : NaN;
  if (!Number.isFinite(startMs) || startMs <= nowMs) {
    return false;
  }
  return true;
}

export function isActiveUserTournamentStatus(status: string | null | undefined): boolean {
  return status === 'registration_open' || status === 'live' || status === 'published';
}

/**
 * Checks whether a tournament row is currently open for joining (before start_at
 * and registration_end, and while status is registration_open).
 */
export function evaluateTournamentJoinEligibility(
  tournament: {
    status?: string | null;
    start_at?: string | null;
    registration_end?: string | null;
  } | null | undefined,
  nowMs = Date.now()
): { allowed: true } | { allowed: false; reason: string; code: 'TOURNAMENT_JOIN_CLOSED' } {
  if (!tournament) {
    return { allowed: true };
  }

  const startMs =
    typeof tournament.start_at === 'string' ? Date.parse(tournament.start_at) : NaN;
  const regEndMs =
    typeof tournament.registration_end === 'string' ? Date.parse(tournament.registration_end) : NaN;
  const hasStartedByClock = Number.isFinite(startMs) && nowMs >= startMs;
  const hasClosedByRegEnd = Number.isFinite(regEndMs) && nowMs >= regEndMs;
  const statusBlocked =
    typeof tournament.status === 'string' && tournament.status !== 'registration_open';

  if (hasStartedByClock || statusBlocked || hasClosedByRegEnd) {
    return {
      allowed: false,
      code: 'TOURNAMENT_JOIN_CLOSED',
      reason:
        hasStartedByClock || tournament.status === 'live'
          ? 'Tournament has already started. Joining is closed.'
          : 'Tournament registration is closed.',
    };
  }

  return { allowed: true };
}

/**
 * Strips heavy description/rules copy blobs not rendered in lobby list cards,
 * keeping serialized RSC Flight payloads small on public listing pages.
 */
export function compactTournamentListItems<
  T extends {
    description_en?: string;
    description_hi?: string;
    highlights_en?: string | null;
    highlights_hi?: string | null;
    rules_en?: string;
    rules_hi?: string;
    reward_description_en?: string;
    reward_description_hi?: string;
  },
>(items: T[]): T[] {
  return items.map((item) => ({
    ...item,
    description_en: '',
    description_hi: '',
    highlights_en: '',
    highlights_hi: '',
    rules_en: '',
    rules_hi: '',
    reward_description_en: '',
    reward_description_hi: '',
  }));
}
