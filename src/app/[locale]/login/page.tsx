/**
 * File: src/app/[locale]/login/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/login.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, LoginPage.
 * Dependencies: next, @/features/auth/auth-portal, @/lib/seo/metadata.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
