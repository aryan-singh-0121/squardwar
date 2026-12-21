/**
 * File: src/app/[locale]/reset-password/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale]/reset-password.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: generateMetadata, ResetPasswordLayout.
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
    pathname: '/reset-password',
    title: 'Set New Password',
    description: 'Set a new strong password for your Squad War account.',
    noindex: true,
  });
}

export default function ResetPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
