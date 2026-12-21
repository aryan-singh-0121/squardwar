/**
 * File: src/app/[locale]/ffadmin/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/ffadmin.
 * Exports: dynamic, generateMetadata, FfadminPage.
 * Key internal imports: @/lib/auth/ffadmin, @/components/admin/ffadmin-login-form, @/lib/seo/metadata.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
