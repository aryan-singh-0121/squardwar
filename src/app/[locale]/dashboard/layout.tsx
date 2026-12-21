/**
 * File: src/app/[locale]/dashboard/layout.tsx
 * Purpose: Next.js App Router layout wrapper (Server) configuring shared providers and guards.
 * Exports: dynamic, metadata, DashboardLayout.
 * Key internal imports: @/features/auth/session, @/lib/supabase/server, @/lib/auth/mfa, @/lib/permissio...
 * Security: getAuthSessionContext.
 * Scope: Wraps descendant pages and nested layouts under /[locale]/dashboard.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import {
  computeDeterministic6DigitCode,
  getUserAdminControl,
  type UserAdminControlState,
} from '@/features/admin/user-controls';
import { DashboardChrome, DashboardStatusCard } from '@/components/dashboard/dashboard-chrome';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Player Dashboard',
  robots: { index: false, follow: false, nocache: true },
};

async function ResolvedDashboardStatusCard({
  displayUserId,
  isProfileVerified,
  userControlPromise,
}: {
  displayUserId: string;
  isProfileVerified: boolean;
  userControlPromise: Promise<UserAdminControlState>;
}) {
  const userControl = await userControlPromise;
  return (
    <DashboardStatusCard
      displayUserId={displayUserId}
      userCode={userControl.user_code}
      isProfileVerified={isProfileVerified}
      isFrozen={Boolean(userControl.is_frozen)}
      isPaused={Boolean(userControl.is_paused)}
      withdrawPaused={Boolean(userControl.withdraw_paused)}
    />
  );
}

export default async function DashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session, supabase] = await Promise.all([
    params,
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);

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
    redirect(`/${locale}/login`);
  }

  const userControlPromise = getUserAdminControl(session.user.id);
  const isAdminAccount = isAnyAdmin(session.roles) && !session.ffadminUsername;
  const isGoogleOAuth =
    session.user.app_metadata?.provider === 'google' ||
    Boolean(session.user.app_metadata?.providers?.includes('google')) ||
    (session.user.identities ?? []).some((i) => i.provider === 'google');

  // Skip GoTrue MFA HTTP calls completely when JWT is already AAL2 or non-admin Google OAuth.
  const needsMfaCheck =
    Boolean(supabase) &&
    session.user.aal !== 'aal2' &&
    (!isGoogleOAuth || isAdminAccount);

  if (needsMfaCheck && supabase) {
    const mfa = await getServerMfaState(supabase, isAdminAccount);
    if (mfa.requiresOtpVerification && (!isGoogleOAuth || isAdminAccount)) {
      redirect(`/${locale}/mfa?mode=verify&next=/${locale}`);
    }
  }

  const displayUserId = session.profile?.username || session.user.id.slice(0, 8);
  const isProfileVerified = Boolean(session.profile?.identity_verified);
  const fallbackUserCode = computeDeterministic6DigitCode(session.user.id);

  return (
    <DashboardChrome
      statusCard={
        <Suspense
          fallback={
            <DashboardStatusCard
              displayUserId={displayUserId}
              userCode={fallbackUserCode}
              isProfileVerified={isProfileVerified}
            />
          }
        >
          <ResolvedDashboardStatusCard
            displayUserId={displayUserId}
            isProfileVerified={isProfileVerified}
            userControlPromise={userControlPromise}
          />
        </Suspense>
      }
    >
      {children}
    </DashboardChrome>
  );
}
