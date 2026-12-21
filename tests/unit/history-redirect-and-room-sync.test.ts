/**
 * File: tests/unit/history-redirect-and-room-sync.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Withdrawal history deduplication & concise f...
 * Declarations: makeTx | Suites: Withdrawal history deduplication & concise formatting, Post-login home...
 * Key internal imports: @/lib/wallet/history-format, @/lib/utilities/sanitize, @/features/tournaments/r...
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import { buildUnifiedHistoryRows } from '@/lib/wallet/history-format';
import { resolvePostLoginDestination } from '@/lib/utilities/sanitize';
import { computeRoomReleaseIso } from '@/features/tournaments/room-access';
import type { TokenTransaction, WithdrawalRequest } from '@/types/database';

function makeTx(overrides: Partial<TokenTransaction>): TokenTransaction {
  return {
    id: overrides.id ?? 'tx-1',
    user_id: 'u-1',
    tx_type: overrides.tx_type ?? 'withdrawal_reserve',
    token_currency: overrides.token_currency ?? 'A',
    direction: overrides.direction ?? 'debit',
    amount: overrides.amount ?? 100,
    balance_after: overrides.balance_after ?? 0,
    reference_code: overrides.reference_code ?? 'WD-123',
    match_id: overrides.match_id ?? null,
    tournament_id: overrides.tournament_id ?? null,
    registration_id: overrides.registration_id ?? null,
    withdrawal_request_id: overrides.withdrawal_request_id ?? null,
    upi_id: overrides.upi_id ?? 'player@upi',
    idempotency_key: null,
    status: overrides.status ?? 'pending',
    note: overrides.note ?? 'Verbose DB text should stay hidden',
    created_at: overrides.created_at ?? '2026-12-18T10:00:00.000Z',
  };
}

describe('Withdrawal history deduplication & concise formatting', () => {
  it('shows 1 row as PENDING when requested and replaces it cleanly with DEDUCTED once paid', () => {
    const reqId = 'req-111';
    const pendingWithdrawals: WithdrawalRequest[] = [
      {
        id: reqId,
        user_id: 'u-1',
        amount: 100,
        phone_number: '9876543210',
        account_holder_name: 'Aryan',
        upi_id: 'aryan@okicici',
        status: 'pending',
        payout_reference: null,
        admin_note: null,
        processed_at: null,
        created_at: '2026-12-18T10:00:00.000Z',
      },
    ];

    const pendingRows = buildUnifiedHistoryRows({
      locale: 'en',
      records: [],
      transactions: [
        makeTx({
          id: 'tx-res',
          tx_type: 'withdrawal_reserve',
          withdrawal_request_id: reqId,
          status: 'pending',
          balance_after: 50,
        }),
      ],
      withdrawals: pendingWithdrawals,
    });

    expect(pendingRows).toHaveLength(1);
    expect(pendingRows[0].badgeText).toBe('PENDING');
    expect(pendingRows[0].isPositive).toBe(false);
    expect(pendingRows[0].amount).toBe(100);
    expect(pendingRows[0].title).toBe('Withdraw');

    const paidRows = buildUnifiedHistoryRows({
      locale: 'en',
      records: [],
      transactions: [
        makeTx({
          id: 'tx-res',
          tx_type: 'withdrawal_reserve',
          withdrawal_request_id: reqId,
          status: 'pending',
          balance_after: 50,
          created_at: '2026-12-18T10:00:00.000Z',
        }),
        makeTx({
          id: 'tx-comp',
          tx_type: 'withdrawal_completed',
          direction: 'debit',
          withdrawal_request_id: reqId,
          status: 'completed',
          balance_after: 50,
          created_at: '2026-12-18T10:05:00.000Z',
        }),
      ],
      withdrawals: [
        {
          ...pendingWithdrawals[0],
          status: 'paid',
          processed_at: '2026-12-18T10:05:00.000Z',
        },
      ],
    });

    expect(paidRows).toHaveLength(1);
    expect(paidRows[0].badgeText).toBe('DEDUCTED');
    expect(paidRows[0].isPositive).toBe(false);
    expect(paidRows[0].amount).toBe(100);
  });

  it('collapses rejected withdrawal + refund reversal into 1 single CANCELLED row', () => {
    const reqId = 'req-222';
    const rows = buildUnifiedHistoryRows({
      locale: 'en',
      records: [],
      transactions: [
        makeTx({
          id: 'tx-res-2',
          tx_type: 'withdrawal_reserve',
          withdrawal_request_id: reqId,
          status: 'pending',
        }),
        makeTx({
          id: 'tx-rev-2',
          tx_type: 'withdrawal_reversal',
          direction: 'credit',
          withdrawal_request_id: reqId,
          status: 'refunded',
          balance_after: 150,
        }),
      ],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].badgeText).toBe('CANCELLED');
    expect(rows[0].isPositive).toBe(true);
  });
});

describe('Post-login home redirect & immediate room timing', () => {
  it('redirects wallet/dashboard next paths to Home while preserving tournament lobby links', () => {
    expect(resolvePostLoginDestination('/en/dashboard/wallet', 'en', false)).toBe('/en');
    expect(resolvePostLoginDestination('/en/dashboard', 'en', false)).toBe('/en');
    expect(resolvePostLoginDestination(undefined, 'hi', false)).toBe('/hi');
    expect(resolvePostLoginDestination('/en/tournaments/1v1-custom-cup', 'en', false)).toBe(
      '/en/tournaments/1v1-custom-cup'
    );
    expect(resolvePostLoginDestination('/en/dashboard/wallet', 'en', true)).toBe('/en/admin');
    expect(resolvePostLoginDestination('https://evil.example', 'en', false)).toBe('/en');
  });

  it('marks Send Now rooms as immediate release at current time', () => {
    const fixedNow = Date.parse('2026-12-18T11:00:00.000Z');
    const res = computeRoomReleaseIso({
      scheduledAtIso: '2026-12-18T14:00:00.000Z',
      mode: 'now',
      nowMs: fixedNow,
    });
    expect(res.isImmediate).toBe(true);
    expect(res.releaseAtIso).toBe('2026-12-18T11:00:00.000Z');
  });
});
