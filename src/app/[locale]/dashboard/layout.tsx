import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { Badge } from '@/components/ui/badge';
import { ShieldAlert, ShieldCheck } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Player Dashboard',
  robots: { index: false, follow: false, nocache: true },
};

export default async function DashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getAuthSessionContext();

  if (!session.configured) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Supabase Not Configured</h1>
        <p className="mt-2 text-sm text-slate-400">
          Add your Supabase credentials in <code>.env.local</code> to access the Player Dashboard.
        </p>
      </div>
    );
  }

  if (!session.user) {
    redirect(`/${locale}/login?next=/${locale}/dashboard`);
  }

  const supabase = await createServerSupabaseClient();
  if (supabase) {
    const isAdminAccount = isAnyAdmin(session.roles) && !session.ffadminUsername;
    const mfa = await getServerMfaState(supabase, isAdminAccount);
    if (mfa.requiresOtpVerification) {
      redirect(`/${locale}/mfa?mode=verify&next=/${locale}/dashboard`);
    }
  }

  const userControl = await getUserAdminControl(session.user.id);
  const displayUserId = session.profile?.username || session.user.id.slice(0, 8);
  const isProfileVerified = Boolean(session.profile?.identity_verified);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="ax-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm">
          <span className="font-mono text-slate-300">
            User ID: <strong className="text-white">@{displayUserId}</strong>
          </span>
          <span className="font-mono text-slate-300">
            Account ID: <strong className="text-amber-300">#{userControl.user_code}</strong>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isProfileVerified ? (
            <Badge variant="success" className="gap-1 border-emerald-400/50 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified • Locked
            </Badge>
          ) : (
            <Badge variant="danger" className="gap-1 border-rose-500/50 bg-rose-500/15 text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Unverified Profile
            </Badge>
          )}
          {userControl.is_frozen && <Badge variant="danger">Account Frozen</Badge>}
          {userControl.is_paused && <Badge variant="warning">Paused</Badge>}
          {userControl.withdraw_paused && <Badge variant="warning">Withdraw Paused</Badge>}
        </div>
      </div>

      <div className="min-w-0 space-y-6">{children}</div>
    </div>
  );
}
