/**
 * File: tests/unit/treasury-10k-cap.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Fixed 10,000 A & 10,000 AR Token Treasury Cap.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: node:fs, node:path, vitest, @/features/wallet/treasury, @/lib/validation/schemas.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertTreasuryCanIssue,
  FIXED_A_TOKEN_SUPPLY,
  FIXED_AR_TOKEN_SUPPLY,
  TREASURY_CAP_EXCEEDED_CODE,
} from '@/features/wallet/treasury';
import {
  adminWalletAdjustSchema,
  walletTopupRequestSchema,
  winRewardSchema,
} from '@/lib/validation/schemas';

describe('Fixed 10,000 A & 10,000 AR Token Treasury Cap', () => {
  it('enforces 10,000 hard maximum in validation schemas', () => {
    expect(FIXED_A_TOKEN_SUPPLY).toBe(10_000);
    expect(FIXED_AR_TOKEN_SUPPLY).toBe(10_000);

    expect(
      walletTopupRequestSchema.safeParse({ amount_inr: 10001, utr_number: '432198765432' }).success
    ).toBe(false);
    expect(
      walletTopupRequestSchema.safeParse({ amount_inr: 10000, utr_number: '432198765432' }).success
    ).toBe(true);

    expect(
      winRewardSchema.safeParse({
        user_id: '550e8400-e29b-41d4-a716-446655440000',
        tournament_id: '660e8400-e29b-41d4-a716-446655440000',
        tokens: 10001,
        note: 'Overflow attempt',
      }).success
    ).toBe(false);

    expect(
      adminWalletAdjustSchema.safeParse({
        user_id: '550e8400-e29b-41d4-a716-446655440000',
        direction: 'credit',
        token_currency: 'AR',
        amount: 10001,
        reason: 'Overflow test reason',
      }).success
    ).toBe(false);
  });

  it('blocks issuance above remaining 10,000 Vault capacity using live wallet sums', async () => {
    const prevVitest = process.env.VITEST;
    delete process.env.VITEST;
    try {
      const mockClient = {
        from: (table: string) => ({
          select: () => {
            if (table === 'token_wallets') {
              return {
                limit: async () => ({
                  data: [
                    { balance: 9500, reserved_balance: 300, ar_balance: 9900 },
                  ],
                }),
              };
            }
            return {
              eq: () => ({
                limit: async () => ({ data: [{ amount_inr: 100 }] }),
              }),
            };
          },
        }),
      } as never;

      // Remaining A = 10000 - (9500 + 300) = 200
      const okA = await assertTreasuryCanIssue(mockClient, 'A', 200);
      expect(okA.allowed).toBe(true);
      expect(okA.status.availableVaultA).toBe(200);

      const blockedA = await assertTreasuryCanIssue(mockClient, 'A', 201);
      expect(blockedA.allowed).toBe(false);
      expect(blockedA.code).toBe(TREASURY_CAP_EXCEEDED_CODE);

      // Remaining AR = 10000 - 9900 = 100
      const okAR = await assertTreasuryCanIssue(mockClient, 'AR', 100);
      expect(okAR.allowed).toBe(true);

      const blockedAR = await assertTreasuryCanIssue(mockClient, 'AR', 101);
      expect(blockedAR.allowed).toBe(false);
      expect(blockedAR.code).toBe(TREASURY_CAP_EXCEEDED_CODE);
    } finally {
      process.env.VITEST = prevVitest;
    }
  });

  it('replaces unconditional global advisory lock on credits with 16-shard quota enforcement', () => {
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261219_sharded_treasury_cap_no_global_lock.sql'),
      'utf8'
    );

    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.treasury_shard_caps');
    expect(migrationSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('REVOKE ALL ON TABLE public.treasury_shard_caps FROM PUBLIC, anon, authenticated');
    expect(migrationSql).toContain('generate_series(0, 15)');
    expect(migrationSql).toContain('AFTER INSERT OR UPDATE OF balance, reserved_balance, ar_balance OR DELETE');
    expect(migrationSql).toContain('TREASURY_A_CAP_EXCEEDED');
    expect(migrationSql).toContain('TREASURY_AR_CAP_EXCEEDED');

    // Global lock only sits in the rare cross-shard rebalance branch AFTER fast-path UPDATE returns NOT FOUND
    const fnBody = migrationSql.split('CREATE OR REPLACE FUNCTION public.enforce_treasury_10000_cap()')[1] ?? '';
    const fastUpdateIdx = fnBody.indexOf('UPDATE public.treasury_shard_caps');
    const globalLockIdx = fnBody.indexOf('PERFORM pg_advisory_xact_lock(720020)');
    expect(fastUpdateIdx).toBeGreaterThan(-1);
    expect(globalLockIdx).toBeGreaterThan(fastUpdateIdx);
  });

  it('aligns withdrawal_requests_amount_multiple_check constraint with >= 50 multiples of 50', () => {
    const wdMigrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261220_fix_withdrawal_amount_multiple_50_check.sql'),
      'utf8'
    );

    expect(wdMigrationSql).toContain('DROP CONSTRAINT IF EXISTS withdrawal_requests_amount_multiple_check');
    expect(wdMigrationSql).toContain('CHECK (amount >= 50 AND (amount % 50) = 0)');
  });

  it('tracks Budget-Pool 10,000 accounting: Remaining + In Users + Withdrawn = 10,000', async () => {
    const budgetSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261220_budget_10k_pool_and_withdrawn_accounting.sql'),
      'utf8'
    );
    expect(budgetSql).toContain('COALESCE(OLD.total_withdrawn, 0)');
    expect(budgetSql).toContain('COALESCE(NEW.total_withdrawn, 0)');
    expect(budgetSql).toContain('withdrawn_a');
    expect(budgetSql).toContain('in_users_a');

    const prevVitest = process.env.VITEST;
    delete process.env.VITEST;
    try {
      const mockClient = {
        rpc: async () => ({
          data: {
            circulating_a: 1200,
            reserved_a: 300,
            in_users_a: 1500,
            withdrawn_a: 2500,
            issued_a: 4000,
            issued_ar: 600,
            pending_topup_a: 0,
            pending_topup_ar: 200,
            pending_withdrawals_count: 2,
            paid_withdrawals_count: 5,
            wallet_count: 4,
          },
          error: null,
        }),
      } as never;

      const checkOk = await assertTreasuryCanIssue(mockClient, 'A', 6000);
      expect(checkOk.allowed).toBe(true);
      expect(checkOk.status.inUsersA).toBe(1500);
      expect(checkOk.status.withdrawnA).toBe(2500);
      expect(checkOk.status.availableVaultA).toBe(6000);
      expect(checkOk.status.availableVaultA + checkOk.status.inUsersA + checkOk.status.withdrawnA).toBe(10000);

      const checkBlocked = await assertTreasuryCanIssue(mockClient, 'A', 6001);
      expect(checkBlocked.allowed).toBe(false);
      expect(checkBlocked.code).toBe(TREASURY_CAP_EXCEEDED_CODE);
    } finally {
      process.env.VITEST = prevVitest;
    }
  });
});
