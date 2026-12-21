/**
 * File: src/app/[locale]/staff-admin/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/staff-admin.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, metadata, StaffAdminLoginPage.
 * Dependencies: next, next/navigation, @/lib/auth/ffadmin, @/components/admin/staff-login-form.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
