import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getTreasuryStatus } from '@/features/wallet/treasury';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { AdminTokenPayoutsManager } from '@/components/admin/token-payouts-manager';
import type { TokenTransaction, TokenWallet, Tournament, WalletAuditLog } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminPaymentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
  if (!ctx.authorized) redirect(`/${locale}/admin?restricted=staff`);
  const db = createServiceRoleSupabaseClient() ?? ctx.client;

  const [
    { data: players },
    { data: tournaments },
    { data: withdrawals },
    { data: topups },
    { data: wallets },
    { data: recentTransactions },
    { data: auditLogs },
    { data: matchEntries },
  ] = db
    ? await Promise.all([
        db.from('profiles').select('id, username, game_nickname').eq('account_status', 'active').limit(200),
        db.from('tournaments').select('*').order('created_at', { ascending: false }),
        db
          .from('withdrawal_requests')
          .select('*, profiles:profiles!withdrawal_requests_user_id_fkey(username, game_nickname)')
          .order('created_at', { ascending: false })
          .limit(100),
        db
          .from('wallet_topup_requests')
          .select('*, profiles:profiles!wallet_topup_requests_user_id_fkey(username, game_nickname)')
          .order('created_at', { ascending: false })
          .limit(100),
        db
          .from('token_wallets')
          .select('user_id, balance, reserved_balance, total_earned, total_spent, total_withdrawn, total_paid_inr, ar_balance, ar_total_earned, updated_at')
          .limit(300),
        db.from('token_transactions').select('*').order('created_at', { ascending: false }).limit(80),
        db.from('wallet_audit_logs').select('*').order('created_at', { ascending: false }).limit(60),
        db
          .from('registrations')
          .select('id, tournament_id, status, payment_status, payment_amount, payment_reference, submitted_ff_ign, submitted_at, tournaments(title_en)')
          .gt('payment_amount', 0)
          .order('submitted_at', { ascending: false })
          .limit(60),
      ])
    : [
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
        { data: [] },
      ];

  const balanceMap: Record<string, number> = {};
  (wallets ?? []).forEach((w) => {
    balanceMap[w.user_id] = w.balance;
  });

  const [treasuryStatus, siteSettings] = await Promise.all([
    getTreasuryStatus(db),
    getPublishedSiteSettings(false),
  ]);
  const liveUpiId = siteSettings.contact_config?.merchantUpiId?.trim() || SQUAD_WAR_UPI_ID;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-amber-500/30 bg-slate-950/80 p-5">
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
          Payments, UPI Collection &amp; Auto-Verification Center
        </h1>
        <p className="mt-1 text-xs text-slate-300 sm:text-sm">
          Merchant UPI: <strong className="text-amber-300">{liveUpiId}</strong> • Bank Alert Gmail:{' '}
          <strong className="text-cyan-300">amarmgr229@gmail.com</strong> • Manage UPI AR-Token top-ups, match entry UTR verification, and webhook testing.
        </p>
      </div>

      <AdminTokenPayoutsManager
        players={players ?? []}
        tournaments={(tournaments ?? []) as Tournament[]}
        withdrawals={(withdrawals ?? []) as never[]}
        topups={(topups ?? []) as never[]}
        balanceMap={balanceMap}
        wallets={(wallets ?? []) as TokenWallet[]}
        transactions={(recentTransactions ?? []) as TokenTransaction[]}
        auditLogs={(auditLogs ?? []) as WalletAuditLog[]}
        matchEntries={(matchEntries ?? []) as never[]}
        treasuryStatus={treasuryStatus}
        merchantUpiId={liveUpiId}
        defaultSection="upi"
      />
    </div>
  );
}
