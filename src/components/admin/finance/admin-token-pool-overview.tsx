/**
 * File: src/components/admin/finance/admin-token-pool-overview.tsx
 * Purpose: Admin Console server UI module for tournament, player, or treasury operations.
 * Exports: buildEmptyTreasuryStatus, AdminTokenPoolOverview.
 * Key internal imports: @/features/wallet/treasury, @/components/ui/card, @/components/ui/badge.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { Coins } from 'lucide-react';
import { FIXED_A_TOKEN_SUPPLY, FIXED_AR_TOKEN_SUPPLY, type TreasuryPoolStatus } from '@/features/wallet/treasury';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export function buildEmptyTreasuryStatus(walletCount = 0): TreasuryPoolStatus {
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
    walletCount,
  };
}

/**
 * Displays the Admin 10,000 Token Pool budget ledger:
 * Remaining = 10,000 - In Users' Accounts - Total Withdrawn.
 */
export function AdminTokenPoolOverview({ treasuryStatus }: { treasuryStatus?: TreasuryPoolStatus }) {
  const pool = treasuryStatus ?? buildEmptyTreasuryStatus();
  const inUsersPct = Math.min(100, Math.round((pool.inUsersA / pool.totalCapA) * 100));
  const withdrawnPct = Math.min(
    Math.max(0, 100 - inUsersPct),
    Math.round((pool.withdrawnA / pool.totalCapA) * 100)
  );
  const arUsedPct = Math.min(100, Math.round((pool.issuedAR / pool.totalCapAR) * 100));

  return (
    <Card className="border-amber-400/45 bg-slate-950/90 shadow-lg">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-lg text-amber-300">
            <Coins className="h-5 w-5" />
            <span>Admin 10,000 Token Pool Ledger</span>
          </CardTitle>
          <Badge variant="success">10,000 BUDGET CAP ACTIVE</Badge>
        </div>
        <CardDescription className="text-xs text-slate-300">
          Remaining = 10,000 &minus; In Users&apos; Accounts &minus; Total Withdrawn
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Primary 10,000 A Token Pool Accounting */}
        <div className="space-y-3 rounded-xl border border-amber-400/30 bg-slate-900/65 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span className="text-amber-300">A Token Pool (10,000 Withdrawable Budget)</span>
            <span className="font-mono text-emerald-300">
              {pool.availableVaultA.toLocaleString()} / {pool.totalCapA.toLocaleString()} Remaining
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Admin Pool</p>
              <p className="mt-1 font-mono text-lg font-black text-white tabular-nums">
                {pool.totalCapA.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Remaining in Pool</p>
              <p className="mt-1 font-mono text-lg font-black text-emerald-200 tabular-nums">
                {pool.availableVaultA.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">In Users&apos; Accounts</p>
              <p className="mt-1 font-mono text-lg font-black text-amber-200 tabular-nums">
                {pool.inUsersA.toLocaleString()}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                Avail: {pool.circulatingA} &bull; Hold: {pool.reservedA}
              </p>
            </div>
            <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-violet-300">Total Withdrawn</p>
              <p className="mt-1 font-mono text-lg font-black text-violet-200 tabular-nums">
                {pool.withdrawnA.toLocaleString()}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                {pool.paidWithdrawalsCount} paid &bull; {pool.pendingWithdrawalsCount} pending
              </p>
            </div>
          </div>

          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{ width: `${inUsersPct}%` }}
              title={`In Users: ${pool.inUsersA} A`}
            />
            <div
              className="h-full bg-violet-400 transition-all"
              style={{ width: `${withdrawnPct}%` }}
              title={`Withdrawn: ${pool.withdrawnA} A`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-300">
            <span>
              Hisab: <strong className="text-emerald-300">{pool.availableVaultA}</strong> Remaining +{' '}
              <strong className="text-amber-300">{pool.inUsersA}</strong> In Users +{' '}
              <strong className="text-violet-300">{pool.withdrawnA}</strong> Withdrawn ={' '}
              <strong className="text-white">{(pool.availableVaultA + pool.issuedA).toLocaleString()}</strong>
            </span>
            <span className="text-slate-400">
              Match Spent: <strong className="text-slate-200">{pool.totalSpentTokens}</strong> &bull; Credited:{' '}
              <strong className="text-slate-200">{pool.totalCreditedA}</strong>
            </span>
          </div>
        </div>

        {/* AR Play Token Pool Summary */}
        <div className="space-y-2 rounded-xl border border-cyan-400/30 bg-slate-900/60 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
            <span className="text-cyan-300">AR Token Pool (10,000 Play-Only)</span>
            <span className="font-mono text-white">
              {pool.availableVaultAR.toLocaleString()} / {pool.totalCapAR.toLocaleString()} Remaining
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-gradient-to-r from-cyan-400 to-sky-500" style={{ width: `${arUsedPct}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
            <span>
              In Users&apos; Wallets: <strong className="text-white">{pool.issuedAR} AR</strong> &bull; Active Wallets:{' '}
              <strong className="text-cyan-200">{pool.walletCount}</strong>
            </span>
            <span>
              Deposits Verified: <strong className="text-emerald-300">&#8377;{pool.totalPaidInr}</strong> &bull; Pending UTR:{' '}
              <strong className="text-amber-300">&#8377;{pool.pendingTopupAR || pool.pendingTopupA}</strong>
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
