'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Coins,
  CheckCircle2,
  XCircle,
  Phone,
  UserCheck,
  ShieldAlert,
  ImagePlus,
  Upload,
  MailCheck,
  Copy,
  Terminal,
  IndianRupee,
} from 'lucide-react';
import { isRealInrMovementEnabled } from '@/lib/utilities/payment-policy';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import type { TreasuryPoolStatus } from '@/features/wallet/treasury';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import type {
  TokenTransaction,
  TokenWallet,
  Tournament,
  WalletAuditLog,
  WalletTopupRequest,
  WithdrawalRequest,
} from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';

type EnrichedWithdrawal = WithdrawalRequest & {
  profiles: { username: string; game_nickname: string | null } | null;
};

type EnrichedTopup = WalletTopupRequest & {
  profiles: { username: string; game_nickname: string | null } | null;
};

type MatchEntrySummary = {
  id: string;
  tournament_id: string;
  status: string;
  payment_status: string;
  payment_amount: number | null;
  payment_reference: string | null;
  submitted_ff_ign: string | null;
  submitted_at: string;
  tournaments: { title_en: string } | Array<{ title_en: string }> | null;
};

export function AdminTokenPayoutsManager({
  players,
  tournaments,
  withdrawals,
  topups = [],
  balanceMap = {},
  wallets = [],
  transactions = [],
  auditLogs = [],
  matchEntries = [],
  treasuryStatus,
  merchantUpiId = SQUAD_WAR_UPI_ID,
  defaultSection = 'all',
}: {
  players: Array<{ id: string; username: string; game_nickname: string | null }>;
  tournaments: Tournament[];
  withdrawals: EnrichedWithdrawal[];
  topups?: EnrichedTopup[];
  balanceMap?: Record<string, number>;
  wallets?: TokenWallet[];
  transactions?: TokenTransaction[];
  auditLogs?: WalletAuditLog[];
  matchEntries?: MatchEntrySummary[];
  treasuryStatus?: TreasuryPoolStatus;
  merchantUpiId?: string;
  defaultSection?: 'all' | 'upi' | 'withdrawals' | 'adjust' | 'ledger';
}) {
  const router = useRouter();
  const [sectionTab, setSectionTab] = useState<'all' | 'upi' | 'withdrawals' | 'adjust' | 'ledger'>(defaultSection);
  const [activeUpiId, setActiveUpiId] = useState(merchantUpiId);
  const [upiDraft, setUpiDraft] = useState(merchantUpiId);
  const [upiSaving, setUpiSaving] = useState(false);
  const [topupFilter, setTopupFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [utrSearch, setUtrSearch] = useState('');
  const [userId, setUserId] = useState(players[0]?.id ?? '');
  const [tournamentId, setTournamentId] = useState(tournaments[0]?.id ?? '');
  const [tokens, setTokens] = useState(100);
  const [note, setNote] = useState('Approved match win reward');

  // Manual Admin Wallet Adjustment state
  const [adjUserId, setAdjUserId] = useState(players[0]?.id ?? '');
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjCurrency, setAdjCurrency] = useState<'A' | 'AR'>('A');
  const [adjAmount, setAdjAmount] = useState(50);
  const [adjReason, setAdjReason] = useState('');
  const [selectedTx, setSelectedTx] = useState<TokenTransaction | null>(null);
  const [wdFilter, setWdFilter] = useState<'all' | 'pending' | 'approved' | 'paid' | 'rejected'>('all');

  const [confirmPayTarget, setConfirmPayTarget] = useState<EnrichedWithdrawal | null>(null);
  const [payRef, setPayRef] = useState('');
  const [payProofUrl, setPayProofUrl] = useState('');

  const [cancelTarget, setCancelTarget] = useState<EnrichedWithdrawal | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelImageUrl, setCancelImageUrl] = useState('');

  const [sampleEmailBody, setSampleEmailBody] = useState(
    'Dear Customer, Rs.100.00 is credited to your A/c via UPI from player@okaxis. UPI Ref No: 432198765432.'
  );
  const [parserPreview, setParserPreview] = useState<{
    amountInr: number | null;
    utrReference: string | null;
    realInrEnabled?: boolean;
  } | null>(null);
  const realInrEnabled = isRealInrMovementEnabled();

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

  const testEmailAlertParser = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/payments/email-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderEmail: 'amarmgr229@gmail.com',
          subject: 'HDFC UPI Credit Alert',
          bodyText: sampleEmailBody,
          dryRun,
        }),
      });
      const data = await res.json();
      if (dryRun) {
        if (!res.ok) {
          toast.error(data.error || 'Could not test parser');
          return;
        }
        setParserPreview({
          amountInr: data.extracted?.amountInr ?? null,
          utrReference: data.extracted?.utrReference ?? null,
          realInrEnabled: data.realInrEnabled,
        });
        toast.success('Bank alert parsed successfully!');
      } else if (!res.ok) {
        toast.error(data.error || 'Verification blocked');
      } else if (data.matched) {
        toast.success(`Auto-verified ₹${data.amountInr ?? ''} (${data.matchType})!`);
        router.refresh();
      } else {
        toast.info(data.message || 'No matching pending top-up or UTR found.');
      }
    } finally {
      setBusy(false);
    }
  };

  const appsScriptSnippet = `function forwardBankUpiAlertsToSquadWar() {
  const threads = GmailApp.search('from:(alerts@hdfcbank.net OR upi) is:unread newer_than:1d', 0, 10);
  const webhookUrl = 'https://YOUR_DOMAIN/api/v1/payments/email-verify';
  const secret = 'PASTE_EMAIL_READER_WEBHOOK_SECRET_FROM_ENV_LOCAL';
  for (const thread of threads) {
    for (const msg of thread.getMessages()) {
      if (!msg.isUnread()) continue;
      UrlFetchApp.fetch(webhookUrl, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-webhook-secret': secret, 'x-webhook-event-id': msg.getId() },
        payload: JSON.stringify({
          senderEmail: msg.getFrom(),
          subject: msg.getSubject(),
          bodyText: msg.getPlainBody().slice(0, 1500)
        }),
        muteHttpExceptions: true
      });
      msg.markRead();
    }
  }
}`;

  const uploadAdminImage = async (
    file: File,
    folder: string,
    onDone: (publicUrl: string) => void
  ) => {
    const { data, error } = await uploadSecureImage({
      bucket: 'match-assets',
      folder,
      file,
    });
    if (error || !data) {
      toast.error(error || 'Upload failed');
      return;
    }
    onDone(data.publicUrl);
    toast.success('Image uploaded securely');
  };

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

  const executeTopupDecision = async (
    topupId: string,
    status: 'approved' | 'rejected',
    adminNote: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/topup', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topup_id: topupId,
          status,
          admin_note: adminNote || `Verified against ${activeUpiId} UPI receipt`,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Could not update Add Money request');
      else {
        toast.success(
          status === 'approved'
            ? 'Payment confirmed & AR Tokens credited to player!'
            : 'Add Money request cancelled.'
        );
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const saveMerchantUpiId = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = upiDraft.trim();
    if (!clean || !clean.includes('@')) {
      toast.error('Enter a valid UPI ID such as yourname@okhdfcbank');
      return;
    }
    setUpiSaving(true);
    try {
      const res = await fetch('/api/v1/admin/upi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchantUpiId: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save receiver UPI ID');
        return;
      }
      setActiveUpiId(data.merchantUpiId);
      setUpiDraft(data.merchantUpiId);
      toast.success(`Receiver UPI ID updated to ${data.merchantUpiId}`);
      router.refresh();
    } finally {
      setUpiSaving(false);
    }
  };

  const handleTopupDecision = (tp: EnrichedTopup, status: 'approved' | 'rejected') => {
    setActionReason(status === 'rejected' ? 'UTR not matched in UPI statement' : '');
    setConfirmState({
      title:
        status === 'approved'
          ? `Confirm UPI Credit (+₹${tp.amount_inr} AR Tokens)?`
          : `Cancel Add Money Request (#${tp.utr_number})?`,
      description:
        status === 'approved'
          ? `Credit ${tp.amount_inr} non-withdrawable AR Play Tokens to @${tp.profiles?.username ?? 'player'} after verifying UTR ${tp.utr_number}.`
          : `Cancel add-money request for @${tp.profiles?.username ?? 'player'} (UTR: ${tp.utr_number}).`,
      confirmLabel: status === 'approved' ? 'Confirm & Credit AR Tokens' : 'Confirm Cancel',
      variant: status === 'approved' ? 'primary' : 'danger',
      showReason: status === 'rejected',
      requireReason: status === 'rejected',
      reasonPlaceholder: 'UTR not found in bank statement...',
      onConfirm: async (r) => {
        await executeTopupDecision(tp.id, status, r || `Verified against ${activeUpiId} UPI receipt`);
      },
    });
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

  const filteredWithdrawals = withdrawals.filter((w) => (wdFilter === 'all' ? true : w.status === wdFilter));
  const pendingTopupsCount = topups.filter((tp) => tp.status === 'pending').length;
  const filteredTopups = topups.filter((tp) => {
    if (topupFilter !== 'all' && tp.status !== topupFilter) return false;
    const q = utrSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (tp.utr_number ?? '').toLowerCase().includes(q) ||
      (tp.profiles?.username ?? '').toLowerCase().includes(q) ||
      (tp.profiles?.game_nickname ?? '').toLowerCase().includes(q)
    );
  });
  const playerLookup = new Map(players.map((p) => [p.id, p]));
  const showUpi = sectionTab === 'all' || sectionTab === 'upi';
  const showWithdrawals = sectionTab === 'all' || sectionTab === 'withdrawals';
  const showAdjust = sectionTab === 'all' || sectionTab === 'adjust';
  const showLedger = sectionTab === 'all' || sectionTab === 'ledger';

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
    <div className="space-y-6">
      {/* Fixed 10,000 A + 10,000 AR Treasury Reserve Guard (Anti-Bypass Pool) */}
      <Card className="border-amber-400/45 bg-slate-950/90 shadow-lg">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg text-amber-300">
              <Coins className="h-5 w-5" />
              <span>Fixed 10,000 A &amp; 10,000 AR Token Treasury Pool (Anti-Bypass Lock)</span>
            </CardTitle>
            <Badge variant="success">SERVER + DB CAP ACTIVE</Badge>
          </div>
          <CardDescription className="text-xs text-slate-300">
            Maximum circulating tokens cannot exceed <strong>10,000 A</strong> and <strong>10,000 AR</strong>. Entry fees &amp; completed payouts return tokens cleanly into the Vault for match prizes &amp; verified UTR approvals.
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
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                style={{ width: `${pctUsedA}%` }}
              />
            </div>
            <p className="text-slate-400">
              In User Wallets: <strong className="text-white">{resolvedTreasury.circulatingA} A</strong> &bull;
              Pending Holds: <strong className="text-amber-200">{resolvedTreasury.reservedA} A</strong> &bull;
              Pending UTR Requests: <strong className="text-cyan-300">{resolvedTreasury.pendingTopupA} A</strong>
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
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-all"
                style={{ width: `${pctUsedAR}%` }}
              />
            </div>
            <p className="text-slate-400">
              In User Wallets: <strong className="text-white">{resolvedTreasury.issuedAR} AR</strong> &bull;
              Total Wallets Tracked: <strong className="text-cyan-200">{resolvedTreasury.walletCount}</strong>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Clean Section Tabs — Keep Every Feature, Zero Overload */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
        {(
          [
            ['upi', `Payment Requests & UPI (${pendingTopupsCount} Pending)`],
            ['withdrawals', `Withdrawals (${withdrawals.length})`],
            ['adjust', 'Win Rewards & Token Adjust'],
            ['ledger', `Wallets (${wallets.length}) & Ledger`],
            ['all', 'Show Everything'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSectionTab(key)}
            className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              sectionTab === key
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Admin Receiver UPI ID Configuration & Automated Bank Alert Email Verification */}
      {showUpi && (
      <>
      <Card className="border-amber-500/35 bg-[#0D1322]">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-amber-300">
            <IndianRupee className="h-4 w-4" />
            <span>Receiver UPI ID for Player QR Codes</span>
          </CardTitle>
          <CardDescription className="text-slate-300">
            Every player QR in Add Money generates dynamically from this UPI ID. Current active UPI:{' '}
            <strong className="font-mono text-white">{activeUpiId}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveMerchantUpiId} className="flex flex-wrap items-center gap-2.5">
            <Input
              value={upiDraft}
              onChange={(e) => setUpiDraft(e.target.value)}
              placeholder="yourname@okhdfcbank"
              required
              className="max-w-sm font-mono text-sm"
            />
            <Button type="submit" size="sm" disabled={upiSaving}>
              {upiSaving ? 'Saving...' : 'Save Receiver UPI'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="ax-ff-frame border-cyan-500/40">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-cyan-300">
              <MailCheck className="h-5 w-5" />
              <span>Auto Payment Verification Bridge (Gmail &amp; upiagent)</span>
            </CardTitle>
            <Badge variant={realInrEnabled ? 'success' : 'warning'}>
              {realInrEnabled ? 'LIVE AUTO-CREDIT ACTIVE' : 'COMPLIANCE GATE: STAGING ONLY (REAL INR OFF)'}
            </Badge>
          </div>
          <CardDescription className="text-slate-300">
            Connected Receiver UPI: <strong className="font-mono text-amber-300">{activeUpiId}</strong> &bull;
            Bank-Alert Gmail: <strong className="font-mono text-cyan-200">amarmgr229@gmail.com</strong> &bull;
            Endpoint: <code className="text-xs text-slate-200">POST /api/v1/payments/email-verify</code>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!realInrEnabled && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100">
              <strong>PROGA 2025 / Payment Compliance Active:</strong> Webhook signature verification, UTR extraction,
              and <code>upiagent</code> HMAC handling are ready, while automatic INR top-up crediting stays locked (
              <code>NEXT_PUBLIC_REAL_INR_ENABLED=false</code>) until legal clearance &amp; merchant approval. You can run{' '}
              <strong>Dry-Run Parser Tests</strong> below safely.
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Option 1: Google Apps Script (amarmgr229@gmail.com)</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(appsScriptSnippet);
                    toast.success('Copied Apps Script for amarmgr229@gmail.com!');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Script
                </Button>
              </div>
              <p className="text-slate-400">
                Open <strong>script.google.com</strong> logged in as <code>amarmgr229@gmail.com</code>, paste this script,
                replace domain + <code>EMAIL_READER_WEBHOOK_SECRET</code> from <code>.env.local</code>, and set a 1-minute time trigger.
              </p>
              <pre className="max-h-36 overflow-auto rounded-lg border border-slate-800 bg-black/50 p-2.5 font-mono text-[10px] text-cyan-200">
                {appsScriptSnippet}
              </pre>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-white">
                <Terminal className="h-3.5 w-3.5 text-amber-400" />
                <span>Option 2: AmarPathak/upiagent Webhook Bridge + Live Parser Test</span>
              </p>
              <p className="text-slate-400">
                <code>/api/v1/payments/email-verify</code> natively verifies <code>x-upiagent-signature</code> (HMAC-SHA256)
                using <code>EMAIL_READER_WEBHOOK_SECRET</code> and prevents replay via <code>x-webhook-event-id</code>.
              </p>
              <Textarea
                rows={3}
                value={sampleEmailBody}
                onChange={(e) => setSampleEmailBody(e.target.value)}
                placeholder="Paste bank UPI credit email text to test amount & 12-digit UTR extraction..."
                className="font-mono text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => testEmailAlertParser(true)}>
                  Dry-Run Parse Alert
                </Button>
                {realInrEnabled && (
                  <Button type="button" size="sm" disabled={busy} onClick={() => testEmailAlertParser(false)}>
                    Verify &amp; Match UTR Now
                  </Button>
                )}
                {parserPreview && (
                  <span className="font-mono text-[11px] text-emerald-300">
                    Parsed: ₹{parserPreview.amountInr ?? '?'} • UTR: {parserPreview.utrReference ?? 'None'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Wallet Add Money (AR Token Top-Up) Review */}
      <Card className="border-emerald-500/35 bg-[#0D1322]">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-emerald-300">
                <Coins className="h-5 w-5" />
                <span>
                  Admin Payment Requests (UTR Approval Queue — {pendingTopupsCount} Pending / {topups.length} Total)
                </span>
              </CardTitle>
              <CardDescription className="text-slate-300 mt-1">
                Users pay on <strong>{activeUpiId}</strong> &amp; submit their 12-digit UTR in Wallet. Confirm below to credit AR Play Tokens (users win matches to convert AR into withdrawable A Tokens).
              </CardDescription>
            </div>
            <Input
              value={utrSearch}
              onChange={(e) => setUtrSearch(e.target.value)}
              placeholder="Search UTR or @username..."
              className="h-9 w-full sm:w-56"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['pending', 'all', 'approved', 'rejected'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTopupFilter(k)}
                className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold capitalize transition ${
                  topupFilter === k
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
                }`}
              >
                {k === 'pending' ? `Pending (${pendingTopupsCount})` : k}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {filteredTopups.length === 0 ? (
            <p className="text-sm text-slate-400">No {topupFilter === 'all' ? '' : topupFilter} UTR payment requests found.</p>
          ) : (
            filteredTopups.map((tp) => (
              <div
                key={tp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-4"
              >
                <div>
                  <p className="font-semibold text-white">
                    @{tp.profiles?.username ?? 'player'} &mdash;{' '}
                    <span className="text-cyan-300">+₹{tp.amount_inr} AR Tokens</span>
                  </p>
                  <p className="font-mono text-xs text-amber-300">
                    UTR: {tp.utr_number} &bull; UPI: {tp.upi_id}
                    {tp.email_verified ? ' • Email Auto-Verified' : ''}
                  </p>
                  <p className="text-xs text-slate-400">{new Date(tp.created_at).toLocaleString()}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={tp.status === 'approved' ? 'success' : tp.status === 'rejected' ? 'danger' : 'warning'}
                  >
                    {tp.status}
                  </Badge>
                  {tp.status === 'pending' && (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => handleTopupDecision(tp, 'approved')}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Credit AR Tokens
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => handleTopupDecision(tp, 'rejected')}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
      </>
      )}

      {showAdjust && (
      <Card className="ax-glow-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="h-5 w-5 text-amber-400" />
            <span>Approve Win &amp; Credit Game Tokens</span>
          </CardTitle>
          <CardDescription>
            Credited tokens appear in the player&apos;s Token Vault &amp; 30-day UPI Passbook.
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
      )}

      {showWithdrawals && (
      <>
      {/* Final 2-Step Confirmation Panel */}
      {confirmPayTarget && (
        <Card className="ax-ff-frame border-2 border-emerald-400/60 bg-emerald-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span>Final Payout Confirmation — Deduct {confirmPayTarget.amount} Tokens?</span>
            </CardTitle>
            <CardDescription className="text-slate-200">
              Verify you have transferred <strong>₹{confirmPayTarget.amount}</strong> to{' '}
              <strong>{confirmPayTarget.account_holder_name || confirmPayTarget.profiles?.username}</strong> (
              {confirmPayTarget.phone_number || 'N/A'} • UPI: <code>{confirmPayTarget.upi_id}</code>). Clicking Confirm
              will immediately deduct <strong>{confirmPayTarget.amount} Tokens</strong> from their account.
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

      {/* Cancel Request with Reason + Optional Image */}
      {cancelTarget && (
        <Card className="ax-ff-frame border-2 border-rose-500/60 bg-rose-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
              <span>Cancel Withdrawal Request ({cancelTarget.amount} Tokens)</span>
            </CardTitle>
            <CardDescription className="text-slate-200">
              Share a clear cancellation reason and optional proof image for @
              {cancelTarget.profiles?.username ?? 'player'}. No tokens will be deducted.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Cancellation Reason *</Label>
              <Textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Incorrect UPI ID / Name mismatch — please resubmit with matching bank holder name."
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

      {/* Withdrawal Requests List */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Player Withdrawal Requests ({filteredWithdrawals.length})</CardTitle>
            <CardDescription>
              Review account holder name, phone number, and token balance before paying or cancelling.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'paid', 'rejected'] as const).map((statusKey) => (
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
                      <span className="text-emerald-300">Wallet Bal: {currentBal}</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {new Date(w.created_at).toLocaleString()}
                      {w.rejection_reason ? ` • Reason: ${w.rejection_reason}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={w.status === 'paid' ? 'success' : w.status === 'rejected' ? 'danger' : 'warning'}>
                      {w.status === 'rejected' ? 'cancelled' : w.status}
                    </Badge>
                    {w.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => approveWithdrawalStep(w)}
                      >
                        Approve Stage 1
                      </Button>
                    )}
                    {(w.status === 'pending' || w.status === 'approved') && (
                      <>
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setCancelTarget(null);
                            setConfirmPayTarget(w);
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Pay &amp; Finalize
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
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
      </>
      )}

      {/* Manual Credit / Debit Wallet Adjustment (Audit Enforced) */}
      {showAdjust && (
      <Card className="ax-ff-frame border-cyan-500/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-cyan-300">
            <ShieldAlert className="h-5 w-5" />
            <span>Controlled Manual Wallet Adjustment (Audit Logged)</span>
          </CardTitle>
          <CardDescription>
            Credit or debit A / AR Tokens safely. Every adjustment requires a reason, enforces non-negative balance, and writes an immutable audit log.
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
      )}

      {/* Player Wallet Balances Directory */}
      {showLedger && (
      <>
      <Card>
        <CardHeader>
          <CardTitle>Player Wallet Vaults ({wallets.length})</CardTitle>
          <CardDescription>
            Server-verified Available Balance, Reserved Withdrawal Balance, Total Credited, and Total Spent.
          </CardDescription>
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

      {/* Paid Match Entries & Single-Click Refunds */}
      {matchEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Match Entry Fee History &amp; Refunds ({matchEntries.length})</CardTitle>
            <CardDescription>Paid tournament entries eligible for idempotent single-execution token refund.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-80 overflow-y-auto pr-1">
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

      {/* Recent Immutable Ledger Transactions & Details */}
      <Card>
        <CardHeader>
          <CardTitle>Wallet Ledger History ({transactions.length})</CardTitle>
          <CardDescription>Click any transaction row to inspect immutable ledger &amp; audit details.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedTx && (
            <div className="rounded-xl border border-cyan-500/40 bg-slate-950/90 p-4 text-xs space-y-1.5">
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
                {selectedTx.amount} | Balance After: {selectedTx.balance_after} | Status:{' '}
                {selectedTx.status ?? 'completed'}
              </p>
              {selectedTx.reference_code && (
                <p className="font-mono text-amber-300">Ref: {selectedTx.reference_code}</p>
              )}
            </div>
          )}

          {transactions.length === 0 ? (
            <p className="text-sm text-slate-400">No ledger transactions recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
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
            <div className="pt-3 border-t border-slate-800 space-y-1.5">
              <p className="text-xs font-semibold text-slate-300">Recent Wallet Security Audit Logs ({auditLogs.length})</p>
              {auditLogs.slice(0, 10).map((log) => (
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
      </>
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
