/**
 * File: src/app/[locale]/register/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/register.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, RegisterPage.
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
