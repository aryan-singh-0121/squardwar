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
