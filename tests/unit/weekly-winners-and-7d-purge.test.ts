/**
 * File: tests/unit/weekly-winners-and-7d-purge.test.ts
 * Purpose: Vitest automated unit & regression test suite validating 1-Week Winners Window & Next-Day 7th-Day His...
 * Directives: module entrypoint | Suites: 1-Week Winners Window & Next-Day 7th-Day History Auto-Purge.
 * Key internal imports: @/features/tournaments/service, @/features/results/service, @/lib/cache/retention.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it, vi } from 'vitest';
import { getIstWeeklyUtcRange, WEEKLY_HISTORY_DAYS } from '@/features/tournaments/service';
import { filterWeeklyWinnersPlayers, type DailyLeaderboardPlayerRow } from '@/features/results/service';
import { purgeExpiredWeeklyMatchHistory } from '@/lib/cache/retention';

describe('1-Week Winners Window & Next-Day 7th-Day History Auto-Purge', () => {
  it('computes a strict 7-day rolling IST window that shifts by 1 day at IST midnight', () => {
    expect(WEEKLY_HISTORY_DAYS).toBe(7);

    // 2026-12-19 15:54 IST = 2026-12-19T10:24:00Z -> covers 13 Dec 00:00 IST .. 20 Dec 00:00 IST
    const day1Ms = Date.UTC(2026, 11, 19, 10, 24, 0);
    const day1 = getIstWeeklyUtcRange(day1Ms);
    expect(day1.istDateKey).toBe('2026-12-19');
    expect(day1.startIso).toBe('2026-12-12T18:30:00.000Z');
    expect(day1.endIso).toBe('2026-12-19T18:30:00.000Z');
    expect(Date.parse(day1.endIso) - Date.parse(day1.startIso)).toBe(7 * 86_400_000);

    // Next day after IST midnight: 2026-12-20 00:05 IST = 2026-12-19T18:35:00Z
    // Window drops Dec 13 (old 7th day) cleanly -> starts 14 Dec 00:00 IST
    const nextDayMs = Date.UTC(2026, 11, 19, 18, 35, 0);
    const nextDay = getIstWeeklyUtcRange(nextDayMs);
    expect(nextDay.istDateKey).toBe('2026-12-20');
    expect(nextDay.startIso).toBe('2026-12-13T18:30:00.000Z');
    expect(nextDay.endIso).toBe('2026-12-20T18:30:00.000Z');
    expect(Date.parse(nextDay.startIso) - Date.parse(day1.startIso)).toBe(86_400_000);
  });

  it('excludes zero-win players and ranks weekly winners strictly by wins, points, kills', () => {
    const rows: DailyLeaderboardPlayerRow[] = [
      {
        player_id: 'u0',
        username: 'zero_win',
        game_nickname: 'ZeroWin',
        avatar_url: null,
        tournaments_joined: 2,
        matches_played: 2,
        wins: 0,
        team_kills: 8,
        total_points: 30,
      },
      {
        player_id: 'u1',
        username: 'one_win',
        game_nickname: 'OneWin',
        avatar_url: null,
        tournaments_joined: 1,
        matches_played: 1,
        wins: 1,
        team_kills: 10,
        total_points: 50,
      },
      {
        player_id: 'u2',
        username: 'three_wins',
        game_nickname: 'ThreeWins',
        avatar_url: null,
        tournaments_joined: 3,
        matches_played: 3,
        wins: 3,
        team_kills: 9,
        total_points: 45,
      },
    ];

    const winners = filterWeeklyWinnersPlayers(rows, 50);
    expect(winners.map((w) => w.player_id)).toEqual(['u2', 'u1']);
  });

  it('invokes weekly match history purge RPC with exact cutoff timestamp', async () => {
    const rpcMock = vi.fn(async () => ({
      data: { deleted_match_results: 4, deleted_tournaments: 2 },
      error: null,
    }));

    const adminStub = {
      rpc: rpcMock,
    } as unknown as Parameters<typeof purgeExpiredWeeklyMatchHistory>[0];

    const res = await purgeExpiredWeeklyMatchHistory(adminStub, '2026-12-13T18:30:00.000Z');
    expect(rpcMock).toHaveBeenCalledWith('purge_expired_weekly_match_history', {
      p_cutoff_iso: '2026-12-13T18:30:00.000Z',
    });
    expect(res).toEqual({ deletedMatchResults: 4, deletedTournaments: 2 });
  });
});
