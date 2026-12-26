'use client';

/**
 * File: src/components/dashboard/wallet-ledger-client.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (wallet-ledger-client) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: WalletLedgerClient.
 * Endpoints: /api/v1/wallet/topup, /api/v1/wallet.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import {
  Wallet,
  Send,
  ShieldCheck,
  Phone,
  UserCheck,
  AlertTriangle,
  PlusCircle,
  CheckCircle2,
  Gift,
  QrCode,
  RefreshCw,
  Coins,
  Gamepad2,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/utilities/cn';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import type { TokenWallet, WalletTopupRequest, WithdrawalRequest } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';
import { UpiPaymentQrCard } from '@/components/ui/upi-payment-qr-card';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { ReferralRewardsPanel } from '@/components/dashboard/referral-rewards-panel';
import {
  isManualArTopupRequestEnabled,
  isWithdrawalRequestEnabled,
} from '@/lib/utilities/payment-policy';
import { readClientCookie, writeClientCookie } from '@/lib/utilities/client-cookies';

const WITHDRAW_PRESETS = [50, 100, 150, 200, 500, 1000];
const TOPUP_PRESETS = [10, 20, 50, 100, 200, 500, 1000];

type WalletSectionTab = 'buy' | 'withdraw' | 'refer';

export function WalletLedgerClient({
  initialTab = 'buy',
  wallet,
  availableToWithdraw = wallet.balance,
  pendingHold = 0,
  withdrawals,
  defaultPhone = '',
  defaultHolderName = '',
  referralCode,
  merchantUpiId = SQUAD_WAR_UPI_ID,
}: {
  initialTab?: WalletSectionTab;
  wallet: TokenWallet;
  availableToWithdraw?: number;
  pendingHold?: number;
  integritySeal?: string;
  withdrawals: WithdrawalRequest[];
  topups?: WalletTopupRequest[];
  defaultPhone?: string;
  defaultHolderName?: string;
  referralCode?: string;
  merchantUpiId?: string;
}) {
  const locale = useLocale();
  const router = useRouter();
  const [sectionTab, setSectionTab] = useState<WalletSectionTab>(initialTab);
  const [amount, setAmount] = useState('50');
  const [phoneNumber, setPhoneNumber] = useState(defaultPhone);
  const [accountHolderName, setAccountHolderName] = useState(defaultHolderName);
  const [upiId, setUpiId] = useState('');
  const [busy, setBusy] = useState(false);

  // Add Cash -> Buy A Tokens state
  const [addAmount, setAddAmount] = useState('100');
  const [qrStep, setQrStep] = useState<'amount' | 'generating' | 'qr'>('amount');
  const [generatedAmount, setGeneratedAmount] = useState<number>(100);
  const [addUtr, setAddUtr] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addSubmittedUtr, setAddSubmittedUtr] = useState<string | null>(null);
  const cookiesHydratedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const hasQueryTab =
        typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('tab'));
      if (!hasQueryTab) {
        const savedTab = readClientCookie('ax_wallet_tab');
        if (savedTab === 'buy' || savedTab === 'withdraw' || savedTab === 'refer') {
          setSectionTab(savedTab);
        }
      }
      const savedAmount = readClientCookie('ax_topup_amount');
      if (savedAmount && /^\d+$/.test(savedAmount)) {
        setAddAmount(savedAmount);
      }
      const savedUpi = readClientCookie('ax_wd_upi');
      if (savedUpi) setUpiId((prev) => prev || savedUpi);
      const savedHolder = readClientCookie('ax_wd_holder');
      if (savedHolder) setAccountHolderName((prev) => prev || savedHolder);
      const savedPhone = readClientCookie('ax_wd_phone');
      if (savedPhone) setPhoneNumber((prev) => prev || savedPhone);
      cookiesHydratedRef.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!cookiesHydratedRef.current) return;
    writeClientCookie('ax_wallet_tab', sectionTab, 30);
    if (addAmount) writeClientCookie('ax_topup_amount', addAmount, 30);
    if (upiId.trim()) writeClientCookie('ax_wd_upi', upiId.trim(), 30);
    if (accountHolderName.trim()) writeClientCookie('ax_wd_holder', accountHolderName.trim(), 30);
    if (phoneNumber.trim()) writeClientCookie('ax_wd_phone', phoneNumber.trim(), 30);
  }, [sectionTab, addAmount, upiId, accountHolderName, phoneNumber]);

  const addAmountNum = Math.round(Number(addAmount) || 0);
  const addAmountRuleOk =
    Number.isInteger(addAmountNum) && addAmountNum >= 10 && addAmountNum <= 10000 && addAmountNum % 10 === 0;
  const cleanAddUtr = addUtr.replace(/\D/g, '').slice(0, 12);
  const withdrawalEnabled = isWithdrawalRequestEnabled();
  const manualTopupEnabled = isManualArTopupRequestEnabled();
  const utrIsExact12 = /^[0-9]{12}$/.test(cleanAddUtr);
  const canSlideAddCash = manualTopupEnabled && qrStep === 'qr' && addAmountRuleOk && utrIsExact12;

  const handleGenerateQr = () => {
    if (!addAmountRuleOk) {
      toast.error('Enter a multiple of ₹10 (₹10–₹10,000).');
      return;
    }
    setGeneratedAmount(addAmountNum);
    setAddSubmittedUtr(null);
    setQrStep('generating');
    setTimeout(() => {
      setQrStep('qr');
    }, 450);
  };

  const submitAddCash = async (): Promise<boolean> => {
    if (!canSlideAddCash) {
      toast.error('Enter your exact 12-digit UPI UTR number first.');
      return false;
    }
    setAddBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount_inr: generatedAmount,
          utr_number: cleanAddUtr,
          idempotency_key: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `topup-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not submit Add Cash request');
        return false;
      }
      setAddSubmittedUtr(cleanAddUtr);
      setAddUtr('');
      toast.success(`₹${generatedAmount} payment submitted! +${generatedAmount} AR credits after verification.`);
      router.refresh();
      return true;
    } finally {
      setAddBusy(false);
    }
  };

  const numericAmount = Number(amount);
  const amountRuleOk = Number.isInteger(numericAmount) && numericAmount >= 50 && numericAmount % 50 === 0;

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountRuleOk) {
      toast.error('Withdrawal amount must be at least 50 and a multiple of 50 (e.g. 50, 100, 150, 200).');
      return;
    }
    if (numericAmount > availableToWithdraw) {
      toast.error(`Only ${availableToWithdraw} A Tokens available after ${pendingHold} A reserved.`);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/v1/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numericAmount,
          phone_number: phoneNumber.trim(),
          account_holder_name: accountHolderName.trim(),
          upi_id: upiId.trim(),
          idempotency_key: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `wd-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not submit withdrawal request');
        if (data.code === 'MFA_AAL2_REQUIRED') {
          router.push(`/mfa?mode=verify&next=/${locale}/dashboard/wallet`);
        }
        return;
      }
      setAmount('50');
      toast.success('Withdrawal request submitted! Tokens deduct once Admin confirms payout.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const showBuySection = sectionTab === 'buy';
  const showWithdrawSection = sectionTab === 'withdraw';
  const showReferSection = sectionTab === 'refer';

  const openWalletSection = (tab: WalletSectionTab, elementId?: string) => {
    setSectionTab(tab);
    if (elementId && typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        setTimeout(() => {
          document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 40);
      });
    }
  };

  return (
    <div className="space-y-5">
      <LiveSyncListener
        targets={[
          { table: 'token_wallets', filter: `user_id=eq.${wallet.user_id}` },
          { table: 'wallet_topup_requests', filter: `user_id=eq.${wallet.user_id}` },
          { table: 'withdrawal_requests', filter: `user_id=eq.${wallet.user_id}` },
        ]}
        pollIntervalMs={15_000}
      />
      {/* Clean Wallet Tabs — Full-Width 3-Tab Grid on Mobile */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#0D111A] p-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:p-2">
        {(
          [
            { id: 'buy', label: 'Add Money', icon: PlusCircle },
            { id: 'withdraw', label: 'Withdraw', icon: Send },
            { id: 'refer', label: 'Refer & Earn', icon: Gift },
          ] as const
        ).map((tab) => {
          const active = sectionTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id)}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[11px] font-bold transition sm:px-4 sm:py-2 sm:text-xs ${
                active
                  ? 'border border-amber-400/55 bg-gradient-to-r from-amber-500/20 to-orange-500/15 text-amber-300 shadow-[0_0_16px_-6px_rgba(245,158,11,0.45)]'
                  : 'border border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <tab.icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Essential Token Balances Only (A Tokens + Withdraw & AR Tokens + Add Money) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <div
          className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[#121726] via-[#0D111A] to-[#1A150E] p-4 transition sm:p-5 ${
            showWithdrawSection
              ? 'border-amber-400/65 shadow-[0_0_24px_-10px_rgba(245,158,11,0.45)]'
              : 'border-white/12'
          }`}
        >
          <Coins
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -bottom-3 h-24 w-24 text-amber-400/10"
          />
          <div className="relative z-10 flex items-center justify-between text-xs font-bold uppercase text-amber-300">
            <span className="flex items-center gap-1.5 tracking-wider">
              <Wallet className="h-4 w-4" /> A Tokens
            </span>
            <Badge variant="success" className="rounded-full border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] text-emerald-300">
              Withdrawable
            </Badge>
          </div>
          <div className="relative z-10 mt-3 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="font-display text-3xl font-black text-white tabular-nums sm:text-4xl">
                {availableToWithdraw} A
              </p>
              <p className="mt-1 text-xs text-slate-300">
                Join matches or withdraw &bull; Reserved: <strong className="text-amber-300">{pendingHold} A</strong>
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => openWalletSection('withdraw', 'withdraw-tokens')}
              className={`h-10 shrink-0 rounded-xl px-3.5 text-xs font-bold sm:px-4 ${
                showWithdrawSection
                  ? 'border-0 bg-amber-400 text-slate-950 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.5)] hover:bg-amber-300'
                  : 'border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>Withdraw</span>
            </Button>
          </div>
        </div>

        <div
          className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-[#111728] via-[#0D111A] to-[#0F172A] p-4 transition sm:p-5 ${
            showBuySection
              ? 'border-cyan-400/60 shadow-[0_0_24px_-10px_rgba(34,211,238,0.4)]'
              : 'border-white/12'
          }`}
        >
          <Gamepad2
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -bottom-2 h-24 w-24 -rotate-12 text-slate-400/10"
          />
          <div className="relative z-10 flex items-center justify-between text-xs font-bold uppercase text-cyan-300">
            <span className="flex items-center gap-1.5 tracking-wider">
              <Gift className="h-4 w-4" /> AR Tokens
            </span>
            <Badge variant="purple" className="rounded-full border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[10px] text-violet-300">
              Play &amp; Bonus
            </Badge>
          </div>
          <div className="relative z-10 mt-3 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="font-display text-3xl font-black text-white tabular-nums sm:text-4xl">
                {wallet.ar_balance ?? 0} AR
              </p>
              <p className="mt-1 text-xs text-slate-300">
                Play matches &rarr; win <strong className="text-amber-300">A Tokens</strong>.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => openWalletSection('buy', 'buy-tokens')}
              className="h-10 shrink-0 rounded-xl border-0 bg-amber-400 px-3.5 text-xs font-bold text-slate-950 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.5)] hover:bg-amber-300 sm:px-4"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Add Money</span>
            </Button>
          </div>
          <div className="relative z-10 mt-3.5 flex items-center justify-end border-t border-white/[0.06] pt-2.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => openWalletSection('refer')}
              className="h-8 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.08] hover:text-white"
            >
              <Gift className="h-3 w-3 text-amber-300" />
              <span>Refer &amp; Earn (5% AR)</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Add Money — Clean Step 1 (Amount) -> Step 2 (Animated QR & Direct Pay) */}
      {showBuySection && (
      <Card id="buy-tokens" className="rounded-2xl border border-white/12 bg-[#0D111A] shadow-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-xl text-white">
            <PlusCircle className="h-5 w-5 text-emerald-400" />
            <span className="font-display uppercase">Add Money</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {qrStep === 'amount' && (
            <div className="max-w-lg space-y-4">
              <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
                {TOPUP_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAddAmount(String(preset))}
                    className={`cursor-pointer rounded-lg border px-2.5 py-2 font-mono text-xs font-bold transition sm:px-3 sm:py-1.5 ${
                      addAmountNum === preset
                        ? 'border-emerald-400 bg-emerald-400 text-slate-950 shadow-md'
                        : 'border-slate-700 bg-slate-950/80 text-slate-200 hover:border-emerald-400/50'
                    }`}
                  >
                    +₹{preset}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="add-cash-amount">Amount (Multiple of ₹10) *</Label>
                <Input
                  id="add-cash-amount"
                  type="number"
                  min={10}
                  step={10}
                  max={10000}
                  value={addAmount}
                  onChange={(e) => setAddAmount(e.target.value)}
                  required
                  placeholder="100"
                  className="h-11 font-mono text-base"
                />
                {!addAmountRuleOk && addAmount.length > 0 && (
                  <p className="text-[11px] font-medium text-rose-400">Multiple of ₹10 only</p>
                )}
              </div>

              <Button
                type="button"
                disabled={!manualTopupEnabled || !addAmountRuleOk}
                onClick={handleGenerateQr}
                className="min-h-11 w-full gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                <QrCode className="h-4 w-4" />
                <span>Generate Payment QR (₹{addAmountRuleOk ? addAmountNum : 100})</span>
              </Button>
            </div>
          )}

          {qrStep === 'generating' && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/50 bg-emerald-500/15">
                <RefreshCw className="h-7 w-7 animate-spin text-emerald-300" />
              </div>
              <p className="font-display text-lg font-bold text-white">
                Generating ₹{generatedAmount} UPI QR...
              </p>
              <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-emerald-400" />
              </div>
            </div>
          )}

          {qrStep === 'qr' && (
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-6">
                <UpiPaymentQrCard
                  amountInr={generatedAmount}
                  upiId={merchantUpiId}
                  note={`SquadWar Add ${generatedAmount} AR`}
                />
              </div>

              <div className="space-y-4 lg:col-span-6">
                {addSubmittedUtr ? (
                  <div className="space-y-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-xs text-emerald-100">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                      <div>
                        <p className="font-bold text-emerald-200">
                          Submitted ₹{generatedAmount} (UTR: {addSubmittedUtr})
                        </p>
                        <p className="mt-1 text-slate-300">
                          +{generatedAmount} AR Tokens will credit once verified.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAddSubmittedUtr(null);
                        setQrStep('amount');
                      }}
                    >
                      Add More Money
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">
                        Amount: <span className="text-emerald-300">₹{generatedAmount} (+{generatedAmount} AR)</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setQrStep('amount')}
                        className="cursor-pointer font-semibold text-cyan-300 hover:underline"
                      >
                        Change Amount
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="add-cash-utr">
                        12-Digit UTR Number ({cleanAddUtr.length}/12) *
                      </Label>
                      <Input
                        id="add-cash-utr"
                        inputMode="numeric"
                        maxLength={12}
                        value={addUtr}
                        onChange={(e) => setAddUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        required
                        placeholder="Enter 12-digit UTR after paying"
                        className="font-mono tracking-wider"
                      />
                    </div>

                    <Button
                      type="button"
                      disabled={!canSlideAddCash || addBusy}
                      onClick={() => void submitAddCash()}
                      className="min-h-11 w-full rounded-xl bg-amber-500 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-400"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {addBusy
                          ? 'Submitting...'
                          : `Confirm Payment (+${generatedAmount} AR)`}
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {/* Live Refer & Earn + Apply Referral Code Hub */}
      {showReferSection && <ReferralRewardsPanel initialReferralCode={referralCode} />}

      {/* Secure Withdrawal Request Card */}
      {showWithdrawSection && (
      <Card id="withdraw-tokens" className="rounded-2xl border border-white/12 bg-[#0D111A] shadow-2xl">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Send className="h-5 w-5 text-amber-400" />
              <span className="ax-booyah-text font-display uppercase">Withdraw A Tokens</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Min <strong className="text-amber-300">50 A</strong> (multiples of 50) &bull; Held in{' '}
              <strong className="text-cyan-300">Reserved</strong>.
            </CardDescription>
          </div>
          <img
            src={ARENAX_CHARACTERS.queen}
            alt="Vault Security"
            width={48}
            height={48}
            loading="lazy"
            decoding="async"
            className="hidden h-12 w-12 rounded-xl border border-amber-400/60 bg-slate-950 object-cover sm:block"
          />
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleWithdraw} className="space-y-4">
            <div className="space-y-2">
              <Label>Quick Select Amount (&ge; 50 &bull; Multiple of 50)</Label>
              <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
                {WITHDRAW_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className={`cursor-pointer rounded-lg border px-2.5 py-2 font-mono text-xs font-bold transition sm:px-3.5 sm:py-1.5 ${
                      Number(amount) === preset
                        ? 'border-amber-400 bg-amber-400 text-slate-950 shadow-md'
                        : 'border-slate-700 bg-slate-950/80 text-slate-200 hover:border-amber-400/50'
                    }`}
                  >
                    {preset} A
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="wd-amount">A Tokens Amount *</Label>
                <Input
                  id="wd-amount"
                  type="number"
                  min={50}
                  step={50}
                  max={Math.max(50, availableToWithdraw || 1000000)}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  placeholder="50, 100, 150, 200..."
                />
                {!amountRuleOk && amount.length > 0 && (
                  <p className="text-[11px] text-rose-400">Min 50, multiples of 50</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wd-holder">
                  <UserCheck className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
                  Account Holder Name *
                </Label>
                <Input
                  id="wd-holder"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  required
                  placeholder="Full Bank / UPI Name"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wd-phone">
                  <Phone className="mr-1 inline h-3.5 w-3.5 text-cyan-400" />
                  Phone Number (Optional)
                </Label>
                <Input
                  id="wd-phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9+]/g, ''))}
                  placeholder="Optional (for payout contact)"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wd-upi">Your UPI ID *</Label>
                <Input
                  id="wd-upi"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  required
                  placeholder="player@okicici"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>Admin verified payout.</span>
              </p>
              <Button
                type="submit"
                disabled={!withdrawalEnabled || busy || availableToWithdraw < 50 || !amountRuleOk}
                className="ax-ff-btn-gold h-11 w-full border-0 px-6 sm:w-auto"
              >
                {!withdrawalEnabled
                  ? 'Withdrawals Disabled'
                  : busy
                    ? 'Submitting...'
                    : 'Request Withdrawal'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {/* Pending / Recent Withdrawal Requests inside Withdraw tab */}
      {showWithdrawSection && withdrawals.length > 0 && (
        <Card className="ax-ff-frame">
          <CardHeader>
            <CardTitle>Withdrawals ({withdrawals.length})</CardTitle>
            <CardDescription>
              Status &amp; notes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {withdrawals.map((w) => (
              <div
                key={w.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">
                      {w.amount} Tokens &rarr; {w.upi_id}
                    </p>
                    <p className="text-xs text-slate-300">
                      Holder: <strong className="text-amber-300">{w.account_holder_name || 'N/A'}</strong> &bull; Phone:{' '}
                      <strong className="text-cyan-300">{w.phone_number || 'N/A'}</strong>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {formatDateTime(w.created_at, locale)}
                      {w.payout_reference ? ` • Payout Ref: ${w.payout_reference}` : ''}
                    </p>
                  </div>
                  <Badge variant={w.status === 'paid' ? 'success' : w.status === 'rejected' ? 'danger' : 'warning'}>
                    {w.status === 'rejected' ? 'cancelled' : w.status}
                  </Badge>
                </div>

                {(w.rejection_reason || w.admin_note) && (
                  <div className="mt-3 flex flex-wrap items-start gap-3 rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${w.status === 'rejected' ? 'text-rose-400' : 'text-emerald-400'}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-200">
                        {w.status === 'rejected' ? 'Cancellation Reason:' : 'Admin Note:'}{' '}
                        <span className="font-normal text-slate-300">{w.rejection_reason || w.admin_note}</span>
                      </p>
                    </div>
                    {(w.rejection_image_url || w.payout_proof_url) && (
                      <a
                        href={(w.rejection_image_url || w.payout_proof_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-md border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-400/20"
                      >
                        View Attached Image
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
