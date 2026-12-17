import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { DashboardChrome } from '@/components/dashboard/dashboard-chrome';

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
    const isGoogleOAuth =
      session.user.app_metadata?.provider === 'google' ||
      (session.user.identities ?? []).some((i) => i.provider === 'google');
    const mfa = await getServerMfaState(supabase, isAdminAccount);
    if (mfa.requiresOtpVerification && (!isGoogleOAuth || isAdminAccount)) {
      redirect(`/${locale}/mfa?mode=verify&next=/${locale}/dashboard`);
    }
  }

  const userControl = await getUserAdminControl(session.user.id);
  const displayUserId = session.profile?.username || session.user.id.slice(0, 8);
  const isProfileVerified = Boolean(session.profile?.identity_verified);

  return (
    <DashboardChrome
      displayUserId={displayUserId}
      userCode={userControl.user_code}
      isProfileVerified={isProfileVerified}
      isFrozen={Boolean(userControl.is_frozen)}
      isPaused={Boolean(userControl.is_paused)}
      withdrawPaused={Boolean(userControl.withdraw_paused)}
    >
      {children}
    </DashboardChrome>
  );
}
