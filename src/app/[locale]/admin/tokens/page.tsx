/**
 * File: src/app/[locale]/admin/tokens/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/tokens.
 * Controls Features: 10,000-token admin reserve pool accounting, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminTokensPage.
 * Tables: profiles, tournaments, registrations.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getTreasuryStatus } from '@/features/wallet/treasury';
import { FinanceSubnav } from '@/components/admin/finance/finance-subnav';
import { AdminTokenPoolOverview } from '@/components/admin/finance/admin-token-pool-overview';
import { TokenAdjustPanel } from '@/components/admin/finance/token-adjust-panel';
import type {
  MatchEntrySummary,
  SimplePlayerOption,
  SimpleTournamentOption,
} from '@/components/admin/finance/types';

export const dynamic = 'force-dynamic';

export default async function AdminTokensPage({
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
      redirect(`/${locale}/mfa?mode=${ctx.enrollRequired ? 'enroll' : 'verify'}&next=/${locale}/admin/tokens`);
    }
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [{ data: players }, { data: tournaments }, { data: matchEntries }, treasuryStatus] = db
    ? await Promise.all([
        db
          .from('profiles')
          .select('id, username, game_nickname')
          .eq('account_status', 'active')
          .order('created_at', { ascending: false })
          .limit(80),
        db
          .from('tournaments')
          .select('id, title_en, winning_prize_tokens')
          .order('created_at', { ascending: false })
          .limit(30),
        db
          .from('registrations')
          .select(
            'id, tournament_id, status, payment_status, payment_amount, payment_reference, submitted_ff_ign, submitted_at, tournaments(title_en)'
          )
          .gt('payment_amount', 0)
          .order('submitted_at', { ascending: false })
          .limit(30),
        getTreasuryStatus(db),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, undefined];

  return (
    <div className="space-y-5">
      <FinanceSubnav treasury={treasuryStatus} />
      <AdminTokenPoolOverview treasuryStatus={treasuryStatus} />
      <TokenAdjustPanel
        players={(players ?? []) as SimplePlayerOption[]}
        tournaments={(tournaments ?? []) as SimpleTournamentOption[]}
        matchEntries={(matchEntries ?? []) as unknown as MatchEntrySummary[]}
      />
    </div>
  );
}
