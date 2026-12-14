'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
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
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { ReferralRewardsPanel } from '@/components/dashboard/referral-rewards-panel';
import {
  isManualArTopupRequestEnabled,
  isWithdrawalRequestEnabled,
} from '@/lib/utilities/payment-policy';
import { readClientCookie, writeClientCookie } from '@/lib/utilities/client-cookies';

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
  merchantUpiId = SQUAD_WAR_UPI_ID,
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
  merchantUpiId?: string;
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
  const [wdOtpEmailInput, setWdOtpEmailInput] = useState(registeredEmail);
  const [wdOtpPhoneInput, setWdOtpPhoneInput] = useState(registeredPhone || defaultPhone);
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
  const cookiesHydratedRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const hasQueryTab =
        typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('tab'));
      if (!hasQueryTab) {
        const savedTab = readClientCookie('ax_wallet_tab');
        if (savedTab === 'buy' || savedTab === 'withdraw' || savedTab === 'refer' || savedTab === 'history') {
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
    if (sectionTab !== 'all') writeClientCookie('ax_wallet_tab', sectionTab, 30);
    if (addAmount) writeClientCookie('ax_topup_amount', addAmount, 30);
    if (upiId.trim()) writeClientCookie('ax_wd_upi', upiId.trim(), 30);
    if (accountHolderName.trim()) writeClientCookie('ax_wd_holder', accountHolderName.trim(), 30);
    if (phoneNumber.trim()) writeClientCookie('ax_wd_phone', phoneNumber.trim(), 30);
  }, [sectionTab, addAmount, upiId, accountHolderName, phoneNumber]);

  const addAmountNum = Math.round(Number(addAmount) || 0);
  const addAmountRuleOk = Number.isInteger(addAmountNum) && addAmountNum >= 10 && addAmountNum <= 10000;
  const qrTargetAmount = Math.min(10000, Math.max(10, addAmountNum || 100));
  const cleanAddUtr = addUtr.replace(/\D/g, '').slice(0, 12);
  const withdrawalEnabled = isWithdrawalRequestEnabled();
  const manualTopupEnabled = isManualArTopupRequestEnabled();
  const utrIsExact12 = /^[0-9]{12}$/.test(cleanAddUtr);
  const canSlideAddCash = manualTopupEnabled && addAmountRuleOk && utrIsExact12;

  const submitAddCash = async (): Promise<boolean> => {
    if (!canSlideAddCash) {
      toast.error('Enter an amount (₹10–₹10,000) and an exact 12-digit UPI UTR number.');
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
      toast.success(`₹${addAmountNum} payment submitted! +${addAmountNum} AR Tokens credit after Admin approval.`);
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

  const activeOtpEmail = (registeredEmail || wdOtpEmailInput).trim();
  const activeOtpPhone = (registeredPhone || wdOtpPhoneInput || phoneNumber).trim();

  const handleSendWithdrawOtp = async () => {
    if (wdOtpChannel === 'email' && !activeOtpEmail) {
      toast.error('Enter your Gmail address to receive the 6-digit OTP.');
      return;
    }
    if (wdOtpChannel === 'phone' && !activeOtpPhone) {
      toast.error('Enter your 10-digit phone number (+91) to receive the SMS OTP.');
      return;
    }
    setWdOtpBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/withdraw-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          channel: wdOtpChannel,
          ...(wdOtpChannel === 'email' ? { email: activeOtpEmail } : { phoneNumber: activeOtpPhone }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not send withdrawal OTP.');
        return;
      }
      setWdOtpSentTarget(data.targetMasked || (wdOtpChannel === 'email' ? activeOtpEmail : activeOtpPhone));
      toast.success(`6-digit OTP sent to ${data.targetMasked || wdOtpChannel}!`);
    } finally {
      setWdOtpBusy(false);
    }
  };

  const handleVerifyWithdrawOtp = async () => {
    const clean = wdOtpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      toast.error('Enter the 6-digit OTP sent to your Gmail/Phone.');
      return;
    }
    setWdOtpBusy(true);
    try {
      const res = await fetch('/api/v1/wallet/withdraw-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          channel: wdOtpChannel,
          code: clean,
          ...(wdOtpChannel === 'email' ? { email: activeOtpEmail } : { phoneNumber: activeOtpPhone }),
        }),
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
        <div className="relative overflow-hidden rounded-2xl border border-amber-500/35 bg-[#0D1322] p-5">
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
        </div>

        <div className="ax-ff-frame rounded-2xl border-cyan-500/40 p-5 transition-transform hover:-translate-y-0.5">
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
            Play matches &rarr; win <strong className="text-amber-300">A Tokens</strong>.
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
        </div>
      </div>

      {/* Add Money / Buy AR Tokens (Admin-Configured UPI QR + 12-digit UTR + Confirm) */}
      {showBuySection && (
      <Card id="buy-tokens" className="border-slate-700/80 bg-[#0D1322]">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <PlusCircle className="h-5 w-5 text-emerald-400" />
              <span className="font-display uppercase text-white">Add Money (₹1 = 1 AR Token)</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Enter ₹ amount &rarr; Pay generated QR &rarr; Enter 12-digit UTR &rarr; Confirm. Play matches to win withdrawable A Tokens.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="space-y-2">
              <Label>Quick Select (₹10–₹10,000)</Label>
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
                    +₹{preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="add-cash-amount">Amount in ₹ (₹10–₹10,000) *</Label>
                <Input
                  id="add-cash-amount"
                  type="number"
                  min={10}
                  step={1}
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
                {addAmount.length > 0 && !addAmountRuleOk && (
                  <p className="text-[11px] text-amber-300">Enter whole rupees between ₹10 and ₹10,000.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="add-cash-utr">
                  12-Digit UTR ({cleanAddUtr.length}/12) *
                </Label>
                <Input
                  id="add-cash-utr"
                  inputMode="numeric"
                  maxLength={12}
                  value={addUtr}
                  onChange={(e) => setAddUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  required
                  placeholder="Exact 12-digit UTR"
                  className="font-mono tracking-wider"
                />
                {addUtr.length > 0 && !utrIsExact12 && (
                  <p className="text-[11px] text-amber-300">{12 - cleanAddUtr.length} digits left</p>
                )}
              </div>
            </div>

            {addSubmittedUtr ? (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-xs text-emerald-100">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
                <div>
                  <p className="font-bold text-emerald-200">
                    Payment Request Sent (UTR: {addSubmittedUtr})
                  </p>
                  <p className="mt-1">
                    Sent to Admin Payments. AR Tokens credit to your wallet once approved — play matches to convert wins into A Tokens.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  type="button"
                  disabled={!canSlideAddCash || addBusy}
                  onClick={() => void submitAddCash()}
                  className="min-h-12 w-full rounded-xl bg-amber-500 text-sm font-bold text-slate-950 transition hover:bg-amber-400 active:scale-[0.99] disabled:bg-slate-800 disabled:text-slate-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {addBusy
                      ? 'Sending Payment Request...'
                      : `Confirm & Send ₹${qrTargetAmount} (+${qrTargetAmount} AR)`}
                  </span>
                </Button>
                {!canSlideAddCash && (
                  <p className="text-[11px] text-slate-400">
                    {!manualTopupEnabled
                      ? 'Add Money requests are currently paused.'
                      : !addAmountRuleOk
                        ? 'Enter any whole amount between ₹10 and ₹10,000.'
                        : 'Enter your exact 12-digit UPI UTR / Reference number above to send request for Admin verification.'}
                  </p>
                )}
              </div>
            )}

            {topups.length > 0 && (
              <div className="space-y-2 border-t border-slate-800/80 pt-3">
                <p className="font-mono text-[11px] font-bold uppercase text-slate-400">
                  Recent Add Money Requests
                </p>
                <div className="space-y-2">
                  {topups.slice(0, 5).map((tp) => (
                    <div
                      key={tp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">+₹{tp.amount_inr} ({tp.amount_inr} AR Tokens)</span>{' '}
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

          <div className="lg:col-span-6">
            <UpiPaymentQrCard
              amountInr={qrTargetAmount}
              upiId={merchantUpiId}
              note={`SquadWar Add ${qrTargetAmount} AR`}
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
              <span className="ax-booyah-text font-display uppercase">Withdraw A Tokens</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Min <strong className="text-amber-300">50 A</strong> (multiples of 50). Held in{' '}
              <strong className="text-cyan-300">Reserved</strong> until paid.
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
              <div className="space-y-2.5 pt-1">
                <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="flex gap-2 sm:col-span-4">
                    <button
                      type="button"
                      onClick={() => {
                        setWdOtpChannel('email');
                        setWdOtpSentTarget(null);
                      }}
                      className={`flex-1 cursor-pointer rounded-lg border px-2.5 py-2 text-[11px] font-bold transition ${
                        wdOtpChannel === 'email'
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-700 bg-slate-950 text-slate-300'
                      }`}
                    >
                      <Mail className="mr-1 inline h-3.5 w-3.5" /> Gmail OTP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWdOtpChannel('phone');
                        setWdOtpSentTarget(null);
                      }}
                      className={`flex-1 cursor-pointer rounded-lg border px-2.5 py-2 text-[11px] font-bold transition ${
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
                      disabled={
                        wdOtpBusy ||
                        (wdOtpChannel === 'email' ? !activeOtpEmail : !activeOtpPhone)
                      }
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

                {wdOtpChannel === 'email' && !registeredEmail && (
                  <Input
                    type="email"
                    value={wdOtpEmailInput}
                    onChange={(e) => setWdOtpEmailInput(e.target.value)}
                    placeholder="Enter your Gmail address for OTP (e.g. player@gmail.com)"
                    className="h-9 text-xs"
                  />
                )}
                {wdOtpChannel === 'phone' && !registeredPhone && (
                  <Input
                    type="tel"
                    value={wdOtpPhoneInput}
                    onChange={(e) => setWdOtpPhoneInput(e.target.value.replace(/[^0-9+]/g, ''))}
                    placeholder="Enter 10-digit Phone Number (+919876543210)"
                    className="h-9 font-mono text-xs"
                  />
                )}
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
                <span>OTP &amp; admin verified payout.</span>
              </p>
              <Button
                type="submit"
                disabled={!withdrawalEnabled || !wdOtpVerifiedSession || busy || availableToWithdraw < 50 || !amountRuleOk}
                className="ax-ff-btn-gold border-0 px-6"
              >
                {!withdrawalEnabled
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
              <span>Add Money Requests ({topups.length})</span>
            </CardTitle>
            <CardDescription>UPI deposit status.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {topups.map((tp) => (
              <div
                key={tp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-3.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-white">
                    ₹{tp.amount_inr} &rarr; +{tp.amount_inr} AR Tokens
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
            <CardTitle>Withdrawals ({withdrawals.length})</CardTitle>
            <CardDescription>
              Payout status &amp; admin notes.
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
                <span>Wallet History (30d)</span>
              </CardTitle>
              <CardDescription>Purchases, entries, wins, refunds &amp; payouts.</CardDescription>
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
