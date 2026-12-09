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
