'use client';

/**
 * File: src/components/admin/finance/token-adjust-panel.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: TokenAdjustPanel.
 * APIs: /api/v1/admin/tokens.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Coins, ShieldAlert } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import type { MatchEntrySummary, SimplePlayerOption, SimpleTournamentOption } from './types';

export function TokenAdjustPanel({
  players,
  tournaments,
  matchEntries = [],
}: {
  players: SimplePlayerOption[];
  tournaments: SimpleTournamentOption[];
  matchEntries?: MatchEntrySummary[];
}) {
  const router = useRouter();
  const [userId, setUserId] = useState(players[0]?.id ?? '');
  const [tournamentId, setTournamentId] = useState(tournaments[0]?.id ?? '');
  const [tokens, setTokens] = useState(100);
  const [note, setNote] = useState('Approved match win reward');

  const [adjUserId, setAdjUserId] = useState(players[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjCurrency, setAdjCurrency] = useState<'A' | 'AR'>('A');
  const [adjAmount, setAdjAmount] = useState(50);
  const [adjReason, setAdjReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    showReason?: boolean;
    requireReason?: boolean;
    reasonPlaceholder?: string;
    onConfirm: (reason: string) => Promise<void>;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');

  const executeCreditTokens = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, tournament_id: tournamentId, tokens, note }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Could not credit tokens');
      else {
        toast.success(`Credited ${tokens} Game Tokens & notified player!`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const creditTokens = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPlayer = players.find((p) => p.id === userId);
    setActionReason('');
    setConfirmState({
      title: `Confirm Win Credit (+${tokens} A Tokens)?`,
      description: `Credit ${tokens} withdrawable A Tokens to @${targetPlayer?.username ?? 'player'}? Note: "${note}"`,
      confirmLabel: `Confirm & Credit +${tokens} Tokens`,
      variant: 'primary',
      onConfirm: executeCreditTokens,
    });
  };

  const executeManualAdjustment = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: adjUserId,
          direction: adjDirection,
          token_currency: adjCurrency,
          amount: adjAmount,
          reason: adjReason.trim(),
          idempotency_key:
            typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `adj-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Wallet adjustment failed');
      else {
        toast.success(
          `Wallet ${adjDirection === 'credit' ? 'credited' : 'debited'} (${adjAmount} ${adjCurrency} Tokens) & audit logged.`
        );
        setAdjReason('');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const submitManualAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjUserId || adjReason.trim().length < 5) {
      toast.error('Select a player and enter a mandatory audit reason (5+ chars).');
      return;
    }
    const targetPlayer = players.find((p) => p.id === adjUserId);
    setActionReason('');
    setConfirmState({
      title: `Confirm Wallet ${adjDirection.toUpperCase()} (${adjAmount} ${adjCurrency} Tokens)?`,
      description: `Account: @${targetPlayer?.username ?? 'player'} • Audit Reason: "${adjReason.trim()}"`,
      confirmLabel: 'Confirm & Apply Adjustment',
      variant: adjDirection === 'debit' ? 'danger' : 'warning',
      onConfirm: executeManualAdjustment,
    });
  };

  const executeMatchRefund = async (registrationId: string, reason: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registration_id: registrationId, reason }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Refund failed');
      else {
        toast.success('Match entry tokens refunded once and logged in audit trail.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const refundMatchEntry = (entry: MatchEntrySummary) => {
    setActionReason('Tournament cancelled — entry fee refund');
    setConfirmState({
      title: `Confirm Match Entry Refund (₹${entry.payment_amount ?? 0})?`,
      description: `Refund entry tokens once for ${entry.submitted_ff_ign ?? 'Player'} (idempotent).`,
      confirmLabel: 'Confirm & Refund Tokens',
      variant: 'warning',
      showReason: true,
      requireReason: true,
      reasonPlaceholder: 'Enter refund reason...',
      onConfirm: async (r) => {
        await executeMatchRefund(entry.id, r);
      },
    });
  };

  return (
    <div className="space-y-5">
      <Card className="ax-glow-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="h-5 w-5 text-amber-400" />
            <span>Approve Win &amp; Credit Game Tokens</span>
          </CardTitle>
          <CardDescription>
            Credited withdrawable A Tokens appear immediately in the player&apos;s wallet &amp; passbook.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={creditTokens} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Winner Player</Label>
              <select
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.game_nickname || p.username} (@{p.username})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Tournament</Label>
              <select
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title_en}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Tokens to Credit</Label>
              <Input
                type="number"
                min={1}
                value={tokens}
                onChange={(e) => setTokens(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Reward Note</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} required />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={busy || !userId || !tournamentId}>
                Approve Win &amp; Credit Tokens
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="ax-ff-frame border-cyan-500/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-cyan-300">
            <ShieldAlert className="h-5 w-5" />
            <span>Controlled Manual Wallet Adjustment (Audit Logged)</span>
          </CardTitle>
          <CardDescription>
            Credit or debit A / AR Tokens with mandatory reason &amp; non-negative enforcement.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitManualAdjustment} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Player Account</Label>
              <select
                value={adjUserId}
                onChange={(e) => setAdjUserId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    @{p.username} ({p.id.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Action &amp; Currency</Label>
              <div className="flex gap-2">
                <select
                  value={adjDirection}
                  onChange={(e) => setAdjDirection(e.target.value as 'credit' | 'debit')}
                  className="h-10 flex-1 rounded-lg border border-slate-700 bg-slate-950/80 px-2 text-sm text-white"
                >
                  <option value="credit">Credit (+)</option>
                  <option value="debit">Debit (-)</option>
                </select>
                <select
                  value={adjCurrency}
                  onChange={(e) => setAdjCurrency(e.target.value as 'A' | 'AR')}
                  className="h-10 w-20 rounded-lg border border-slate-700 bg-slate-950/80 px-2 text-sm text-white"
                >
                  <option value="A">A</option>
                  <option value="AR">AR</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Token Amount</Label>
              <Input
                type="number"
                min={1}
                max={1000000}
                value={adjAmount}
                onChange={(e) => setAdjAmount(Number(e.target.value))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Mandatory Audit Reason *</Label>
              <Input
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                required
                minLength={5}
                placeholder="Ticket refund / discrepancy fix..."
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Button type="submit" variant="outline" disabled={busy || !adjUserId}>
                Apply Audited Adjustment
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {matchEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Paid Match Entries &amp; Refunds ({matchEntries.length})</CardTitle>
            <CardDescription>Idempotent single-execution token refund for cancelled entries.</CardDescription>
          </CardHeader>
          <CardContent className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {matchEntries.map((entry) => {
              const tObj = Array.isArray(entry.tournaments) ? entry.tournaments[0] : entry.tournaments;
              return (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/65 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {tObj?.title_en ?? 'Tournament'} &bull; IGN: {entry.submitted_ff_ign ?? 'Player'}
                    </p>
                    <p className="font-mono text-slate-400">
                      Amount: ₹{entry.payment_amount ?? 0} &bull; Ref: {entry.payment_reference ?? 'N/A'} &bull;{' '}
                      {new Date(entry.submitted_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        entry.payment_status === 'refunded'
                          ? 'purple'
                          : entry.payment_status === 'verified'
                            ? 'success'
                            : 'warning'
                      }
                    >
                      {entry.payment_status}
                    </Badge>
                    {entry.payment_status === 'verified' && (entry.payment_amount ?? 0) > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => refundMatchEntry(entry)}
                      >
                        Refund Tokens
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        showReason={confirmState?.showReason}
        requireReason={confirmState?.requireReason}
        reasonPlaceholder={confirmState?.reasonPlaceholder}
        reasonValue={actionReason}
        onReasonChange={setActionReason}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          await confirmState.onConfirm(actionReason.trim());
          setConfirmState(null);
        }}
      />
    </div>
  );
}
