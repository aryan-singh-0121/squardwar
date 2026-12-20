import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatLocalInputFromIso } from '@/components/admin/quick-datetime-picker';
import { computeHourMinuteCountdown } from '@/components/animations/tournament-hud';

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
  });
});
