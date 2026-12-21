/**
 * File: src/app/[locale]/ffadmin/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/ffadmin.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, generateMetadata, FfadminPage.
 * Dependencies: next, next/navigation, @/lib/auth/ffadmin, @/components/admin/ffadmin-login-form, @/lib/seo/metadata.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createCaptchaChallenge, getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import { FfadminLoginForm } from '@/components/admin/ffadmin-login-form';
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
    pathname: '/ffadmin',
    title: 'Admin Vault Access',
    description: 'Restricted operator authentication portal.',
    noindex: true,
  });
}

export default async function FfadminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const ffSession = await getFfadminSessionFromCookies();
  if (ffSession.valid) {
    redirect(`/${locale}/admin`);
  }
  const initialCaptcha = createCaptchaChallenge();
  return (
    <FfadminLoginForm
      initialCaptchaToken={initialCaptcha.token}
      initialCaptchaImg={initialCaptcha.svgDataUrl}
    />
  );
}
