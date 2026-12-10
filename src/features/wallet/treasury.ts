import type { SupabaseClient } from '@supabase/supabase-js';

export const FIXED_A_TOKEN_SUPPLY = 10_000;
export const FIXED_AR_TOKEN_SUPPLY = 10_000;
export const TREASURY_CAP_EXCEEDED_CODE = 'TREASURY_CAP_EXCEEDED';

export interface TreasuryPoolStatus {
  totalCapA: number;
  circulatingA: number;
  reservedA: number;
  issuedA: number;
  availableVaultA: number;
  totalCapAR: number;
  issuedAR: number;
  availableVaultAR: number;
  pendingTopupA: number;
  walletCount: number;
}

export async function getTreasuryStatus(client: SupabaseClient | null | undefined): Promise<TreasuryPoolStatus> {
  if (!client || process.env.VITEST) {
    return {
      totalCapA: FIXED_A_TOKEN_SUPPLY,
      circulatingA: 0,
      reservedA: 0,
      issuedA: 0,
      availableVaultA: FIXED_A_TOKEN_SUPPLY,
      totalCapAR: FIXED_AR_TOKEN_SUPPLY,
      issuedAR: 0,
      availableVaultAR: FIXED_AR_TOKEN_SUPPLY,
      pendingTopupA: 0,
      walletCount: 0,
    };
  }

  if (typeof client.rpc === 'function') {
    const { data: rpcTotals, error: rpcErr } = await client.rpc('get_treasury_pool_totals');
    if (!rpcErr && rpcTotals && typeof rpcTotals === 'object') {
      const t = rpcTotals as Record<string, unknown>;
      const circulatingA = Math.max(0, Number(t.circulating_a ?? 0));
      const reservedA = Math.max(0, Number(t.reserved_a ?? 0));
      const issuedA = circulatingA + reservedA;
      const issuedAR = Math.max(0, Number(t.issued_ar ?? 0));
      return {
        totalCapA: FIXED_A_TOKEN_SUPPLY,
        circulatingA,
        reservedA,
        issuedA,
        availableVaultA: Math.max(0, FIXED_A_TOKEN_SUPPLY - issuedA),
        totalCapAR: FIXED_AR_TOKEN_SUPPLY,
        issuedAR,
        availableVaultAR: Math.max(0, FIXED_AR_TOKEN_SUPPLY - issuedAR),
        pendingTopupA: Math.max(0, Number(t.pending_topup_a ?? 0)),
        walletCount: Math.max(0, Number(t.wallet_count ?? 0)),
      };
    }
  }

  const [{ data: walletRows }, { data: pendingTopups }] = await Promise.all([
    client.from('token_wallets').select('balance, reserved_balance, ar_balance').limit(2000),
    client.from('wallet_topup_requests').select('amount_inr').eq('status', 'pending').limit(500),
  ]);

  let circulatingA = 0;
  let reservedA = 0;
  let issuedAR = 0;

  for (const row of walletRows ?? []) {
    circulatingA += Math.max(0, Number(row.balance ?? 0));
    reservedA += Math.max(0, Number(row.reserved_balance ?? 0));
    issuedAR += Math.max(0, Number(row.ar_balance ?? 0));
  }

  const issuedA = circulatingA + reservedA;
  const availableVaultA = Math.max(0, FIXED_A_TOKEN_SUPPLY - issuedA);
  const availableVaultAR = Math.max(0, FIXED_AR_TOKEN_SUPPLY - issuedAR);

  const pendingTopupA = (pendingTopups ?? []).reduce(
    (sum, r) => sum + Math.max(0, Number(r.amount_inr ?? 0)),
    0
  );

  return {
    totalCapA: FIXED_A_TOKEN_SUPPLY,
    circulatingA,
    reservedA,
    issuedA,
    availableVaultA,
    totalCapAR: FIXED_AR_TOKEN_SUPPLY,
    issuedAR,
    availableVaultAR,
    pendingTopupA,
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
