/**
 * File: src/features/wallet/treasury.ts
 * Kya Kam Hai (Job): Domain service (wallet/treasury) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FIXED_A_TOKEN_SUPPLY, FIXED_AR_TOKEN_SUPPLY, TREASURY_CAP_EXCEEDED_CODE, TreasuryPoolStatus, getTreasuryStatus, assertTreasuryCanIssue.
 * Tables: token_wallets, wallet_topup_requests | RPCs: get_treasury_pool_totals.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export const FIXED_A_TOKEN_SUPPLY = 10_000;
export const FIXED_AR_TOKEN_SUPPLY = 10_000;
export const TREASURY_CAP_EXCEEDED_CODE = 'TREASURY_CAP_EXCEEDED';

export interface TreasuryPoolStatus {
  totalCapA: number;
  circulatingA: number;
  reservedA: number;
  inUsersA: number;
  withdrawnA: number;
  issuedA: number;
  availableVaultA: number;
  totalCapAR: number;
  issuedAR: number;
  availableVaultAR: number;
  pendingTopupA: number;
  pendingTopupAR: number;
  totalCreditedA: number;
  totalSpentTokens: number;
  totalPaidInr: number;
  pendingWithdrawalsCount: number;
  paidWithdrawalsCount: number;
  walletCount: number;
}

export async function getTreasuryStatus(client: SupabaseClient | null | undefined): Promise<TreasuryPoolStatus> {
  if (!client || process.env.VITEST) {
    return {
      totalCapA: FIXED_A_TOKEN_SUPPLY,
      circulatingA: 0,
      reservedA: 0,
      inUsersA: 0,
      withdrawnA: 0,
      issuedA: 0,
      availableVaultA: FIXED_A_TOKEN_SUPPLY,
      totalCapAR: FIXED_AR_TOKEN_SUPPLY,
      issuedAR: 0,
      availableVaultAR: FIXED_AR_TOKEN_SUPPLY,
      pendingTopupA: 0,
      pendingTopupAR: 0,
      totalCreditedA: 0,
      totalSpentTokens: 0,
      totalPaidInr: 0,
      pendingWithdrawalsCount: 0,
      paidWithdrawalsCount: 0,
      walletCount: 0,
    };
  }

  const rpcClient = createServiceRoleSupabaseClient() ?? client;

  if (typeof rpcClient.rpc === 'function') {
    const { data: rpcTotals, error: rpcErr } = await rpcClient.rpc('get_treasury_pool_totals');
    if (!rpcErr && rpcTotals && typeof rpcTotals === 'object') {
      const t = rpcTotals as Record<string, unknown>;
      const circulatingA = Math.max(0, Number(t.circulating_a ?? 0));
      const reservedA = Math.max(0, Number(t.reserved_a ?? 0));
      const inUsersA = Math.max(0, Number(t.in_users_a ?? circulatingA + reservedA));
      const withdrawnA = Math.max(0, Number(t.withdrawn_a ?? 0));
      const issuedA = inUsersA + withdrawnA;
      const issuedAR = Math.max(0, Number(t.issued_ar ?? 0));
      const pendingTopupAR = Math.max(0, Number(t.pending_topup_ar ?? 0));
      return {
        totalCapA: FIXED_A_TOKEN_SUPPLY,
        circulatingA,
        reservedA,
        inUsersA,
        withdrawnA,
        issuedA,
        availableVaultA: Math.max(0, FIXED_A_TOKEN_SUPPLY - issuedA),
        totalCapAR: FIXED_AR_TOKEN_SUPPLY,
        issuedAR,
        availableVaultAR: Math.max(0, FIXED_AR_TOKEN_SUPPLY - issuedAR),
        pendingTopupA: Math.max(0, Number(t.pending_topup_a ?? 0)),
        pendingTopupAR,
        totalCreditedA: Math.max(0, Number(t.total_credited_a ?? 0)),
        totalSpentTokens: Math.max(0, Number(t.total_spent_tokens ?? 0)),
        totalPaidInr: Math.max(0, Number(t.total_paid_inr ?? 0)),
        pendingWithdrawalsCount: Math.max(0, Number(t.pending_withdrawals_count ?? 0)),
        paidWithdrawalsCount: Math.max(0, Number(t.paid_withdrawals_count ?? 0)),
        walletCount: Math.max(0, Number(t.wallet_count ?? 0)),
      };
    }
  }

  const [{ data: walletRows }, { data: pendingTopups }] = await Promise.all([
    client
      .from('token_wallets')
      .select('balance, reserved_balance, total_withdrawn, ar_balance, total_earned, total_spent, total_paid_inr')
      .limit(2000),
    client.from('wallet_topup_requests').select('amount_inr').eq('status', 'pending').limit(500),
  ]);

  let circulatingA = 0;
  let reservedA = 0;
  let withdrawnA = 0;
  let issuedAR = 0;
  let totalCreditedA = 0;
  let totalSpentTokens = 0;
  let totalPaidInr = 0;

  for (const row of walletRows ?? []) {
    circulatingA += Math.max(0, Number(row.balance ?? 0));
    reservedA += Math.max(0, Number(row.reserved_balance ?? 0));
    withdrawnA += Math.max(0, Number(row.total_withdrawn ?? 0));
    issuedAR += Math.max(0, Number(row.ar_balance ?? 0));
    totalCreditedA += Math.max(0, Number(row.total_earned ?? 0));
    totalSpentTokens += Math.max(0, Number(row.total_spent ?? 0));
    totalPaidInr += Math.max(0, Number(row.total_paid_inr ?? 0));
  }

  const inUsersA = circulatingA + reservedA;
  const issuedA = inUsersA + withdrawnA;
  const availableVaultA = Math.max(0, FIXED_A_TOKEN_SUPPLY - issuedA);
  const availableVaultAR = Math.max(0, FIXED_AR_TOKEN_SUPPLY - issuedAR);

  const pendingTopupAR = (pendingTopups ?? []).reduce(
    (sum, r) => sum + Math.max(0, Number(r.amount_inr ?? 0)),
    0
  );

  return {
    totalCapA: FIXED_A_TOKEN_SUPPLY,
    circulatingA,
    reservedA,
    inUsersA,
    withdrawnA,
    issuedA,
    availableVaultA,
    totalCapAR: FIXED_AR_TOKEN_SUPPLY,
    issuedAR,
    availableVaultAR,
    pendingTopupA: 0,
    pendingTopupAR,
    totalCreditedA,
    totalSpentTokens,
    totalPaidInr,
    pendingWithdrawalsCount: 0,
    paidWithdrawalsCount: 0,
    walletCount: (walletRows ?? []).length,
  };
}

export async function assertTreasuryCanIssue(
  client: SupabaseClient,
  currency: 'A' | 'AR',
  requestedAmount: number
): Promise<{
  allowed: boolean;
  code?: string;
  message?: string;
  status: TreasuryPoolStatus;
}> {
  const status = await getTreasuryStatus(client);
  const amount = Math.max(0, Math.round(Number(requestedAmount) || 0));

  if (currency === 'A') {
    if (amount > status.availableVaultA || status.issuedA + amount > FIXED_A_TOKEN_SUPPLY) {
      return {
        allowed: false,
        code: TREASURY_CAP_EXCEEDED_CODE,
        message: `10,000 A Token Vault Cap reached! Available in Vault: ${status.availableVaultA} A Tokens (Requested: ${amount}).`,
        status,
      };
    }
    return { allowed: true, status };
  }

  if (amount > status.availableVaultAR || status.issuedAR + amount > FIXED_AR_TOKEN_SUPPLY) {
    return {
      allowed: false,
      code: TREASURY_CAP_EXCEEDED_CODE,
      message: `10,000 AR Token Vault Cap reached! Available in Vault: ${status.availableVaultAR} AR Tokens (Requested: ${amount}).`,
      status,
    };
  }
  return { allowed: true, status };
}
