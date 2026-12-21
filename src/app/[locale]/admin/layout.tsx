/**
 * File: src/app/[locale]/admin/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale]/admin.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, metadata, AdminLayout.
 * Dependencies: next, react, next/headers, next-intl/server, next/navigation (+10 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { getAuthSessionContext } from '@/features/auth/session';
import { getSupabaseServiceConfig } from '@/lib/supabase/env';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin, isStaffAllowedAdminPath } from '@/lib/permissions/roles';
import { Badge } from '@/components/ui/badge';
import { FfadminLogoutButton } from '@/components/admin/ffadmin-logout-button';
import { AdminSidebarNav } from '@/components/admin/admin-sidebar-nav';
import { AdminSplashIntro } from '@/components/admin/admin-splash-intro';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin Console',
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getAuthSessionContext();
  const serviceConfig = getSupabaseServiceConfig();

  if (!isAnyAdmin(session.roles)) {
    redirect(`/${locale}/ffadmin`);
  }

  const isSuperAdmin = session.roles.includes('super_admin');
  const isStaffOnly = !isSuperAdmin && session.roles.includes('staff_admin');

  if (isStaffOnly) {
    const headerStore = await headers();
    const rawPathname = headerStore.get('x-ax-pathname') ?? '';
    const adminMatch = rawPathname.match(/^\/(?:en|hi)\/admin(.*)$/);
    const adminSubPath = adminMatch?.[1] ?? '';
    if (adminSubPath && !isStaffAllowedAdminPath(adminSubPath)) {
      redirect(`/${locale}/admin?restricted=staff`);
    }
  }

  // Enforce compulsory Google Authenticator TOTP MFA (AAL2) for Supabase-authenticated admin accounts
  if (session.user && !session.ffadminUsername) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const mfa = await getServerMfaState(supabase, true);
      if (mfa.requiresAdminEnrollment) {
        redirect(`/${locale}/mfa?mode=enroll&required=1&next=/${locale}/admin`);
      }
      if (mfa.requiresOtpVerification) {
        redirect(`/${locale}/mfa?mode=verify&required=1&next=/${locale}/admin`);
      }
    }
  }

  const t = await getTranslations('admin');

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8">
      <AdminSplashIntro />
      <aside className="w-full shrink-0 lg:w-64">
        <div className="ax-glass-card rounded-2xl border border-slate-800/90 p-3.5 space-y-4 lg:sticky lg:top-20">
          <div className="border-b border-slate-800/80 pb-3.5 px-1">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <span className="font-display text-base font-bold text-white">{t('title')}</span>
            </div>
            {session.ffadminUsername && (
              <div className="mt-1.5 space-y-0.5">
                <p className="text-xs font-semibold text-cyan-300">
                  Operator: {session.ffadminUsername}
                </p>
                {session.staffFixedEmail && (
                  <p className="truncate font-mono text-[10px] text-slate-400">
                    {session.staffFixedEmail}
                  </p>
                )}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              {session.roles.map((role) => (
                <Badge key={role} variant={role === 'staff_admin' ? 'default' : 'purple'}>
                  {role === 'staff_admin' ? 'Staff Match Ops' : role}
                </Badge>
              ))}
            </div>
          </div>

          <AdminSidebarNav isSuperAdmin={isSuperAdmin} />

          {session.ffadminUsername && (
            <div className="border-t border-slate-800/80 pt-3">
              <FfadminLogoutButton />
            </div>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1 space-y-6">
        {!session.configured && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Supabase database credentials are not configured in <code>.env.local</code> yet. You can explore all Admin panels and CMS Studio UI; connect Supabase to persist tournaments, matches, and payouts.
            </span>
          </div>
        )}
        {session.configured && session.ffadminUsername && !serviceConfig.configured && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <code>SUPABASE_SERVICE_ROLE_KEY</code> is not set in <code>.env.local</code> yet. FF Admin vault sessions need the service-role secret key to bypass RLS for admin writes, wallet approvals, and room credentials.
            </span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
