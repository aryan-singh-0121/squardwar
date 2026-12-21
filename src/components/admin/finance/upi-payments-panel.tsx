'use client';

/**
 * File: src/components/admin/finance/upi-payments-panel.tsx
 * Kya Kam Hai (Job): Admin Console component (upi-payments-panel) managing tournament/match/player/finance operations.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: UpiPaymentsPanel.
 * Endpoints: /api/v1/admin/upi, /api/v1/payments/email-verify, /api/v1/wallet/topup.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  ChevronDown,
  Coins,
  Copy,
  IndianRupee,
  MailCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { isManualArTopupRequestEnabled, isRealInrMovementEnabled } from '@/lib/utilities/payment-policy';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import type { EnrichedTopup } from './types';

const APPS_SCRIPT_SNIPPET = `function forwardBankUpiAlertsToSquadWar() {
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

export function UpiPaymentsPanel({
  topups,
  merchantUpiId = SQUAD_WAR_UPI_ID,
}: {
  topups: EnrichedTopup[];
  merchantUpiId?: string;
}) {
  const router = useRouter();
  const [activeUpiId, setActiveUpiId] = useState(merchantUpiId);
  const [upiDraft, setUpiDraft] = useState(merchantUpiId);
  const [upiSaving, setUpiSaving] = useState(false);
  const [showBridgeTools, setShowBridgeTools] = useState(false);

  const [topupFilter, setTopupFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [utrSearch, setUtrSearch] = useState('');
  const [sampleEmailBody, setSampleEmailBody] = useState(
    'Dear Customer, Rs.100.00 is credited to your A/c via UPI from player@okaxis. UPI Ref No: 432198765432.'
  );
  const [parserPreview, setParserPreview] = useState<{
    amountInr: number | null;
    utrReference: string | null;
  } | null>(null);
  const realInrEnabled = isRealInrMovementEnabled();
  const autoVerifyActive = realInrEnabled || isManualArTopupRequestEnabled();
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
          admin_note: adminNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not update Add Money request');
      } else {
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

  const handleTopupDecision = (tp: EnrichedTopup, status: 'approved' | 'rejected') => {
    setActionReason('');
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
      showReason: true,
      requireReason: false,
      reasonPlaceholder:
        status === 'approved'
          ? 'Optional verification note...'
          : 'Optional cancel reason (e.g. UTR mismatch)...',
      onConfirm: async (r) => {
        await executeTopupDecision(tp.id, status, r.trim());
      },
    });
  };

  const pendingTopupsCount = topups.filter((tp) => tp.status === 'pending').length;
  const filteredTopups = topups.filter((tp) => {
    if (topupFilter !== 'all' && tp.status !== topupFilter) return false;
    const q = utrSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (tp.utr_number ?? '').toLowerCase().includes(q) ||
      (tp.order_code ?? '').toLowerCase().includes(q) ||
      (tp.profiles?.username ?? '').toLowerCase().includes(q) ||
      (tp.profiles?.game_nickname ?? '').toLowerCase().includes(q) ||
      String(tp.amount_inr ?? '').includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* UTR Approval Queue — Primary Priority at Top */}
      <Card className="border-emerald-500/35 bg-[#0D1322]">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-emerald-300">
                <Coins className="h-5 w-5" />
                <span>
                  UTR Payment Queue ({pendingTopupsCount} Pending / {topups.length} Loaded)
                </span>
              </CardTitle>
              <CardDescription className="mt-1 text-slate-300">
                Active UPI: <strong className="font-mono text-white">{activeUpiId}</strong> &bull; Approve verified UTRs to credit AR Play Tokens.
              </CardDescription>
            </div>
            <Input
              value={utrSearch}
              onChange={(e) => setUtrSearch(e.target.value)}
              placeholder="Search UTR, order #, @user, ₹..."
              className="h-9 w-full sm:w-64"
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
            <p className="text-sm text-slate-400">
              No {topupFilter === 'all' ? '' : topupFilter} UTR payment requests found.
            </p>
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
                    UTR: {tp.utr_number}
                    {tp.order_code ? ` • Order: ${tp.order_code}` : ''}
                    {' • UPI: '}{tp.upi_id}
                    {tp.email_verified ? ' • Auto-Verified' : ''}
                  </p>
                  <p className="text-xs text-slate-400">
                    {new Date(tp.created_at).toLocaleString()}
                    {tp.admin_note ? ` • Note: ${tp.admin_note}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      tp.status === 'approved' ? 'success' : tp.status === 'rejected' ? 'danger' : 'warning'
                    }
                  >
                    {tp.status}
                  </Badge>
                  {tp.status === 'pending' && (
                    <>
                      <Button size="sm" className="h-8 whitespace-nowrap" disabled={busy} onClick={() => handleTopupDecision(tp, 'approved')}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Credit AR
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-8 whitespace-nowrap"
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

      {/* Receiver UPI Setter */}
      <Card className="border-amber-500/35 bg-[#0D1322]">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-amber-300">
            <IndianRupee className="h-4 w-4" />
            <span>Receiver UPI ID for Player QR Codes</span>
          </CardTitle>
          <CardDescription className="text-slate-300">
            Current active UPI: <strong className="font-mono text-white">{activeUpiId}</strong>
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

      {/* Collapsible Auto-Verify Bridge (hidden until expanded) */}
      <Card className="border-cyan-500/35 bg-slate-950/75">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base text-cyan-300">
              <MailCheck className="h-4 w-4" />
              <span>Gmail &amp; upiagent Webhook Bridge</span>
            </CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant={autoVerifyActive ? 'success' : 'warning'}>
                {autoVerifyActive ? 'AUTO-VERIFY ACTIVE' : 'STAGING ONLY'}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowBridgeTools((v) => !v)}
              >
                <ChevronDown className={`h-3.5 w-3.5 transition ${showBridgeTools ? 'rotate-180' : ''}`} />
                <span>{showBridgeTools ? 'Hide Setup' : 'Expand Setup & Test'}</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        {showBridgeTools && (
          <CardContent className="grid gap-4 pt-1 lg:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Google Apps Script (amarmgr229@gmail.com)</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
                    toast.success('Copied Apps Script for amarmgr229@gmail.com!');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
              <pre className="max-h-36 overflow-auto rounded-lg border border-slate-800 bg-black/50 p-2.5 font-mono text-[10px] text-cyan-200">
                {APPS_SCRIPT_SNIPPET}
              </pre>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-white">
                <Terminal className="h-3.5 w-3.5 text-amber-400" />
                <span>Dry-Run Email Parser Test</span>
              </p>
              <Textarea
                rows={3}
                value={sampleEmailBody}
                onChange={(e) => setSampleEmailBody(e.target.value)}
                className="font-mono text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => testEmailAlertParser(true)}>
                  Dry-Run Parse Alert
                </Button>
                {autoVerifyActive && (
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
          </CardContent>
        )}
      </Card>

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
