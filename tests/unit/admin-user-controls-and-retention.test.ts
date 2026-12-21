/**
 * File: tests/unit/admin-user-controls-and-retention.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Admin 6-Digit User IDs, Profile Controls & 1...
 * Directives: module entrypoint | Suites: Admin 6-Digit User IDs, Profile Controls & 10-Day Cache Reten...
 * Key internal imports: @/features/admin/user-controls, @/lib/cache/retention, @/app/api/v1/admin/playe...
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import {
  computeDeterministic6DigitCode,
  resolveUniqueCodesForUsers,
} from '@/features/admin/user-controls';
import { runTenDayCacheCleanup, TEN_DAYS_MS } from '@/lib/cache/retention';
import { GET as getAdminPlayer } from '@/app/api/v1/admin/players/route';
import { POST as postCacheCleanup } from '@/app/api/v1/cron/cache-cleanup/route';

describe('Admin 6-Digit User IDs, Profile Controls & 10-Day Cache Retention', () => {
  it('generates deterministic unique 6-digit user codes and resolves collisions', () => {
    const id1 = '11111111-1111-4111-8111-111111111111';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const code1 = computeDeterministic6DigitCode(id1);
    expect(code1).toMatch(/^\d{6}$/);
    expect(computeDeterministic6DigitCode(id1)).toBe(code1);

    // Force collision on id1 & id2 via overrides check
    const map = resolveUniqueCodesForUsers([id1, id2], {
      [id1]: {
        user_id: id1,
        user_code: '555555',
        is_paused: false,
        withdraw_paused: false,
        is_frozen: false,
        freeze_reason: null,
        admin_notes: [],
        updated_at: new Date().toISOString(),
      },
      [id2]: {
        user_id: id2,
        user_code: '555555',
        is_paused: false,
        withdraw_paused: false,
        is_frozen: false,
        freeze_reason: null,
        admin_notes: [],
        updated_at: new Date().toISOString(),
      },
    });
    expect(map[id1]).toBe('555555');
    expect(map[id2]).toMatch(/^\d{6}$/);
    expect(map[id2]).not.toBe('555555');
  });

  it('computes 10-day automatic retention summary while preserving financial ledgers', async () => {
    const summary = await runTenDayCacheCleanup({ force: true });
    expect(summary.retentionDays).toBe(10);
    expect(summary.preservedFinancialLedgers).toBe(true);
    const diffMs = new Date(summary.ranAt).getTime() - new Date(summary.cutoffIso).getTime();
    expect(diffMs).toBeGreaterThanOrEqual(TEN_DAYS_MS - 1000);
  });

  it('blocks unauthorized callers on /api/v1/admin/players and /api/v1/cron/cache-cleanup', async () => {
    const playerRes = await getAdminPlayer(
      new NextRequest('http://localhost/api/v1/admin/players?code=123456')
    );
    expect(playerRes.status).toBe(403);

    const cleanupRes = await postCacheCleanup(
      new NextRequest('http://localhost/api/v1/cron/cache-cleanup', { method: 'POST' })
    );
    expect(cleanupRes.status).toBe(403);
  });
});
