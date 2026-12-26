/**
 * File: tests/unit/match-countdown-and-schedule.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Match countdown display and admin schedule timezone integrity.
 * Controls Features: Match countdown HUD & IST start-time scheduler.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: node:fs, node:path, vitest, @/components/admin/quick-datetime-picker, @/components/animations/tournament-hud (+1 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatLocalInputFromIso } from '@/components/admin/quick-datetime-picker';
import { computeHourMinuteCountdown } from '@/components/animations/tournament-hud';
import { evaluateTournamentJoinEligibility } from '@/lib/utilities/cn';
import { getTournamentTimingBoxContent } from '@/components/tournament/tournament-match-status-box';

describe('Match countdown display and admin schedule timezone integrity', () => {
  it('computes upcoming hour/minute countdown values before match start', () => {
    const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
    const createdAtIso = '2026-12-20T08:00:00.000Z';

    const upcoming = computeHourMinuteCountdown(
      '2026-12-20T14:15:00.000Z',
      nowMs,
      createdAtIso
    );
    expect(upcoming.diff).toBe((2 * 60 + 15) * 60_000);
    expect(upcoming.hours).toBe(2);
    expect(upcoming.minutes).toBe(15);
    expect(upcoming.isCritical).toBe(false);
    expect(upcoming.isUrgent).toBe(false);
    expect(upcoming.humanRemaining).toBe('Starts in 2h 15m');

    const urgent = computeHourMinuteCountdown(
      '2026-12-20T12:04:00.000Z',
      nowMs,
      createdAtIso
    );
    expect(urgent.hours).toBe(0);
    expect(urgent.minutes).toBe(4);
    expect(urgent.isCritical).toBe(true);
    expect(urgent.isUrgent).toBe(true);
    expect(urgent.humanRemaining).toBe('Starts in 4m');
  });

  it('keeps 00:00 countdown values alongside live elapsed duration once started', () => {
    const startIso = '2026-12-19T17:29:00.000Z';
    const atStart = computeHourMinuteCountdown(startIso, Date.parse(startIso));
    expect(atStart.diff).toBe(0);
    expect(atStart.hours).toBe(0);
    expect(atStart.minutes).toBe(0);
    expect(atStart.remainingPct).toBe(100);
    expect(atStart.humanRemaining).toBe('Live now');

    const liveLater = computeHourMinuteCountdown(
      startIso,
      Date.parse('2026-12-19T21:28:13.000Z')
    );
    expect(liveLater.diff).toBe(0);
    expect(liveLater.hours).toBe(0);
    expect(liveLater.minutes).toBe(0);
    expect(liveLater.remainingPct).toBe(100);
    expect(liveLater.humanRemaining).toBe('Live 3h 59m');
  });

  it('preserves local clock time when loading UTC ISO timestamps into the admin datetime picker', () => {
    const futureMs = Date.UTC(2026, 11, 20, 15, 45, 0, 0);
    const localInput = formatLocalInputFromIso(new Date(futureMs).toISOString());
    expect(new Date(localInput).getTime()).toBe(futureMs);

    const fallbackMs = Date.UTC(2026, 11, 21, 9, 30, 0, 0);
    const fallbackInput = formatLocalInputFromIso(null, fallbackMs);
    expect(new Date(fallbackInput).getTime()).toBe(fallbackMs);
  });

  it('always passes "Starts In" countdown label on TournamentCard and avoids UTC slicing in TournamentManager', () => {
    const cardSource = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/tournament-card.tsx'),
      'utf8'
    );
    expect(cardSource).toContain('<TournamentCountdown');
    expect(cardSource).toContain('label="Starts In"');

    const managerSource = readFileSync(
      resolve(process.cwd(), 'src/components/admin/tournament-manager.tsx'),
      'utf8'
    );
    expect(managerSource).toContain('formatLocalInputFromIso(t.start_at)');
    expect(managerSource).not.toContain('.toISOString().slice(0, 16)');
    expect(managerSource).not.toContain('t.start_at.slice(0, 16)');

    const hudSource = readFileSync(
      resolve(process.cwd(), 'src/components/animations/tournament-hud.tsx'),
      'utf8'
    );
    expect(hudSource).toContain('ax-countdown-digit');
    expect(hudSource).toContain('ax-countdown-colon');
    expect(hudSource).toContain('ax-countdown-shimmer');

    const pickerSource = readFileSync(
      resolve(process.cwd(), 'src/components/admin/quick-datetime-picker.tsx'),
      'utf8'
    );
    expect(pickerSource).toContain('computeHourMinuteCountdown');
    expect(pickerSource).toContain('Starts: {friendlyTime}');
    expect(pickerSource).toContain('Users see:');

    const exNow = Date.parse('2026-12-20T09:02:00.000Z');
    const ex38 = computeHourMinuteCountdown('2026-12-20T09:40:00.000Z', exNow);
    expect(ex38.hours).toBe(0);
    expect(ex38.minutes).toBe(38);
    expect(ex38.humanRemaining).toBe('Starts in 38m');

    const ex88 = computeHourMinuteCountdown('2026-12-20T10:30:00.000Z', exNow);
    expect(ex88.hours).toBe(1);
    expect(ex88.minutes).toBe(28);
    expect(ex88.humanRemaining).toBe('Starts in 1h 28m');
  });

  it('hides countdown time and join options once a tournament has started and blocks late joins', () => {
    const nowMs = Date.parse('2026-12-20T10:00:00.000Z');
    expect(
      evaluateTournamentJoinEligibility(
        {
          status: 'registration_open',
          start_at: '2026-12-20T10:30:00.000Z',
          registration_end: '2026-12-20T10:25:00.000Z',
        },
        nowMs
      )
    ).toEqual({ allowed: true });

    const startedByClock = evaluateTournamentJoinEligibility(
      {
        status: 'registration_open',
        start_at: '2026-12-20T09:59:00.000Z',
        registration_end: '2026-12-20T09:55:00.000Z',
      },
      nowMs
    );
    expect(startedByClock).toMatchObject({ allowed: false, code: 'TOURNAMENT_JOIN_CLOSED' });

    const startedByStatus = evaluateTournamentJoinEligibility(
      {
        status: 'live',
        start_at: '2026-12-20T09:30:00.000Z',
        registration_end: '2026-12-20T09:25:00.000Z',
      },
      nowMs
    );
    expect(startedByStatus).toMatchObject({ allowed: false, code: 'TOURNAMENT_JOIN_CLOSED' });

    const cardSource = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/tournament-card.tsx'),
      'utf8'
    );
    expect(cardSource).toContain('!hasStarted && (');
    expect(cardSource).toContain("['live', 'completed', 'cancelled'].includes(effectiveStatus)");

    const detailPageSource = readFileSync(
      resolve(process.cwd(), 'src/app/[locale]/tournaments/[slug]/page.tsx'),
      'utf8'
    );
    expect(detailPageSource).toContain('{!hasStarted && (');
    expect(detailPageSource).toContain('hasStarted ? undefined :');

    const seatGridSource = readFileSync(
      resolve(process.cwd(), 'src/components/tournament/match-room-seat-grid.tsx'),
      'utf8'
    );
    expect(seatGridSource).toContain('registrationOpen ? `OPEN SEATS');
    expect(seatGridSource).toContain('{registrationOpen && (');
    expect(cardSource).toContain('TournamentMatchStatusBox');
    expect(detailPageSource).toContain('TournamentMatchStatusBox');
  });

  it('shows red STARTED status box when live and TOURNAMENT OVER / MATCH ENDED when completed', () => {
    const liveEn = getTournamentTimingBoxContent('live', 'en');
    expect(liveEn.normalizedStatus).toBe('live');
    expect(liveEn.headline).toBe('STARTED');
    expect(liveEn.caption).toBe('Match Started');
    expect(liveEn.theme.wrapperClass).toContain('#ff4d6d');
    expect(liveEn.theme.headlineBoxClass).toContain('#ff4d6d');

    const completedEn = getTournamentTimingBoxContent('completed', 'en');
    expect(completedEn.normalizedStatus).toBe('completed');
    expect(completedEn.badgeLabel).toBe('MATCH ENDED');
    expect(completedEn.headline).toBe('TOURNAMENT OVER');
    expect(completedEn.caption).toBe('Winners Declared');

    const completedHi = getTournamentTimingBoxContent('completed', 'hi');
    expect(completedHi.badgeLabel).toBe('मैच समाप्त');
    expect(completedHi.headline).toBe('TOURNAMENT OVER');

    const cancelledEn = getTournamentTimingBoxContent('cancelled', 'en');
    expect(cancelledEn.normalizedStatus).toBe('cancelled');
    expect(cancelledEn.headline).toBe('TOURNAMENT CANCELLED');
  });
});
