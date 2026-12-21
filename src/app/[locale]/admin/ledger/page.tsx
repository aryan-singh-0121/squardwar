/**
 * File: src/app/[locale]/admin/ledger/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/ledger.
 * Controls Features: 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminLedgerPage.
 * Tables: token_wallets, token_transactions, wallet_audit_logs, profiles.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getTreasuryStatus } from '@/features/wallet/treasury';
import { FinanceSubnav } from '@/components/admin/finance/finance-subnav';
import { TreasuryLedgerPanel } from '@/components/admin/finance/treasury-ledger-panel';
import type { SimplePlayerOption } from '@/components/admin/finance/types';
import type { TokenTransaction, TokenWallet, WalletAuditLog } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminLedgerPage({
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
      redirect(`/${locale}/mfa?mode=${ctx.enrollRequired ? 'enroll' : 'verify'}&next=/${locale}/admin/ledger`);
    }
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [{ data: wallets }, { data: transactions }, { data: auditLogs }, { data: initialPlayers }, treasuryStatus] = db
    ? await Promise.all([
        db
          .from('token_wallets')
          .select(
            'user_id, balance, reserved_balance, total_earned, total_spent, total_withdrawn, total_paid_inr, ar_balance, ar_total_earned, updated_at'
          )
          .order('updated_at', { ascending: false })
          .limit(80),
        db
          .from('token_transactions')
          .select('id, user_id, tx_type, direction, token_currency, amount, balance_after, status, reference_code, note, created_at')
          .order('created_at', { ascending: false })
          .limit(60),
        db
          .from('wallet_audit_logs')
          .select('id, user_id, action, token_currency, amount, balance_before, balance_after, reason, created_at')
          .order('created_at', { ascending: false })
          .limit(40),
        db
          .from('profiles')
          .select('id, username, game_nickname')
          .order('created_at', { ascending: false })
          .limit(80),
        getTreasuryStatus(db),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, undefined];

  const seenPlayerIds = new Set((initialPlayers ?? []).map((p) => String(p.id)));
  const missingIds = Array.from(
    new Set([
      ...(wallets ?? []).map((w) => String(w.user_id)),
      ...(transactions ?? []).map((tx) => String(tx.user_id)),
    ])
  ).filter((id) => id && !seenPlayerIds.has(id));

  const { data: extraPlayers } =
    db && missingIds.length > 0
      ? await db.from('profiles').select('id, username, game_nickname').in('id', missingIds)
      : { data: [] };

  const players = [...(initialPlayers ?? []), ...(extraPlayers ?? [])];

  return (
    <div className="space-y-5">
      <FinanceSubnav treasury={treasuryStatus} />
      <TreasuryLedgerPanel
        players={(players ?? []) as SimplePlayerOption[]}
        wallets={(wallets ?? []) as TokenWallet[]}
        transactions={(transactions ?? []) as TokenTransaction[]}
        auditLogs={(auditLogs ?? []) as WalletAuditLog[]}
        treasuryStatus={treasuryStatus}
      />
    </div>
  );
}
