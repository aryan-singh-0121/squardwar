/**
 * File: src/app/[locale]/register/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/register.
 * Exports: generateMetadata, RegisterPage.
 * Key internal imports: @/features/auth/auth-portal, @/lib/seo/metadata.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import { AuthPortal } from '@/features/auth/auth-portal';
import { buildPageMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: '/register',
    title: 'Create Player Account',
    description: 'Create your Squad War account to join custom Free Fire tournaments.',
    noindex: true,
  });
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  return <AuthPortal mode="register" nextUrl={sp.next} />;
}
