/**
 * File: src/app/[locale]/admin/payouts/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/payouts.
 * Controls Features: 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: UPI QR top-up / withdrawal processing & proof flow.
 * Exports: dynamic, AdminPayoutsPage.
 * Tables: withdrawal_requests, token_wallets.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getTreasuryStatus } from '@/features/wallet/treasury';
import { FinanceSubnav } from '@/components/admin/finance/finance-subnav';
import { WithdrawalsPanel } from '@/components/admin/finance/withdrawals-panel';
import type { EnrichedWithdrawal } from '@/components/admin/finance/types';

export const dynamic = 'force-dynamic';

export default async function AdminPayoutsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_wallet_payouts'),
  ]);

  if (!ctx.authorized) {
    if (ctx.mfaRequired) {
      redirect(`/${locale}/mfa?mode=${ctx.enrollRequired ? 'enroll' : 'verify'}&next=/${locale}/admin/payouts`);
    }
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [{ data: withdrawals }, { data: initialWallets }, treasuryStatus] = db
    ? await Promise.all([
        db
          .from('withdrawal_requests')
          .select(
            'id, user_id, amount, upi_id, account_holder_name, phone_number, status, rejection_reason, created_at, profiles:profiles!withdrawal_requests_user_id_fkey(username, game_nickname)'
          )
          .order('created_at', { ascending: false })
          .limit(60),
        db.from('token_wallets').select('user_id, balance').order('updated_at', { ascending: false }).limit(80),
        getTreasuryStatus(db),
      ])
    : [{ data: [] }, { data: [] }, undefined];

  const balanceMap: Record<string, number> = {};
  for (const w of initialWallets ?? []) {
    balanceMap[String(w.user_id)] = Number(w.balance ?? 0);
  }

  const missingUserIds = Array.from(
    new Set((withdrawals ?? []).map((w) => String(w.user_id)).filter((id) => id && balanceMap[id] === undefined))
  );

  if (db && missingUserIds.length > 0) {
    const { data: extraWallets } = await db
      .from('token_wallets')
      .select('user_id, balance')
      .in('user_id', missingUserIds);
    for (const w of extraWallets ?? []) {
      balanceMap[String(w.user_id)] = Number(w.balance ?? 0);
    }
  }

  return (
    <div className="space-y-5">
      <FinanceSubnav treasury={treasuryStatus} />
      <WithdrawalsPanel
        withdrawals={(withdrawals ?? []) as unknown as EnrichedWithdrawal[]}
        balanceMap={balanceMap}
      />
    </div>
  );
}
