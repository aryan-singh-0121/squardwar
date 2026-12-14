'use client';

import { useState } from 'react';
import { Coins } from 'lucide-react';
import type { TreasuryPoolStatus } from '@/features/wallet/treasury';
import type { TokenTransaction, TokenWallet, WalletAuditLog } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { SimplePlayerOption } from './types';

export function TreasuryLedgerPanel({
  players,
  wallets = [],
  transactions = [],
  auditLogs = [],
  treasuryStatus,
}: {
  players: SimplePlayerOption[];
  wallets: TokenWallet[];
  transactions: TokenTransaction[];
  auditLogs: WalletAuditLog[];
  treasuryStatus?: TreasuryPoolStatus;
}) {
  const [selectedTx, setSelectedTx] = useState<TokenTransaction | null>(null);
  const playerLookup = new Map(players.map((p) => [p.id, p]));

  const resolvedTreasury: TreasuryPoolStatus = treasuryStatus ?? {
    totalCapA: 10000,
    circulatingA: 0,
    reservedA: 0,
    issuedA: 0,
    availableVaultA: 10000,
    totalCapAR: 10000,
    issuedAR: 0,
    availableVaultAR: 10000,
    pendingTopupA: 0,
    walletCount: wallets.length,
  };

  const pctUsedA = Math.min(100, Math.round((resolvedTreasury.issuedA / 10000) * 100));
  const pctUsedAR = Math.min(100, Math.round((resolvedTreasury.issuedAR / 10000) * 100));

  return (
    <div className="space-y-5">
      <Card className="border-amber-400/45 bg-slate-950/90 shadow-lg">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg text-amber-300">
              <Coins className="h-5 w-5" />
              <span>Fixed 10,000 A &amp; 10,000 AR Treasury Pool</span>
            </CardTitle>
            <Badge variant="success">SERVER + DB CAP ACTIVE</Badge>
          </div>
          <CardDescription className="text-xs text-slate-300">
            Circulating supply is hard-capped at 10,000 A and 10,000 AR across all player wallets.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-amber-400/30 bg-slate-900/60 p-3.5 text-xs">
            <div className="flex items-center justify-between font-bold">
              <span className="text-amber-300">A Token Pool (Withdrawable)</span>
              <span className="font-mono text-white">
                {resolvedTreasury.availableVaultA.toLocaleString()} / 10,000 Free
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-gradient-to-r from-amber-400 to-emerald-400" style={{ width: `${pctUsedA}%` }} />
            </div>
            <p className="text-slate-400">
              Wallets: <strong className="text-white">{resolvedTreasury.circulatingA} A</strong> &bull; Reserved:{' '}
              <strong className="text-amber-200">{resolvedTreasury.reservedA} A</strong> &bull; Pending UTR:{' '}
              <strong className="text-cyan-300">{resolvedTreasury.pendingTopupA} A</strong>
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-cyan-400/30 bg-slate-900/60 p-3.5 text-xs">
            <div className="flex items-center justify-between font-bold">
              <span className="text-cyan-300">AR Token Pool (Play-Only)</span>
              <span className="font-mono text-white">
                {resolvedTreasury.availableVaultAR.toLocaleString()} / 10,000 Free
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-violet-400" style={{ width: `${pctUsedAR}%` }} />
            </div>
            <p className="text-slate-400">
              In Wallets: <strong className="text-white">{resolvedTreasury.issuedAR} AR</strong> &bull; Total Wallets:{' '}
              <strong className="text-cyan-200">{resolvedTreasury.walletCount}</strong>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Player Wallet Vaults (Latest {wallets.length})</CardTitle>
          <CardDescription>Server-verified balances across active player wallets.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {wallets.length === 0 ? (
            <p className="text-sm text-slate-400">No player wallets initialized yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Player &amp; User ID</th>
                  <th className="py-2 pr-3">Available A</th>
                  <th className="py-2 pr-3">Reserved A</th>
                  <th className="py-2 pr-3">AR Tokens</th>
                  <th className="py-2 pr-3">Total Credited</th>
                  <th className="py-2 pr-3">Total Spent</th>
                  <th className="py-2">Withdrawn</th>
                </tr>
              </thead>
              <tbody>
                {wallets.map((w) => {
                  const p = playerLookup.get(w.user_id);
                  return (
                    <tr key={w.user_id} className="border-b border-slate-900 text-slate-200">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-white">@{p?.username ?? 'player'}</p>
                        <p className="font-mono text-[10px] text-slate-500">{w.user_id}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-emerald-300">{w.balance}</td>
                      <td className="py-2.5 pr-3 font-mono text-amber-300">{w.reserved_balance ?? 0}</td>
                      <td className="py-2.5 pr-3 font-mono text-cyan-300">{w.ar_balance ?? 0}</td>
                      <td className="py-2.5 pr-3 font-mono">{w.total_earned}</td>
                      <td className="py-2.5 pr-3 font-mono">{w.total_spent ?? 0}</td>
                      <td className="py-2.5 font-mono text-violet-300">{w.total_withdrawn}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wallet Ledger History ({transactions.length})</CardTitle>
          <CardDescription>Click any transaction row to inspect immutable ledger &amp; audit details.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedTx && (
            <div className="space-y-1.5 rounded-xl border border-cyan-500/40 bg-slate-950/90 p-4 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-cyan-300">Transaction Detail ({selectedTx.tx_type})</strong>
                <Button size="sm" variant="ghost" onClick={() => setSelectedTx(null)}>
                  Close
                </Button>
              </div>
              <p className="font-mono text-slate-300">ID: {selectedTx.id}</p>
              <p className="font-mono text-slate-300">User: {selectedTx.user_id}</p>
              <p className="text-slate-200">Note: {selectedTx.note}</p>
              <p className="font-mono text-slate-400">
                Direction: {selectedTx.direction} | Currency: {selectedTx.token_currency ?? 'A'} | Amount:{' '}
                {selectedTx.amount} | Balance After: {selectedTx.balance_after} | Status: {selectedTx.status ?? 'completed'}
              </p>
              {selectedTx.reference_code && (
                <p className="font-mono text-amber-300">Ref: {selectedTx.reference_code}</p>
              )}
            </div>
          )}

          {transactions.length === 0 ? (
            <p className="text-sm text-slate-400">No ledger transactions recorded yet.</p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {transactions.map((tx) => {
                const p = playerLookup.get(tx.user_id);
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedTx(tx)}
                    className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/65 p-3 text-left text-xs transition hover:border-cyan-400/50"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        @{p?.username ?? tx.user_id.slice(0, 8)} &bull; {tx.tx_type}
                      </p>
                      <p className="text-slate-400">{tx.note}</p>
                    </div>
                    <div className="text-right font-mono">
                      <span className={tx.direction === 'credit' ? 'text-emerald-300' : 'text-amber-300'}>
                        {tx.direction === 'credit' ? '+' : tx.direction === 'debit' ? '-' : ''}
                        {tx.amount} {tx.token_currency ?? 'A'}
                      </span>
                      <p className="text-[10px] text-slate-500">Bal: {tx.balance_after}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-800 pt-3">
              <p className="text-xs font-semibold text-slate-300">Recent Wallet Audit Logs ({auditLogs.length})</p>
              {auditLogs.slice(0, 12).map((log) => (
                <div key={log.id} className="rounded-lg border border-slate-900 bg-slate-950/50 px-3 py-2 text-[11px] text-slate-400">
                  <strong className="text-slate-200">{log.action}</strong> ({log.amount} {log.token_currency}) &bull; Bal{' '}
                  {log.balance_before} &rarr; {log.balance_after} &bull; Reason: {log.reason} &bull;{' '}
                  {new Date(log.created_at).toLocaleString()}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
