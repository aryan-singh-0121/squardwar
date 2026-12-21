/**
 * File: src/app/[locale]/admin/registrations/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/registrations.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminRegistrationsPage.
 * Tables: registrations, email_payment_logs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { AdminRegistrationManager } from '@/components/admin/registration-manager';

export const dynamic = 'force-dynamic';

export default async function AdminRegistrationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx, session] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_registrations'),
    getAuthSessionContext(),
  ]);
  if (!ctx.authorized) redirect(`/${locale}/admin`);
  const isSuperAdmin = session.roles.includes('super_admin');
  const supabase = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());
  const [{ data }, { data: emailLogs }] = supabase
    ? await Promise.all([
        supabase
          .from('registrations')
          .select(
            'id, status, submitted_at, rejection_reason, payment_status, payment_amount, payment_reference, payment_proof_path, submitted_ff_ign, submitted_ff_uid, payment_email_verified, bot_check_status, tournaments(title_en), teams(id, team_name, team_tag, team_members(id, role, freefire_uid_snapshot, game_nickname_snapshot, profiles(created_at)))'
          )
          .order('submitted_at', { ascending: false })
          .limit(60),
        isSuperAdmin
          ? supabase
              .from('email_payment_logs')
              .select('id, sender_email, subject, parsed_amount, parsed_utr, match_status, created_at')
              .order('created_at', { ascending: false })
              .limit(15)
          : Promise.resolve({ data: [] }),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <AdminRegistrationManager
      registrations={(data ?? []) as never[]}
      emailLogs={(emailLogs ?? []) as never[]}
    />
  );
}
