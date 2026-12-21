/**
 * File: tests/unit/prize-calculator.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Free Fire Room Slots & 3-5% Owner Margin Rec...
 * Directives: module entrypoint | Suites: Free Fire Room Slots & 3-5% Owner Margin Recommender.
 * Key internal imports: @/lib/tournaments/prize-calculator.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import {
  calculatePrizeRecommendation,
  distributePoolAcrossWinners,
  getEstimatedPlayersCount,
  getRecommendedRoomSlots,
  sanitizeMatchSlotCount,
} from '@/lib/tournaments/prize-calculator';

describe('Free Fire Room Slots & 3-5% Owner Margin Recommender', () => {
  it('enforces exact Free Fire player counts for 1v1, 2v2, and 4v4 rooms', () => {
    expect(getRecommendedRoomSlots('solo', 'custom')).toBe(2);
    expect(getRecommendedRoomSlots('duo', 'clash_squad')).toBe(4);
    expect(getRecommendedRoomSlots('squad', 'cs_rank')).toBe(8);
    expect(getRecommendedRoomSlots('squad', 'cs_rank', true)).toBe(2);
    expect(getEstimatedPlayersCount('squad', 2, true, 4)).toBe(8);
    expect(getRecommendedRoomSlots('solo', 'br_rank')).toBe(46);
    expect(getRecommendedRoomSlots('duo', 'br_rank')).toBe(23);
    expect(getRecommendedRoomSlots('squad', 'br_rank')).toBe(12);

    // Prevent accidental 10-12 seats in 1v1 / 2v2 / 4v4 rooms
    expect(sanitizeMatchSlotCount({ mode: 'solo', gameMode: 'custom', requestedSlots: 12 })).toBe(2);
    expect(sanitizeMatchSlotCount({ mode: 'duo', gameMode: 'clash_squad', requestedSlots: 10 })).toBe(4);
    expect(sanitizeMatchSlotCount({ mode: 'squad', gameMode: 'cs_rank', requestedSlots: 12 })).toBe(8);
    expect(sanitizeMatchSlotCount({ mode: 'duo', gameMode: 'cs_rank', isTeamVsTeam: true, requestedSlots: 10 })).toBe(2);
  });

  it('computes recommended winner prizes retaining a 3-5% owner fee', () => {
    const solo1v1 = calculatePrizeRecommendation({
      entryFee: 50,
      maximumSlots: 2,
      mode: 'solo',
      gameMode: 'custom',
      marginPercent: 4,
    });
    expect(solo1v1.totalCollected).toBe(100);
    expect(solo1v1.ownerProfitTokens).toBe(4);
    expect(solo1v1.recommendedPrizePool).toBe(96);

    const cs4v4 = calculatePrizeRecommendation({
      entryFee: 100,
      maximumSlots: 8,
      mode: 'squad',
      gameMode: 'cs_rank',
      marginPercent: 4,
    });
    expect(cs4v4.totalPlayers).toBe(8);
    expect(cs4v4.totalCollected).toBe(800);
    expect(cs4v4.ownerProfitTokens).toBe(32);
    expect(cs4v4.recommendedPrizePool).toBe(768);

    const tvt5Pct = calculatePrizeRecommendation({
      entryFee: 100,
      maximumSlots: 2,
      mode: 'squad',
      gameMode: 'cs_rank',
      isTeamVsTeam: true,
      marginPercent: 5,
    });
    expect(tvt5Pct.totalPlayers).toBe(8);
    expect(tvt5Pct.ownerProfitTokens).toBe(10);
    expect(tvt5Pct.recommendedPrizePool).toBe(190);

    const zeroFee = calculatePrizeRecommendation({
      entryFee: 100,
      maximumSlots: 2,
      mode: 'solo',
      gameMode: 'custom',
      marginPercent: 0,
    });
    expect(zeroFee.ownerProfitTokens).toBe(0);
    expect(zeroFee.recommendedPrizePool).toBe(200);

    const fifteenPct = calculatePrizeRecommendation({
      entryFee: 100,
      maximumSlots: 8,
      mode: 'squad',
      gameMode: 'cs_rank',
      marginPercent: 15,
    });
    expect(fifteenPct.ownerProfitTokens).toBe(120);
    expect(fifteenPct.recommendedPrizePool).toBe(680);
  });

  it('evenly distributes a token pool across selected winning IDs with remainder on first winner', () => {
    expect(distributePoolAcrossWinners(768, ['p1', 'p2', 'p3', 'p4'])).toEqual({
      p1: 192,
      p2: 192,
      p3: 192,
      p4: 192,
    });
    expect(distributePoolAcrossWinners(100, ['a', 'b', 'c', 'a'])).toEqual({
      a: 34,
      b: 33,
      c: 33,
    });
    expect(distributePoolAcrossWinners(0, ['p1'])).toEqual({ p1: 0 });
    expect(distributePoolAcrossWinners(500, [])).toEqual({});
  });
});
