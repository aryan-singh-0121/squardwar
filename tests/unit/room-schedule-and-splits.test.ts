import { describe, expect, it } from 'vitest';
import {
  computeSideWinnerSplits,
  sanitizeMatchSlotCount,
} from '@/lib/tournaments/prize-calculator';
import { computeRoomReleaseIso } from '@/features/tournaments/room-access';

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
});
