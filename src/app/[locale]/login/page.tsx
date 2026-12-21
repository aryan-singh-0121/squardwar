/**
 * File: src/app/[locale]/login/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/login.
 * Exports: generateMetadata, LoginPage.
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
    pathname: '/login',
    title: 'Player Sign In',
    description: 'Sign in securely to your Squad War player account.',
    noindex: true,
  });
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  return <AuthPortal mode="login" nextUrl={sp.next} />;
}
