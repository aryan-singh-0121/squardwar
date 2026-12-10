'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Send,
  IndianRupee,
  ShieldCheck,
  Phone,
  UserCheck,
  AlertTriangle,
  PlusCircle,
  CheckCircle2,
  QrCode,
  Download,
  History,
  Search,
  Gift,
  Lock,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/utilities/cn';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import type { TokenTransaction, TokenWallet, WalletTopupRequest, WithdrawalRequest } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UpiPaymentQrCard } from '@/components/ui/upi-payment-qr-card';
import { SlideToConfirmButton } from '@/components/ui/slide-to-confirm';
import { ReferralRewardsPanel } from '@/components/dashboard/referral-rewards-panel';
import { isRealInrMovementEnabled } from '@/lib/utilities/payment-policy';

const WITHDRAW_PRESETS = [50, 100, 150, 200, 500, 1000];
const TOPUP_PRESETS = [10, 20, 50, 100, 200, 500, 1000];

type WalletSectionTab = 'all' | 'buy' | 'history' | 'withdraw' | 'refer';

export function WalletLedgerClient({
  initialTab = 'buy',
  wallet,
  availableToWithdraw = wallet.balance,
  pendingHold = 0,
  transactions,
  withdrawals,
  topups = [],
  defaultPhone = '',
  defaultHolderName = '',
  referralCode,
  identityVerified = false,
  identityLocked = false,
  registeredEmail = '',
  registeredPhone = '',
}: {
  initialTab?: WalletSectionTab;
  wallet: TokenWallet;
  availableToWithdraw?: number;
  pendingHold?: number;
  integritySeal?: string;
  transactions: TokenTransaction[];
  withdrawals: WithdrawalRequest[];
  topups?: WalletTopupRequest[];
  defaultPhone?: string;
  defaultHolderName?: string;
  referralCode?: string;
  identityVerified?: boolean;
  identityLocked?: boolean;
  registeredEmail?: string;
  registeredPhone?: string;
}) {
  const locale = useLocale();
  const router = useRouter();
  const [sectionTab, setSectionTab] = useState<WalletSectionTab>(initialTab === 'all' ? 'buy' : initialTab);
  const [filter, setFilter] = useState<'all' | 'tokenA' | 'tokenAR' | 'deposits' | 'paid' | 'refunds' | 'rewards' | 'withdrawals'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [amount, setAmount] = useState('50');
  const [phoneNumber, setPhoneNumber] = useState(defaultPhone);
  const [accountHolderName, setAccountHolderName] = useState(defaultHolderName);
  const [upiId, setUpiId] = useState('');
  const [busy, setBusy] = useState(false);

  // Withdrawal OTP Verification & Permanent Profile Lock state
  const [wdOtpChannel, setWdOtpChannel] = useState<'email' | 'phone'>(registeredEmail ? 'email' : 'phone');
  const [wdOtpCode, setWdOtpCode] = useState('');
  const [wdOtpSentTarget, setWdOtpSentTarget] = useState<string | null>(null);
  const [wdOtpBusy, setWdOtpBusy] = useState(false);
  const [wdOtpVerifiedSession, setWdOtpVerifiedSession] = useState(false);
  const [profileVerifiedState, setProfileVerifiedState] = useState(identityVerified);
  const [profileLockedState, setProfileLockedState] = useState(identityLocked);

  // Add Cash -> Buy A Tokens state
  const [addAmount, setAddAmount] = useState('100');
  const [addUtr, setAddUtr] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addSubmittedUtr, setAddSubmittedUtr] = useState<string | null>(null);

  const addAmountNum = Math.round(Number(addAmount) || 0);
  const addAmountRuleOk = addAmountNum >= 10 && addAmountNum <= 10000 && addAmountNum % 10 === 0;
  const qrTargetAmount = addAmountRuleOk
    ? addAmountNum
    : Math.min(10000, Math.max(10, Math.round((addAmountNum || 10) / 10) * 10));
  const cleanAddUtr = addUtr.replace(/\D/g, '').slice(0, 12);
  const realInrEnabled = isRealInrMovementEnabled();
  const utrIsExact12 = /^[0-9]{12}$/.test(cleanAddUtr);
  const canSlideAddCash = realInrEnabled && addAmountRuleOk && utrIsExact12;

  const submitAddCash = async (): Promise<boolean> => {
    if (!canSlideAddCash) {
      toast.error('Enter a multiple of ₹10 (₹10–₹10,000) and an exact 12-digit UPI UTR number.');
      return false;
    }
    setAddBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount_inr: addAmountNum,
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
      toast.success(`₹${addAmountNum} Add Cash submitted! Crediting A Tokens after review (under 10 mins).`);
      router.refresh();
      return true;
    } finally {
      setAddBusy(false);
    }
  };

  const filteredTx = transactions.filter((tx) => {
    if (filter === 'tokenA' && (tx.token_currency ?? 'A') !== 'A') return false;
    if (filter === 'tokenAR' && tx.token_currency !== 'AR') return false;
    if (filter === 'deposits' && !['deposit', 'add_cash_credited'].includes(tx.tx_type)) return false;
    if (filter === 'paid' && !['entry_fee_paid', 'match_entry', 'ar_entry_fee_spent'].includes(tx.tx_type)) return false;
    if (filter === 'refunds' && !['match_refund', 'withdrawal_refunded', 'withdrawal_reversal'].includes(tx.tx_type)) return false;
    if (filter === 'rewards' && !['win_reward_credited', 'welcome_bonus_credited', 'referral_ar_credited'].includes(tx.tx_type)) return false;
    if (
      filter === 'withdrawals' &&
      !['withdrawal_requested', 'withdrawal_reserve', 'withdrawal_completed', 'withdrawal_refunded', 'withdrawal_reversal'].includes(tx.tx_type)
    ) {
      return false;
    }
    const q = historySearch.trim().toLowerCase();
    if (q) {
      const hay = `${tx.note ?? ''} ${tx.tx_type} ${tx.reference_code ?? ''} ${tx.upi_id ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const exportWalletHistoryCsv = () => {
    const header = ['Date', 'Type', 'Currency', 'Direction', 'Amount', 'BalanceAfter', 'Status', 'Reference', 'Note'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredTx.map((tx) =>
      [
        tx.created_at,
        tx.tx_type,
        tx.token_currency ?? 'A',
        tx.direction,
        tx.amount,
        tx.balance_after,
        tx.status,
        tx.reference_code ?? tx.upi_id ?? '',
        tx.note ?? '',
      ]
        .map(esc)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `squad-war-wallet-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const numericAmount = Number(amount);
  const amountRuleOk = Number.isInteger(numericAmount) && numericAmount >= 50 && numericAmount % 50 === 0;

  const handleSendWithdrawOtp = async () => {
    setWdOtpBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/withdraw-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', channel: wdOtpChannel }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not send withdrawal OTP.');
        return;
      }
      setWdOtpSentTarget(data.targetMasked || (wdOtpChannel === 'email' ? registeredEmail : registeredPhone));
      toast.success(`6-digit OTP sent to ${data.targetMasked || wdOtpChannel}!`);
    } finally {
      setWdOtpBusy(false);
    }
  };

  const handleVerifyWithdrawOtp = async () => {
    const clean = wdOtpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      toast.error('Enter the 6-digit OTP sent to your registered Gmail/Phone.');
      return;
    }
    setWdOtpBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/withdraw-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', channel: wdOtpChannel, code: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Invalid or expired OTP.');
        return;
      }
      setWdOtpVerifiedSession(true);
      setProfileVerifiedState(true);
      setProfileLockedState(true);
      setWdOtpCode('');
      toast.success('OTP verified! Your profile is now Green Verified & permanently locked.');
      router.refresh();
    } finally {
      setWdOtpBusy(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wdOtpVerifiedSession) {
      toast.error('Verify the 6-digit OTP above before submitting withdrawal.');
      return;
    }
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
        if (data.code === 'WITHDRAW_OTP_REQUIRED') {
          setWdOtpVerifiedSession(false);
        }
        if (data.code === 'MFA_AAL2_REQUIRED') {
          router.push(`/mfa?mode=verify&next=/${locale}/dashboard/wallet`);
        }
        return;
      }
      setAmount('50');
      setWdOtpVerifiedSession(false);
      setWdOtpSentTarget(null);
      toast.success('Withdrawal request submitted! Tokens deduct once Admin confirms payout.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const showBuySection = sectionTab === 'all' || sectionTab === 'buy';
  const showHistorySection = sectionTab === 'all' || sectionTab === 'history';
  const showWithdrawSection = sectionTab === 'all' || sectionTab === 'withdraw';
  const showReferSection = sectionTab === 'all' || sectionTab === 'refer';

  return (
    <div className="space-y-6">
      {/* Clean Wallet Tabs — Essential Actions Only */}
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-[#080C18]/90 p-2 sm:flex-wrap sm:overflow-visible">
        {(
          [
            { id: 'buy', label: 'Add Money', icon: PlusCircle },
            { id: 'withdraw', label: 'Withdraw', icon: Send },
            { id: 'refer', label: 'Refer & Earn', icon: Gift },
            { id: 'history', label: `History (${transactions.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const active = sectionTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'border border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-orange-500/15 text-amber-200 shadow-sm'
                  : 'border border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <tab.icon className={`h-3.5 w-3.5 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Essential Token Balances Only (A Tokens & AR Tokens) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <motion.div
          whileHover={{ y: -2 }}
          className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-2xl p-5"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase text-amber-300">
            <span className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4" /> A Tokens
            </span>
            <Badge variant="success" className="text-[10px]">
              Withdrawable
            </Badge>
          </div>
          <p className="ax-booyah-text mt-3 font-display text-4xl font-black tabular-nums">
            {availableToWithdraw} A
          </p>
          <p className="mt-1 text-xs text-slate-300">
            Available &bull; Reserved: <strong className="text-amber-300">{pendingHold} A</strong>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => setSectionTab('buy')}>
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Add Money</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setSectionTab('withdraw')}>
              <Send className="h-3.5 w-3.5" />
              <span>Withdraw</span>
            </Button>
          </div>
        </motion.div>

        <motion.div whileHover={{ y: -2 }} className="ax-ff-frame rounded-2xl border-cyan-500/40 p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-cyan-300">
            <span className="flex items-center gap-1.5">
              <Gift className="h-4 w-4" /> AR Tokens
            </span>
            <Badge variant="purple" className="text-[10px]">
              Play &amp; Bonus
            </Badge>
          </div>
          <p className="mt-3 font-display text-4xl font-black text-cyan-300 tabular-nums">
            {wallet.ar_balance ?? 0} AR
          </p>
          <p className="mt-1 text-xs text-slate-300">
            Join matches with AR &rarr; convert wins into withdrawable <strong className="text-amber-300">A Tokens</strong>.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSectionTab('refer')}>
              <Gift className="h-3.5 w-3.5 text-amber-300" />
              <span>Refer &amp; Earn (+9 AR)</span>
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setSectionTab('history')}>
              <History className="h-3.5 w-3.5 text-cyan-300" />
              <span>History</span>
            </Button>
          </div>
        </motion.div>
      </div>

      {/* Add Money / Buy A Tokens (amarmgr229-2@okhdfcbank UPI QR + UTR + Slide to Confirm) */}
      {showBuySection && (
      <Card id="buy-tokens" className="ax-ff-frame ax-ff-ember-glow border-amber-400/45">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="warning" className="mb-1.5">
              <QrCode className="mr-1 h-3 w-3" /> ADD MONEY &bull; A TOKENS
            </Badge>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <PlusCircle className="h-5 w-5 text-emerald-400" />
              <span className="ax-booyah-text font-display uppercase">Add Money (1 ₹ = 1 A Token)</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Select token amount (₹10–₹10,000), scan the verified UPI QR (<strong className="text-amber-300">amarmgr229-2@okhdfcbank</strong>), enter your 12-digit UTR number, and <strong>Slide to Confirm</strong>.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="space-y-2">
              <Label>Quick Amount Select (Multiples of ₹10 &bull; Up to ₹10,000)</Label>
              <div className="flex flex-wrap gap-2">
                {TOPUP_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAddAmount(String(preset));
                      setAddSubmittedUtr(null);
                    }}
                    className={`cursor-pointer rounded-lg border px-3 py-1.5 font-mono text-xs font-bold transition ${
                      addAmountNum === preset
                        ? 'border-emerald-400 bg-emerald-400 text-slate-950 shadow-md'
                        : 'border-slate-700 bg-slate-950/80 text-slate-200 hover:border-emerald-400/50'
                    }`}
                  >
                    +₹{preset} ({preset} A)
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="add-cash-amount">Amount in ₹ (Multiple of 10) *</Label>
                <div className="flex gap-1.5">
                  <Input
                    id="add-cash-amount"
                    type="number"
                    min={10}
                    step={10}
                    max={10000}
                    value={addAmount}
                    onChange={(e) => {
                      setAddAmount(e.target.value);
                      setAddSubmittedUtr(null);
                    }}
                    required
                    placeholder="e.g. 100"
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const base = addAmountNum >= 1 ? addAmountNum : 10;
                      const next = Math.min(10000, Math.max(10, Math.round((base * 10) / 10) * 10));
                      setAddAmount(String(next));
                      setAddSubmittedUtr(null);
                    }}
                    className="h-10 shrink-0 border-amber-400/45 px-2.5 font-mono text-xs font-bold text-amber-300 hover:bg-amber-400/15"
                    title="Multiply amount by 10"
                  >
                    &times;10
                  </Button>
                </div>
                {addAmount.length > 0 && !addAmountRuleOk && (
                  <p className="text-[11px] text-amber-300">Enter a multiple of ₹10 (₹10, ₹20, ₹50, ₹100...)</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="add-cash-utr">
                  12-Digit UPI UTR / Reference Number ({cleanAddUtr.length}/12) *
                </Label>
                <Input
                  id="add-cash-utr"
                  inputMode="numeric"
                  maxLength={12}
                  value={addUtr}
                  onChange={(e) => setAddUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  required
                  placeholder="Exact 12-digit UTR (e.g. 432198765432)"
                  className="font-mono tracking-wider"
                />
                {addUtr.length > 0 && !utrIsExact12 && (
                  <p className="text-[11px] text-amber-300">Enter exact 12 digits ({12 - cleanAddUtr.length} remaining)</p>
                )}
              </div>
            </div>

            {addSubmittedUtr ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex items-start gap-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 p-4 text-xs text-emerald-100"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                <div>
                  <p className="font-bold text-emerald-200">
                    Payment Under Review (UTR: {addSubmittedUtr})
                  </p>
                  <p className="mt-1">
                    Our Email Payment Reader &amp; Admin Desk will confirm and credit your A Tokens within 10 minutes.
                  </p>
                </div>
              </motion.div>
            ) : (
              <SlideToConfirmButton
                label={`Slide to Add ₹${qrTargetAmount} A Tokens`}
                confirmedLabel="Submitting UTR for Verification..."
                disabled={!canSlideAddCash}
                disabledReason={
                  !realInrEnabled
                    ? 'Real ₹ deposits disabled until payment provider activation'
                    : !addAmountRuleOk
                      ? 'Enter a multiple of ₹10 (₹10–₹10,000)'
                      : 'Enter exact 12-digit UTR number to unlock slider'
                }
                busy={addBusy}
                onConfirm={submitAddCash}
              />
            )}

            {topups.length > 0 && (
              <div className="space-y-2 border-t border-slate-800/80 pt-3">
                <p className="font-mono text-[11px] font-bold uppercase text-slate-400">
                  Recent Add Cash Requests
                </p>
                <div className="space-y-2">
                  {topups.slice(0, 5).map((tp) => (
                    <div
                      key={tp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">+₹{tp.amount_inr} A Tokens</span>{' '}
                        <span className="font-mono text-amber-300">• UTR: {tp.utr_number}</span>
                        {tp.email_verified && (
                          <span className="ml-1.5 text-emerald-300">(Email Verified)</span>
                        )}
                      </div>
                      <Badge
                        variant={
                          tp.status === 'approved'
                            ? 'success'
                            : tp.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {tp.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-6">
            {/* Larger Dedicated Side Token Box */}
            <div className="ax-ff-frame rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#0D1322] via-[#090D18] to-[#120F1D] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                  <Wallet className="h-4 w-4 text-amber-400" /> Token Summary Box
                </span>
                <Badge variant="warning" className="font-mono text-[10px]">
                  LIVE PREVIEW
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-amber-400/30 bg-slate-950/75 p-3">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">Your A Tokens</p>
                  <p className="ax-booyah-text mt-1 font-display text-2xl font-black tabular-nums sm:text-3xl">
                    {availableToWithdraw} A
                  </p>
                </div>
                <div className="rounded-xl border border-cyan-400/30 bg-slate-950/75 p-3">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">Your AR Tokens</p>
                  <p className="mt-1 font-display text-2xl font-black text-cyan-300 tabular-nums sm:text-3xl">
                    {wallet.ar_balance ?? 0} AR
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-emerald-200">
                  Adding Now: <strong className="font-mono text-white">+{qrTargetAmount} A</strong>
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  After Approval: {availableToWithdraw + qrTargetAmount} A
                </span>
              </div>
            </div>

            <UpiPaymentQrCard
              amountInr={qrTargetAmount}
              note={`SquadWar Add ₹${qrTargetAmount}`}
            />
          </div>
        </CardContent>
      </Card>
      )}

      {/* Live Refer & Earn + Apply Referral Code Hub */}
      {showReferSection && <ReferralRewardsPanel initialReferralCode={referralCode} />}

      {/* Secure Withdrawal Request Card */}
      {showWithdrawSection && (
      <Card className="ax-ff-frame border-amber-500/30">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Send className="h-5 w-5 text-amber-400" />
              <span className="ax-booyah-text font-display uppercase">Request Token Withdrawal</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Only <strong className="text-emerald-300">A Tokens</strong> can be withdrawn (AR Tokens are play-only until converted via match wins). Minimum <strong className="text-amber-300">50 A Tokens</strong> in{' '}
              <strong className="text-amber-300">multiples of 50</strong> (50, 100, 150, 200...). Requested tokens are held in{' '}
              <strong className="text-cyan-300">Reserved Balance</strong> until payout confirmation.
            </CardDescription>
          </div>
          <img
            src={ARENAX_CHARACTERS.queen}
            alt="Vault Security"
            className="hidden h-12 w-12 rounded-xl border border-amber-400/60 bg-slate-950 object-cover sm:block"
          />
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Verification & Permanent Profile Lock Banner + Withdrawal OTP Gate */}
          <div
            className={`space-y-3 rounded-xl border p-4 text-xs ${
              wdOtpVerifiedSession || profileVerifiedState
                ? 'border-emerald-500/45 bg-emerald-950/20'
                : 'border-rose-500/45 bg-rose-950/20'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {wdOtpVerifiedSession || profileVerifiedState ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                )}
                <span className="font-bold text-white">
                  {wdOtpVerifiedSession
                    ? 'Withdrawal OTP Verified (Ready to Submit)'
                    : profileVerifiedState
                      ? 'Profile Verified & Fixed — Confirm Fresh 6-Digit OTP to Withdraw'
                      : 'Profile Unverified — Verify OTP Once (Locks Profile Permanently)'}
                </span>
              </div>
              <Badge variant={profileVerifiedState ? 'success' : 'danger'} className="gap-1">
                {profileVerifiedState ? (
                  <>
                    <Lock className="h-3 w-3" /> {profileLockedState ? 'Verified • Fixed' : 'Verified'}
                  </>
                ) : (
                  'Unverified'
                )}
              </Badge>
            </div>

            {!wdOtpVerifiedSession && (
              <div className="grid gap-3 pt-1 sm:grid-cols-12 sm:items-end">
                <div className="flex gap-2 sm:col-span-4">
                  <button
                    type="button"
                    disabled={!registeredEmail}
                    onClick={() => setWdOtpChannel('email')}
                    className={`flex-1 cursor-pointer rounded-lg border px-2.5 py-2 text-[11px] font-bold transition disabled:opacity-40 ${
                      wdOtpChannel === 'email'
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Mail className="mr-1 inline h-3.5 w-3.5" /> Gmail OTP
                  </button>
                  <button
                    type="button"
                    disabled={!registeredPhone}
                    onClick={() => setWdOtpChannel('phone')}
                    className={`flex-1 cursor-pointer rounded-lg border px-2.5 py-2 text-[11px] font-bold transition disabled:opacity-40 ${
                      wdOtpChannel === 'phone'
                        ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    <Phone className="mr-1 inline h-3.5 w-3.5" /> Phone OTP
                  </button>
                </div>

                <div className="sm:col-span-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleSendWithdrawOtp}
                    disabled={wdOtpBusy || (!registeredEmail && !registeredPhone)}
                    className="w-full"
                  >
                    {wdOtpSentTarget ? 'Resend OTP' : 'Send 6-Digit OTP'}
                  </Button>
                </div>

                <div className="flex gap-2 sm:col-span-5">
                  <Input
                    value={wdOtpCode}
                    onChange={(e) => setWdOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    className="font-mono tracking-[0.25em]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleVerifyWithdrawOtp}
                    disabled={wdOtpBusy || wdOtpCode.replace(/\D/g, '').length !== 6}
                  >
                    Verify &amp; Lock
                  </Button>
                </div>
              </div>
            )}

            {wdOtpSentTarget && !wdOtpVerifiedSession && (
              <p className="text-[11px] text-cyan-200">
                OTP dispatched to <strong>{wdOtpSentTarget}</strong>. Verifying permanently locks your profile details.
              </p>
            )}
          </div>

          <form onSubmit={handleWithdraw} className="space-y-4">
            <div className="space-y-2">
              <Label>Quick Select Amount (&ge; 50 &bull; Multiple of 50)</Label>
              <div className="flex flex-wrap gap-2">
                {WITHDRAW_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className={`cursor-pointer rounded-lg border px-3.5 py-1.5 font-mono text-xs font-bold transition ${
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
                  <p className="text-[11px] text-rose-400">Minimum 50 and divisible by 50 (50, 100, 150...)</p>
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
                  Phone Number *
                </Label>
                <Input
                  id="wd-phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/[^0-9+]/g, ''))}
                  required
                  placeholder="9876543210"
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
                <span>Protected by server-side balance verification &amp; 2-step admin confirmation.</span>
              </p>
              <Button
                type="submit"
                disabled={!realInrEnabled || !wdOtpVerifiedSession || busy || availableToWithdraw < 50 || !amountRuleOk}
                className="ax-ff-btn-gold border-0 px-6"
              >
                {!realInrEnabled
                  ? 'Withdrawals Disabled'
                  : !wdOtpVerifiedSession
                    ? 'Verify OTP Above First'
                    : busy
                      ? 'Submitting...'
                      : 'Request Withdrawal'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {/* Add Cash / Buy Token Requests History */}
      {showHistorySection && topups.length > 0 && (
        <Card className="ax-ff-frame border-emerald-500/25">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <IndianRupee className="h-5 w-5 text-emerald-400" />
              <span>Payment &amp; Add Cash History ({topups.length})</span>
            </CardTitle>
            <CardDescription>Verified UPI deposits linked to your A-Token ledger.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {topups.map((tp) => (
              <div
                key={tp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-3.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-white">
                    ₹{tp.amount_inr} &rarr; +{tp.amount_inr} A Tokens
                    {tp.order_code ? ` (${tp.order_code})` : ''}
                  </p>
                  <p className="font-mono text-xs text-slate-400">
                    UTR: {tp.utr_number} &bull; {formatDateTime(tp.created_at, locale)}
                  </p>
                </div>
                <Badge variant={tp.status === 'approved' ? 'success' : tp.status === 'rejected' ? 'danger' : 'warning'}>
                  {tp.status === 'approved' ? 'Successful' : tp.status === 'rejected' ? 'Rejected' : 'Pending'}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Withdrawal Requests Status (includes Cancel Reason + Optional Image) */}
      {showHistorySection && withdrawals.length > 0 && (
        <Card className="ax-ff-frame">
          <CardHeader>
            <CardTitle>My Withdrawal Requests ({withdrawals.length})</CardTitle>
            <CardDescription>
              Track pending approvals, confirmed payouts, or cancellation details from admins.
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

      {/* 30-Day Wallet History & Passbook Ledger */}
      {showHistorySection && (
      <Card id="wallet-history">
        <CardHeader className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5 text-amber-400" />
                <span>Wallet History &amp; 30-Day Token Ledger</span>
              </CardTitle>
              <CardDescription>Complete ledger of token purchases, match entries, wins, refunds, and withdrawals.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search UTR / Ref / Note"
                  className="h-8 w-44 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={filteredTx.length === 0}
                onClick={exportWalletHistoryCsv}
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All (30d)' },
                { id: 'tokenA', label: 'A Tokens' },
                { id: 'tokenAR', label: 'AR Tokens' },
                { id: 'deposits', label: 'Deposits' },
                { id: 'paid', label: 'Match Entries' },
                { id: 'refunds', label: 'Refunds' },
                { id: 'rewards', label: 'Rewards' },
                { id: 'withdrawals', label: 'Withdrawals' },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={filter === tab.id ? 'default' : 'outline'}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {filteredTx.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">No transactions in the last 30 days.</p>
          ) : (
            filteredTx.map((tx) => {
              const isCredit = tx.direction === 'credit';
              const isInfo = tx.direction === 'info';
              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-4"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        isCredit
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : isInfo
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {isCredit ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">{tx.note || tx.tx_type.replace(/_/g, ' ')}</p>
                      <p className="font-mono text-xs text-slate-400">
                        {formatDateTime(tx.created_at, locale)}
                        {tx.reference_code ? ` • Ref: ${tx.reference_code}` : ''}
                        {tx.upi_id ? ` • UPI: ${tx.upi_id}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <p
                      className={`font-display text-xl font-bold ${
                        isCredit ? 'text-emerald-300' : isInfo ? 'text-amber-300' : 'text-rose-300'
                      }`}
                    >
                      {isCredit
                        ? `+${tx.amount} ${tx.token_currency ?? 'A'}`
                        : isInfo
                          ? `${tx.amount} ${tx.token_currency ?? 'A'} Logged`
                          : `-${tx.amount} ${tx.token_currency ?? 'A'}`}
                    </p>
                    <div className="mt-1 flex items-center justify-end gap-2">
                      <Badge
                        variant={(tx.token_currency ?? 'A') === 'AR' ? 'purple' : 'warning'}
                        className="text-[10px]"
                      >
                        {tx.token_currency === 'AR' ? 'AR Play-Only' : 'A Token'}
                      </Badge>
                      <Badge
                        variant={
                          tx.status === 'failed' || tx.status === 'rejected'
                            ? 'danger'
                            : tx.status === 'pending'
                              ? 'warning'
                              : tx.status === 'refunded'
                                ? 'purple'
                                : 'success'
                        }
                        className="text-[10px]"
                      >
                        {tx.status === 'pending'
                          ? 'Pending'
                          : tx.status === 'failed'
                            ? 'Failed'
                            : tx.status === 'rejected'
                              ? 'Rejected'
                              : tx.status === 'refunded'
                                ? 'Refunded'
                                : 'Successful'}
                      </Badge>
                      <span className="text-xs text-slate-500">Bal: {tx.balance_after}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
      )}
    </div>
  );
}
