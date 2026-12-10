import { describe, expect, it } from 'vitest';
import {
  WITHDRAW_OTP_COOKIE,
  isAllowedOtpPurpose,
  signWithdrawOtpGrant,
  verifyWithdrawOtpGrantValue,
} from '@/lib/auth/profile-lock';
import { computeDailyTopWinners, getIstTodayUtcRange } from '@/features/tournaments/service';

describe('OTP Lock Guards & Daily Top 3 Winners', () => {
  it('restricts OTP purposes strictly to Withdrawal and Forgot Password actions', () => {
    expect(isAllowedOtpPurpose('withdraw')).toBe(true);
    expect(isAllowedOtpPurpose('forgot_password')).toBe(true);

    expect(isAllowedOtpPurpose('login')).toBe(false);
    expect(isAllowedOtpPurpose('profile_change')).toBe(false);
    expect(isAllowedOtpPurpose('account_verify')).toBe(false);
    expect(isAllowedOtpPurpose('')).toBe(false);
    expect(isAllowedOtpPurpose(null)).toBe(false);
  });

  it('signs and validates HMAC-bound withdrawal OTP grant cookies per user and TTL', () => {
    const uid = '550e8400-e29b-41d4-a716-446655440001';
    const otherUid = '550e8400-e29b-41d4-a716-446655440099';
    const now = 1_700_000_000_000;

    const grant = signWithdrawOtpGrant(uid, now);
    expect(grant).toBeTruthy();
    expect(WITHDRAW_OTP_COOKIE).toBe('ax_withdraw_otp_grant');

    expect(verifyWithdrawOtpGrantValue(grant, uid, now + 60_000)).toBe(true);
    expect(verifyWithdrawOtpGrantValue(grant, otherUid, now + 60_000)).toBe(false);
    expect(verifyWithdrawOtpGrantValue(grant, uid, now + 20 * 60_000)).toBe(false);
    expect(verifyWithdrawOtpGrantValue(`${grant}tamper`, uid, now + 60_000)).toBe(false);
  });

  it('computes strictly Top 3 daily winners ordered by most match wins today', () => {
    const profileMap = new Map([
      ['u1', { username: 'p1', game_nickname: 'Alpha', avatar_url: null }],
      ['u2', { username: 'p2', game_nickname: 'Bravo', avatar_url: null }],
      ['u3', { username: 'p3', game_nickname: 'Charlie', avatar_url: null }],
      ['u4', { username: 'p4', game_nickname: 'Delta', avatar_url: null }],
      ['u5', { username: 'p5', game_nickname: 'ZeroWin', avatar_url: null }],
    ]);

    const winners = computeDailyTopWinners(
      [
        { userId: 'u2', scopeKey: 'match_1', wins: 1, kills: 5, points: 25 },
        { userId: 'u2', scopeKey: 'match_1', wins: 1, kills: 5, points: 25 }, // duplicate scope ignored
        { userId: 'u2', scopeKey: 'match_2', wins: 1, kills: 4, points: 20 },
        { userId: 'u2', scopeKey: 'match_3', wins: 1, kills: 6, points: 30 },
        { userId: 'u1', scopeKey: 'match_4', wins: 1, kills: 12, points: 80 },
        { userId: 'u1', scopeKey: 'match_5', wins: 1, kills: 10, points: 70 },
        { userId: 'u3', scopeKey: 'match_6', wins: 1, kills: 7, points: 35 },
        { userId: 'u4', scopeKey: 'match_7', wins: 1, kills: 3, points: 15 },
        { userId: 'u5', scopeKey: 'match_8', wins: 0, kills: 15, points: 100 }, // 0 wins excluded
      ],
      profileMap,
      3
    );

    expect(winners).toHaveLength(3);
    expect(winners.map((w) => w.player_id)).toEqual(['u2', 'u1', 'u3']);
    expect(winners[0].wins).toBe(3); // u2 has 3 wins (ranked above u1's higher points!)
    expect(winners[1].wins).toBe(2);
    expect(winners[2].wins).toBe(1);
  });

  it('aligns getIstTodayUtcRange strictly to IST midnight 24-hour boundaries', () => {
    // 2026-12-10 18:45:00Z = 2026-12-11 00:15:00 IST -> starts at 2026-12-10T18:30:00.000Z
    const afterIstMidnight = Date.UTC(2026, 11, 10, 18, 45, 0);
    const rangeAfter = getIstTodayUtcRange(afterIstMidnight);
    expect(rangeAfter.startIso).toBe('2026-12-10T18:30:00.000Z');
    expect(rangeAfter.endIso).toBe('2026-12-11T18:30:00.000Z');
    expect(Date.parse(rangeAfter.endIso) - Date.parse(rangeAfter.startIso)).toBe(86_400_000);

    // 2026-12-10 18:15:00Z = 2026-12-10 23:45:00 IST -> starts at 2026-12-09T18:30:00.000Z
    const beforeIstMidnight = Date.UTC(2026, 11, 10, 18, 15, 0);
    const rangeBefore = getIstTodayUtcRange(beforeIstMidnight);
    expect(rangeBefore.startIso).toBe('2026-12-09T18:30:00.000Z');
    expect(rangeBefore.endIso).toBe('2026-12-10T18:30:00.000Z');
  });
});
