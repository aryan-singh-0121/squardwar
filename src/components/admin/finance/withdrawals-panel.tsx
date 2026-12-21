'use client';

/**
 * File: src/components/admin/finance/withdrawals-panel.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: WithdrawalsPanel.
 * APIs: /api/v1/admin/tokens.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  ImagePlus,
  Phone,
  ShieldAlert,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { type EnrichedWithdrawal, uploadAdminFinanceImage } from './types';

export function WithdrawalsPanel({
  withdrawals,
  balanceMap = {},
}: {
  withdrawals: EnrichedWithdrawal[];
  balanceMap?: Record<string, number>;
}) {
  const router = useRouter();
  const [wdFilter, setWdFilter] = useState<'all' | 'pending' | 'approved' | 'paid' | 'rejected'>('pending');
  const [confirmPayTarget, setConfirmPayTarget] = useState<EnrichedWithdrawal | null>(null);
  const [payRef, setPayRef] = useState('');
  const [payProofUrl, setPayProofUrl] = useState('');

  const [cancelTarget, setCancelTarget] = useState<EnrichedWithdrawal | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelImageUrl, setCancelImageUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const uploadAdminImage = async (
    file: File,
    folder: string,
    onDone: (publicUrl: string) => void
  ) => {
    const { publicUrl, error } = await uploadAdminFinanceImage(file, folder);
    if (error || !publicUrl) {
      toast.error(error || 'Upload failed');
      return;
    }
    onDone(publicUrl);
    toast.success('Image uploaded securely');
  };

  const approveWithdrawalStep = async (w: EnrichedWithdrawal) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: w.id,
          status: 'approved',
          admin_note: `Approved by admin — awaiting UPI transfer for ${w.account_holder_name || w.upi_id}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Could not approve withdrawal');
      else {
        toast.success('Withdrawal marked approved. Complete UPI payout and click Confirm Pay.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmFinalPayout = async () => {
    if (!confirmPayTarget) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: confirmPayTarget.id,
          status: 'paid',
          payout_reference: payRef.trim() || 'PAID',
          payout_proof_url: payProofUrl.trim() || null,
          admin_note: `Final Admin confirmation completed for ${confirmPayTarget.account_holder_name || confirmPayTarget.upi_id}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to confirm payout');
        return;
      }
      toast.success(`Confirmed payout! ${confirmPayTarget.amount} Tokens deducted from player wallet.`);
      setConfirmPayTarget(null);
      setPayRef('');
      setPayProofUrl('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const submitCancellation = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      toast.error('Please enter a cancellation reason for the player.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/tokens', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: cancelTarget.id,
          status: 'rejected',
          rejection_image_url: cancelImageUrl.trim() || null,
          admin_note: cancelReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not cancel request');
        return;
      }
      toast.success('Withdrawal cancelled with reason & notified player.');
      setCancelTarget(null);
      setCancelReason('');
      setCancelImageUrl('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const filteredWithdrawals = withdrawals.filter((w) => (wdFilter === 'all' ? true : w.status === wdFilter));
  const pendingCount = withdrawals.filter((w) => w.status === 'pending' || w.status === 'approved').length;

  return (
    <div className="space-y-5">
      {confirmPayTarget && (
        <Card className="ax-ff-frame border-2 border-emerald-400/60 bg-emerald-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span>Final Payout Confirmation — Deduct {confirmPayTarget.amount} Tokens?</span>
            </CardTitle>
            <CardDescription className="text-slate-200">
              Verify you transferred <strong>₹{confirmPayTarget.amount}</strong> to{' '}
              <strong>{confirmPayTarget.account_holder_name || confirmPayTarget.profiles?.username}</strong> (
              {confirmPayTarget.phone_number || 'N/A'} • UPI: <code>{confirmPayTarget.upi_id}</code>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>UPI Transaction Reference / UTR (Optional)</Label>
                <Input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. UTR 432198765432"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payout Receipt Image URL (Optional)</Label>
                <div className="flex gap-2">
                  <Input
                    value={payProofUrl}
                    onChange={(e) => setPayProofUrl(e.target.value)}
                    placeholder="https://... or upload"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-emerald-400">
                    <Upload className="h-3.5 w-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadAdminImage(f, 'payout-receipts', setPayProofUrl);
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={confirmFinalPayout}>
                <CheckCircle2 className="h-4 w-4" />
                <span>{busy ? 'Confirming...' : `Confirm Pay & Deduct ${confirmPayTarget.amount} Tokens`}</span>
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setConfirmPayTarget(null)}>
                Back
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {cancelTarget && (
        <Card className="ax-ff-frame border-2 border-rose-500/60 bg-rose-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
              <span>Cancel Withdrawal Request ({cancelTarget.amount} Tokens)</span>
            </CardTitle>
            <CardDescription className="text-slate-200">
              Share a clear cancellation reason for @{cancelTarget.profiles?.username ?? 'player'}. Reserved tokens return safely.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Cancellation Reason *</Label>
              <Textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Incorrect UPI ID / Name mismatch..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Optional Image URL or Upload Screenshot</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={cancelImageUrl}
                  onChange={(e) => setCancelImageUrl(e.target.value)}
                  placeholder="https://... or upload image"
                  className="flex-1"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-rose-400">
                  <ImagePlus className="h-4 w-4" />
                  <span>Upload Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadAdminImage(f, 'withdrawal-cancellations', setCancelImageUrl);
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" disabled={busy} onClick={submitCancellation}>
                <XCircle className="h-4 w-4" />
                <span>{busy ? 'Cancelling...' : 'Confirm Cancel Request'}</span>
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setCancelTarget(null)}>
                Back
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>
              Player Withdrawal Requests ({pendingCount} Actionable / {filteredWithdrawals.length} Shown)
            </CardTitle>
            <CardDescription>
              Review holder name, phone number, and token balance before paying or cancelling.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['pending', 'approved', 'all', 'paid', 'rejected'] as const).map((statusKey) => (
              <Button
                key={statusKey}
                type="button"
                size="sm"
                variant={wdFilter === statusKey ? 'default' : 'outline'}
                onClick={() => setWdFilter(statusKey)}
              >
                {statusKey === 'paid' ? 'Successful' : statusKey === 'rejected' ? 'Rejected' : statusKey}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {filteredWithdrawals.length === 0 ? (
            <p className="text-sm text-slate-400">No withdrawal requests match this filter.</p>
          ) : (
            filteredWithdrawals.map((w) => {
              const currentBal = balanceMap[w.user_id] ?? 0;
              return (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-white">
                      @{w.profiles?.username ?? 'player'} &mdash;{' '}
                      <span className="text-amber-300">{w.amount} Tokens</span> &rarr; {w.upi_id}
                    </p>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="h-3.5 w-3.5 text-amber-400" />
                        Holder: <strong>{w.account_holder_name || 'N/A'}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-cyan-400" />
                        Phone: <strong>{w.phone_number || 'N/A'}</strong>
                      </span>
                      <span className="text-emerald-300">Avail Bal: {currentBal}</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {new Date(w.created_at).toLocaleString()}
                      {w.rejection_reason ? ` • Reason: ${w.rejection_reason}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge
                      variant={w.status === 'paid' ? 'success' : w.status === 'rejected' ? 'danger' : 'warning'}
                    >
                      {w.status === 'rejected' ? 'cancelled' : w.status}
                    </Badge>
                    {w.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 whitespace-nowrap"
                        disabled={busy}
                        onClick={() => approveWithdrawalStep(w)}
                      >
                        Approve Stage 1
                      </Button>
                    )}
                    {(w.status === 'pending' || w.status === 'approved') && (
                      <>
                        {w.status === 'approved' && (
                          <Button
                            size="sm"
                            className="h-8 whitespace-nowrap"
                            disabled={busy}
                            onClick={() => {
                              setCancelTarget(null);
                              setConfirmPayTarget(w);
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Pay &amp; Finalize
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-8 whitespace-nowrap"
                          disabled={busy}
                          onClick={() => {
                            setConfirmPayTarget(null);
                            setCancelTarget(w);
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel &amp; Restore
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
