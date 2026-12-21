/**
 * File: tests/unit/br-json-payout.test.ts
 * Purpose: Vitest automated unit & regression test suite validating parseBrPayoutJson.
 * Declarations: PARTICIPANTS | Suites: parseBrPayoutJson.
 * Key internal imports: @/lib/tournaments/br-json-payout.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import { parseBrPayoutJson, type BrJsonParticipantTarget } from '@/lib/tournaments/br-json-payout';

const PARTICIPANTS: BrJsonParticipantTarget[] = [
  { registrationId: 'reg-1', seatNumber: 1, playerUid: '2579249340', playerIgn: 'ARYAN_OP', username: 'aryan' },
  { registrationId: 'reg-2', seatNumber: 2, playerUid: '3112233445', playerIgn: 'RAJU_FF', username: 'raju' },
  { registrationId: 'reg-3', seatNumber: 5, playerUid: '9988776655', playerIgn: 'VIKRAM', username: 'vikram' },
];

describe('parseBrPayoutJson', () => {
  it('matches players by UID, seat number, and IGN and computes kills * rate or explicit prize', () => {
    const raw = JSON.stringify([
      { uid: '2579249340', kills: 5 },
      { seat: 2, kills: 2, prize: 75 },
      { ign: 'vikram', kills: 3 },
      { uid: '0000000000', kills: 1 },
    ]);

    const res = parseBrPayoutJson(raw, PARTICIPANTS, 15);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.unmatchedCount).toBe(1);
    expect(res.matched).toEqual([
      { registrationId: 'reg-1', kills: 5, rewardTokens: 75 },
      { registrationId: 'reg-2', kills: 2, rewardTokens: 75 },
      { registrationId: 'reg-3', kills: 3, rewardTokens: 45 },
    ]);
  });

  it('supports object map format keyed by UID or seat number', () => {
    const res = parseBrPayoutJson(
      JSON.stringify({
        '2579249340': { kills: 4, reward: 90 },
        '2': 3,
      }),
      PARTICIPANTS,
      10
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.matched).toHaveLength(2);
    expect(res.matched).toContainEqual({ registrationId: 'reg-1', kills: 4, rewardTokens: 90 });
    expect(res.matched).toContainEqual({ registrationId: 'reg-2', kills: 3, rewardTokens: 30 });
  });

  it('rejects invalid JSON or payloads with zero matched players', () => {
    expect(parseBrPayoutJson('{bad json', PARTICIPANTS, 10).ok).toBe(false);
    expect(parseBrPayoutJson('[{"uid":"1234567890","kills":2}]', PARTICIPANTS, 10).ok).toBe(false);
  });
});
