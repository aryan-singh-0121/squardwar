import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { getDaysAgoIso } from '@/lib/utilities/cn';
import { signWalletLedgerReceipt } from '@/lib/utilities/token-security';
import { WalletLedgerClient } from '@/components/dashboard/wallet-ledger-client';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import type { TokenTransaction, TokenWallet, WalletTopupRequest, WithdrawalRequest } from '@/types/database';

export const dynamic = 'force-dynamic';

const VALID_WALLET_TABS = ['all', 'buy', 'history', 'withdraw', 'refer'] as const;
type WalletTab = (typeof VALID_WALLET_TABS)[number];

export default async function DashboardWalletPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const rawTab = sp.tab ?? 'buy';
  const initialTab: WalletTab = (VALID_WALLET_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as WalletTab)
    : 'buy';

  const session = await getAuthSessionContext();
  const supabase = await createServerSupabaseClient();
  if (!session.user || !supabase) return null;

  const since30Days = getDaysAgoIso(30);

  const [
    { data: wallet },
    { data: transactions },
    { data: withdrawals },
    { data: topups },
    { data: profile },
    siteSettings,
  ] =
    await Promise.all([
      supabase.from('token_wallets').select('*').eq('user_id', session.user.id).maybeSingle(),
      supabase
        .from('token_transactions')
        .select('*')
        .eq('user_id', session.user.id)
        .gte('created_at', since30Days)
        .order('created_at', { ascending: false })
        .limit(100),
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
      transactions={(transactions ?? []) as TokenTransaction[]}
      withdrawals={typedWithdrawals}
      topups={(topups ?? []) as WalletTopupRequest[]}
      defaultPhone={session.user.phone ?? ''}
      defaultHolderName={session.profile?.full_name ?? ''}
      referralCode={profile?.referral_code ?? undefined}
      identityVerified={Boolean(session.profile?.identity_verified)}
      identityLocked={Boolean(session.profile?.identity_locked)}
      registeredEmail={
        session.user.email && !/@users\.squadwar\.local$/i.test(session.user.email)
          ? session.user.email
          : ''
      }
      registeredPhone={session.user.phone ?? ''}
      merchantUpiId={siteSettings.contact_config?.merchantUpiId?.trim() || SQUAD_WAR_UPI_ID}
    />
  );
}
