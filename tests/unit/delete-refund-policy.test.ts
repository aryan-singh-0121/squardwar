/**
 * File: tests/unit/delete-refund-policy.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Admin tournament deletion conditional refund policy.
 * Controls Features: Admin tournament deletion conditional refund policy.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: node:fs, node:path, vitest, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isTournamentDeleteRefundEligible } from '@/lib/utilities/cn';

describe('Admin tournament deletion conditional refund policy', () => {
  const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
  const futureStart = '2026-12-20T13:00:00.000Z';
  const pastStart = '2026-12-20T11:59:00.000Z';
  const exactStart = '2026-12-20T12:00:00.000Z';

  it('allows refund ONLY when tournament is unplayed, before start_at, and has zero rewards', () => {
    expect(
      isTournamentDeleteRefundEligible({ status: 'registration_open', start_at: futureStart }, false, nowMs)
    ).toBe(true);
    expect(
      isTournamentDeleteRefundEligible({ status: 'registration_closed', start_at: futureStart }, false, nowMs)
    ).toBe(true);
    expect(
      isTournamentDeleteRefundEligible({ status: 'published', start_at: futureStart }, false, nowMs)
    ).toBe(true);
  });

  it('blocks refund once start time has arrived or passed even if status was still open', () => {
    expect(
      isTournamentDeleteRefundEligible({ status: 'registration_open', start_at: exactStart }, false, nowMs)
    ).toBe(false);
    expect(
      isTournamentDeleteRefundEligible({ status: 'registration_open', start_at: pastStart }, false, nowMs)
    ).toBe(false);
  });

  it('blocks refund for live, completed, cancelled, or rewarded tournaments', () => {
    expect(isTournamentDeleteRefundEligible({ status: 'live', start_at: futureStart }, false, nowMs)).toBe(false);
    expect(isTournamentDeleteRefundEligible({ status: 'completed', start_at: futureStart }, false, nowMs)).toBe(false);
    expect(isTournamentDeleteRefundEligible({ status: 'cancelled', start_at: futureStart }, false, nowMs)).toBe(false);
    expect(
      isTournamentDeleteRefundEligible({ status: 'registration_open', start_at: futureStart }, true, nowMs)
    ).toBe(false);
  });

  it('enforces start_at <= now() and reward guards inside migration 0034 admin_delete_tournament_safe', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/0034_no_refund_after_match_start_delete.sql'),
      'utf8'
    );
    expect(sql).toContain('v_tournament.start_at <= now()');
    expect(sql).toContain("tx_type = 'win_reward_credited'");
    expect(sql).toContain('FROM public.match_results');
    expect(sql).toContain('AND NOT v_has_started');
    expect(sql).toContain('AND NOT v_has_rewards');
    expect(sql).toContain("'refund_applied', v_should_refund");
  });
});
