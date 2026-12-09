import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { getAuthSessionContext } from '@/features/auth/session';
import { getSupabaseServiceConfig } from '@/lib/supabase/env';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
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
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:px-8">
      <AdminSplashIntro />
      <aside className="w-full shrink-0 lg:w-72">
        <div className="ax-glass-card rounded-2xl p-4 space-y-4 lg:sticky lg:top-20">
          <div className="border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldCheck className="h-5 w-5" />
              <span className="font-display text-lg font-bold text-white">{t('title')}</span>
            </div>
            {session.ffadminUsername && (
              <p className="mt-1 text-xs font-semibold text-cyan-300">
                Operator: {session.ffadminUsername}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              {session.roles.map((role) => (
                <Badge key={role} variant="purple">
                  {role}
                </Badge>
              ))}
            </div>
          </div>

          <AdminSidebarNav />

          {session.ffadminUsername && (
            <div className="border-t border-slate-800 pt-3">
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
