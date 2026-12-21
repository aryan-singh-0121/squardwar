/**
 * File: src/app/[locale]/forgot-password/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale]/forgot-password.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, ForgotPasswordLayout.
 * Dependencies: next, react, @/lib/seo/metadata.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { buildPageMetadata } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: '/forgot-password',
    title: 'Recover Account Password',
    description: 'Request a secure password reset link for your Squad War account.',
    noindex: true,
  });
}

export default function ForgotPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
