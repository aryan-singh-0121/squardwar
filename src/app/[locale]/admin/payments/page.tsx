/**
 * File: src/app/[locale]/admin/payments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/payments.
 * Controls Features: 10,000-token admin reserve pool accounting, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminPaymentsPage.
 * Tables: wallet_topup_requests.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { SQUAD_WAR_UPI_ID } from '@/lib/utilities/upi';
import { getTreasuryStatus } from '@/features/wallet/treasury';
import { FinanceSubnav } from '@/components/admin/finance/finance-subnav';
import { UpiPaymentsPanel } from '@/components/admin/finance/upi-payments-panel';
import type { EnrichedTopup } from '@/components/admin/finance/types';

export const dynamic = 'force-dynamic';

export default async function AdminPaymentsPage({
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
      redirect(`/${locale}/mfa?mode=${ctx.enrollRequired ? 'enroll' : 'verify'}&next=/${locale}/admin/payments`);
    }
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [{ data: topups }, siteSettings, treasuryStatus] = await Promise.all([
    db
      ? db
          .from('wallet_topup_requests')
          .select(
            'id, user_id, order_code, amount_inr, utr_number, upi_id, status, email_verified, admin_note, created_at, profiles:profiles!wallet_topup_requests_user_id_fkey(username, game_nickname)'
          )
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    getPublishedSiteSettings(false),
    db ? getTreasuryStatus(db) : Promise.resolve(undefined),
  ]);

  const liveUpiId = siteSettings.contact_config?.merchantUpiId?.trim() || SQUAD_WAR_UPI_ID;

  return (
    <div className="space-y-5">
      <FinanceSubnav treasury={treasuryStatus} />
      <UpiPaymentsPanel
        topups={(topups ?? []) as unknown as EnrichedTopup[]}
        merchantUpiId={liveUpiId}
      />
    </div>
  );
}
