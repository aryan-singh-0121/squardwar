/**
 * File: tests/unit/room-seats-and-upiagent.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Room Side Allocation & upiagent HMAC Webhook...
 * Directives: module entrypoint | Suites: Room Side Allocation & upiagent HMAC Webhook Verification.
 * Key internal imports: @/features/tournaments/room-seats, @/app/api/v1/payments/email-verify/route.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { mergeRoomSeats, resolveEffectiveSeatSide } from '@/features/tournaments/room-seats';
import { POST as postEmailVerify } from '@/app/api/v1/payments/email-verify/route';

describe('Room Side Allocation & upiagent HMAC Webhook Verification', () => {
  it('merges player seats with admin UID overrides and preserves Ally vs Enemy sides', () => {
    expect(resolveEffectiveSeatSide(1, 'auto')).toBe('ally');
    expect(resolveEffectiveSeatSide(2, 'auto')).toBe('enemy');
    expect(resolveEffectiveSeatSide(3, 'enemy')).toBe('enemy');

    const merged = mergeRoomSeats(
      [
        {
          seat_number: 1,
          registration_id: 'reg-1',
          team_name: 'Alpha',
          team_tag: 'ALP',
          player_ign: 'PLAYER_ONE',
          player_uid: '1234567890',
          roster_players: [],
          status: 'approved',
          captain_id: 'user-1',
        },
      ],
      [
        {
          seat_number: 2,
          team_side: 'enemy',
          player_ign: 'ENEMY_BOSS',
          player_uid: '9988776655',
          team_name: 'Enemy Squad',
        },
        {
          seat_number: 1,
          team_side: 'ally',
          player_ign: 'IGNORED_OVERRIDE',
          player_uid: '1111111111',
          team_name: 'Should Not Overwrite Real Join',
        },
      ]
    );

    expect(merged).toHaveLength(2);
    expect(merged[0]?.player_ign).toBe('PLAYER_ONE');
    expect(merged[0]?.team_side).toBe('ally');
    expect(merged[1]?.player_ign).toBe('ENEMY_BOSS');
    expect(merged[1]?.player_uid).toBe('9988776655');
    expect(merged[1]?.team_side).toBe('enemy');
    expect(merged[1]?.is_admin_assigned).toBe(true);
  });

  it('verifies AmarPathak/upiagent HMAC signature and rejects invalid signatures safely', async () => {
    const prevSecret = process.env.EMAIL_READER_WEBHOOK_SECRET;
    const prevReal = process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
    process.env.EMAIL_READER_WEBHOOK_SECRET = 'upiagent-hmac-test-secret-xyz';
    process.env.NEXT_PUBLIC_REAL_INR_ENABLED = 'false';

    try {
      const payload = JSON.stringify({
        event: 'payment.verified',
        data: {
          sender: 'alerts@hdfcbank.net',
          subject: 'UPI Credit',
          amount: 100,
          utr: '432198765432',
          rawText: 'Rs.100 credited to amarmgr229-2@okhdfcbank via UPI UTR 432198765432',
        },
      });
      const validSig = crypto
        .createHmac('sha256', process.env.EMAIL_READER_WEBHOOK_SECRET)
        .update(payload)
        .digest('hex');

      const badRes = await postEmailVerify(
        new NextRequest('http://localhost/api/v1/payments/email-verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-upiagent-signature': 'sha256=deadbeef',
          },
          body: payload,
        })
      );
      expect(badRes.status).toBe(401);

      // Valid signature passes auth and still respects REAL_INR_DISABLED gate when real INR is false
      const gatedRes = await postEmailVerify(
        new NextRequest('http://localhost/api/v1/payments/email-verify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-upiagent-signature': `sha256=${validSig}`,
          },
          body: payload,
        })
      );
      expect(gatedRes.status).toBe(403);
      expect((await gatedRes.json()).code).toBe('REAL_INR_DISABLED');
    } finally {
      if (prevSecret === undefined) delete process.env.EMAIL_READER_WEBHOOK_SECRET;
      else process.env.EMAIL_READER_WEBHOOK_SECRET = prevSecret;
      if (prevReal === undefined) delete process.env.NEXT_PUBLIC_REAL_INR_ENABLED;
      else process.env.NEXT_PUBLIC_REAL_INR_ENABLED = prevReal;
    }
  });
});
