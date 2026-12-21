/**
 * File: tests/unit/room-schedule-and-splits.test.ts
 * Purpose: Vitest automated unit & regression test suite validating 49-player BR slots, Side winner splits & Roo...
 * Directives: module entrypoint | Suites: 49-player BR slots, Side winner splits & Room release schedule.
 * Key internal imports: @/lib/tournaments/prize-calculator, @/features/tournaments/room-access, @/lib/u...
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import {
  computeSideWinnerSplits,
  sanitizeMatchSlotCount,
} from '@/lib/tournaments/prize-calculator';
import { computeRoomReleaseIso } from '@/features/tournaments/room-access';
import {
  getTournamentStatusLabel,
  resolveEffectiveTournamentStatus,
} from '@/lib/utilities/cn';
import { isReportWindowOpen } from '@/features/tournaments/player-reports';
import { isWithdrawalRequestEnabled } from '@/lib/utilities/payment-policy';

describe('49-player BR slots, Side winner splits & Room release schedule', () => {
  it('supports up to 49 players in Solo BR Ranked and Duo BR Ranked while keeping 1v1/2v2/4v4 exact', () => {
    expect(sanitizeMatchSlotCount({ mode: 'solo', gameMode: 'custom', requestedSlots: 10 })).toBe(2);
    expect(sanitizeMatchSlotCount({ mode: 'duo', gameMode: 'custom', requestedSlots: 10 })).toBe(4);
    expect(sanitizeMatchSlotCount({ mode: 'squad', gameMode: 'cs_rank', requestedSlots: 16 })).toBe(8);
    expect(sanitizeMatchSlotCount({ mode: 'solo', gameMode: 'br_rank', requestedSlots: 49 })).toBe(49);
    expect(sanitizeMatchSlotCount({ mode: 'duo', gameMode: 'br_rank', requestedSlots: 49 })).toBe(49);
  });

  it('auto-suggests editable winning tokens per side with owner margin from collected entry fees', () => {
    const res = computeSideWinnerSplits({
      entryFee: 50,
      ownerMarginPercent: 4,
      preset: 'side_b',
      participants: [
        { registrationId: 'r1', userId: 'u1', seatNumber: 1, playerIgn: 'A1', playerUid: '1111111111' },
        { registrationId: 'r2', userId: 'u2', seatNumber: 2, playerIgn: 'B1', playerUid: '2222222222' },
        { registrationId: 'r3', userId: 'u3', seatNumber: 3, playerIgn: 'A2', playerUid: '3333333333' },
        { registrationId: 'r4', userId: 'u4', seatNumber: 4, playerIgn: 'B2', playerUid: '4444444444' },
      ],
    });

    // 4 * 50 = 200 collected; 4% margin = 8 owner tokens; 192 split across Side B (seats 2 & 4) = 96 each
    expect(res.totalCollected).toBe(200);
    expect(res.ownerBenefitTokens).toBe(8);
    expect(res.distributablePool).toBe(192);
    expect(res.payouts.find((p) => p.seatNumber === 1)?.suggestedTokens).toBe(0);
    expect(res.payouts.find((p) => p.seatNumber === 2)?.suggestedTokens).toBe(96);
    expect(res.payouts.find((p) => p.seatNumber === 4)?.suggestedTokens).toBe(96);
  });

  it('computes room release timestamp immediately when mode=now or X minutes before match start', () => {
    const fixedNow = Date.parse('2026-12-20T10:00:00.000Z');
    const scheduled = '2026-12-20T12:00:00.000Z';

    const immediate = computeRoomReleaseIso({
      scheduledAtIso: scheduled,
      mode: 'now',
      nowMs: fixedNow,
    });
    expect(immediate.isImmediate).toBe(true);
    expect(immediate.releaseAtIso).toBe('2026-12-20T10:00:00.000Z');

    const before30 = computeRoomReleaseIso({
      scheduledAtIso: scheduled,
      mode: 'before_match',
      minutesBefore: 30,
      nowMs: fixedNow,
    });
    expect(before30.isImmediate).toBe(false);
    expect(before30.releaseAtIso).toBe('2026-12-20T11:30:00.000Z');
  });

  it('auto-transitions tournament status at start_at, closes reg on zero seats, and opens report button at +10m', () => {
    const startIso = '2026-12-20T12:00:00.000Z';
    const regEndIso = '2026-12-20T12:00:00.000Z';

    expect(
      resolveEffectiveTournamentStatus(
        { status: 'registration_open', registration_end: regEndIso, start_at: startIso, remaining_slots: 2 },
        Date.parse('2026-12-20T11:50:00.000Z')
      )
    ).toBe('registration_open');

    expect(
      resolveEffectiveTournamentStatus(
        { status: 'registration_open', registration_end: regEndIso, start_at: startIso, remaining_slots: 0 },
        Date.parse('2026-12-20T11:50:00.000Z')
      )
    ).toBe('registration_closed');

    const atStart = resolveEffectiveTournamentStatus(
      { status: 'registration_open', registration_end: regEndIso, start_at: startIso, remaining_slots: 2 },
      Date.parse('2026-12-20T12:00:00.000Z')
    );
    expect(atStart).toBe('live');
    expect(getTournamentStatusLabel(atStart)).toBe('Tournament Started');

    expect(
      resolveEffectiveTournamentStatus(
        { status: 'live', registration_end: regEndIso, start_at: startIso, remaining_slots: 0 },
        Date.parse('2026-12-20T16:05:00.000Z')
      )
    ).toBe('completed');
    expect(getTournamentStatusLabel('completed')).toBe('Tournament Closed');

    expect(isReportWindowOpen(startIso, Date.parse('2026-12-20T12:09:59.000Z'))).toBe(false);
    expect(isReportWindowOpen(startIso, Date.parse('2026-12-20T12:10:00.000Z'))).toBe(true);
  });

  it('allows A-token withdrawals when manual AR topups or real INR are enabled', () => {
    const prevReal = process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
    const prevManual = process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED;
    try {
      process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';
      process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = 'false';
      expect(isWithdrawalRequestEnabled()).toBe(false);

      process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = 'true';
      expect(isWithdrawalRequestEnabled()).toBe(true);
    } finally {
      if (prevReal === undefined) delete process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
      else process.env.NEXT_PUBLIC_REAL_INR_ENABLED = prevReal;
      if (prevManual === undefined) delete process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED;
      else process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED = prevManual;
    }
  });
});
