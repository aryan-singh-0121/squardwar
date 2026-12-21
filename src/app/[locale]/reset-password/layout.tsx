/**
 * File: src/app/[locale]/reset-password/layout.tsx
 * Purpose: Next.js App Router layout wrapper (Server) configuring shared providers and guards.
 * Exports: generateMetadata, ResetPasswordLayout.
 * Key internal imports: @/lib/seo/metadata.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Wraps descendant pages and nested layouts under /[locale]/reset-password.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
