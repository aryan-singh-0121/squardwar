/**
 * File: src/app/[locale]/mfa/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/mfa.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, generateMetadata, MfaPage.
 * Dependencies: next, next/navigation, @/lib/supabase/server, @/features/auth/session, @/lib/auth/mfa (+4 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { sanitizeRedirectPath } from '@/lib/utilities/sanitize';
import { MfaPanel } from '@/components/auth/mfa-panel';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: '/mfa',
    title: 'Two-Factor Authentication',
    description: 'Verify your Google Authenticator TOTP code.',
    noindex: true,
  });
}

export default async function MfaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ mode?: string; required?: string; next?: string }>;
}) {
  const [{ locale }, sp, session, supabase] = await Promise.all([
    params,
    searchParams,
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);

  if (!session.user || !supabase) {
    redirect(`/${locale}/login`);
  }

  const isAdmin = isAnyAdmin(session.roles) && Boolean(session.user);
  const mfa = await getServerMfaState(supabase, isAdmin);
  const safeNext = sanitizeRedirectPath(sp.next, isAdmin ? `/${locale}/admin` : `/${locale}/dashboard`);

  let resolvedMode: 'verify' | 'enroll' | 'prompt' = 'prompt';
  if (mfa.requiresAdminEnrollment) {
    resolvedMode = 'enroll';
  } else if (mfa.requiresOtpVerification || (sp.mode === 'verify' && mfa.hasVerifiedTotp)) {
    resolvedMode = 'verify';
  } else if (sp.mode === 'enroll') {
    resolvedMode = 'enroll';
  } else if (mfa.hasVerifiedTotp && mfa.currentLevel === 'aal2') {
    redirect(safeNext);
  }

  return (
    <div className="ax-grid-bg mx-auto max-w-lg px-4 py-12 sm:py-16">
      <MfaPanel
        mode={resolvedMode}
        isAdmin={isAdmin}
        required={isAdmin || sp.required === '1' || mfa.requiresOtpVerification}
        nextUrl={safeNext}
      />
    </div>
  );
}
