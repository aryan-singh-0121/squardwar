/**
 * File: src/app/[locale]/staff-admin/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/staff-admin.
 * Exports: dynamic, metadata, StaffAdminLoginPage.
 * Key internal imports: @/lib/auth/ffadmin, @/components/admin/staff-login-form.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createCaptchaChallenge, getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import { StaffLoginForm } from '@/components/admin/staff-login-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Staff Admin Security Gate | Squad War',
  robots: { index: false, follow: false, nocache: true },
};

export default async function StaffAdminLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getFfadminSessionFromCookies();

  if (session.valid) {
    redirect(`/${locale}/admin`);
  }

  const captcha = createCaptchaChallenge();

  return (
    <StaffLoginForm
      initialCaptchaToken={captcha.token}
      initialCaptchaImg={captcha.svgDataUrl}
    />
  );
}
