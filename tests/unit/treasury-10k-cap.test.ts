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
});
