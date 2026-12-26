/**
 * File: src/app/[locale]/dashboard/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale]/dashboard.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles.
 * Key UI Sections: Supabase Not Configured.
 * Exports: dynamic, metadata, DashboardLayout.
 * Dependencies: next, react, next/navigation, @/features/auth/session, @/lib/supabase/server (+4 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
    (session.user.identities ?? []).some((i) => i.provider === 'google') ||
    (session.user.amrMethods ?? []).includes('oauth');

  // Skip GoTrue MFA / OTP prompts completely for Google OAuth sessions and AAL2 sessions on Player Dashboard.
  const needsMfaCheck =
    Boolean(supabase) &&
    session.user.aal !== 'aal2' &&
    !isGoogleOAuth;

  if (needsMfaCheck && supabase) {
    const mfa = await getServerMfaState(supabase, isAdminAccount);
    if (mfa.requiresOtpVerification && isAdminAccount && !isGoogleOAuth) {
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
