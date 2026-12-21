/**
 * File: src/app/[locale]/dashboard/wallet/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/wallet.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardWalletPage.
 * Tables: token_wallets, withdrawal_requests, wallet_topup_requests, profiles | RPCs: claim_welcome_and_referral.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { signWalletLedgerReceipt } from '@/lib/utilities/token-security';
import { WalletLedgerClient } from '@/components/dashboard/wallet-ledger-client';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import type { TokenWallet, WalletTopupRequest, WithdrawalRequest } from '@/types/database';

export const dynamic = 'force-dynamic';

const VALID_WALLET_TABS = ['buy', 'withdraw', 'refer'] as const;
type WalletTab = (typeof VALID_WALLET_TABS)[number];

export default async function DashboardWalletPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [sp, session, supabase] = await Promise.all([
    searchParams,
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);
  const rawTab = sp.tab ?? 'buy';
  const initialTab: WalletTab = (VALID_WALLET_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as WalletTab)
    : 'buy';
  if (!session.user || !supabase) return null;

  const [
    { data: wallet },
    { data: withdrawals },
    { data: topups },
    { data: profile },
    siteSettings,
  ] =
    await Promise.all([
      supabase.from('token_wallets').select('*').eq('user_id', session.user.id).maybeSingle(),
      supabase
        .from('withdrawal_requests')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('wallet_topup_requests')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase.from('profiles').select('referral_code').eq('id', session.user.id).maybeSingle(),
      getPublishedSiteSettings(false),
    ]);

  // Only invoke welcome wallet claim RPC when the wallet row does not exist yet
  let claimedWallet: TokenWallet | null = null;
  if (!wallet) {
    const { data } = await supabase.rpc('claim_welcome_and_referral', { p_referral_code: null });
    claimedWallet = (data as TokenWallet | null) ?? null;
  }

  const resolvedWallet: TokenWallet =
    (wallet as TokenWallet | null) ??
    claimedWallet ?? {
      user_id: session.user.id,
      balance: 0,
      reserved_balance: 0,
      total_earned: 0,
      total_spent: 0,
      total_withdrawn: 0,
      total_paid_inr: 0,
      ar_balance: 0,
      ar_total_earned: 0,
      welcome_bonus_claimed: false,
      updated_at: new Date().toISOString(),
    };

  const typedWithdrawals = (withdrawals ?? []) as WithdrawalRequest[];
  const legacyPendingHold = typedWithdrawals
    .filter((w) => w.status === 'pending' || w.status === 'approved')
    .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

  const hasExplicitReserved = typeof resolvedWallet.reserved_balance === 'number';
  const pendingHold = hasExplicitReserved ? (resolvedWallet.reserved_balance ?? 0) : legacyPendingHold;
  const availableToWithdraw = hasExplicitReserved
    ? Math.max(0, resolvedWallet.balance)
    : Math.max(0, resolvedWallet.balance - legacyPendingHold);
  const integritySeal = signWalletLedgerReceipt({
    userId: session.user.id,
    balance: resolvedWallet.balance,
    totalEarned: resolvedWallet.total_earned,
    totalWithdrawn: resolvedWallet.total_withdrawn,
  });

  return (
    <WalletLedgerClient
      key={initialTab}
      initialTab={initialTab}
      wallet={resolvedWallet}
      availableToWithdraw={availableToWithdraw}
      pendingHold={pendingHold}
      integritySeal={integritySeal}
      withdrawals={typedWithdrawals}
      topups={(topups ?? []) as WalletTopupRequest[]}
      defaultPhone={session.user.phone ?? ''}
      defaultHolderName={session.profile?.full_name ?? ''}
      referralCode={profile?.referral_code ?? undefined}
      merchantUpiId={siteSettings.contact_config?.merchantUpiId?.trim() || SQUAD_WAR_UPI_ID}
    />
  );
}
