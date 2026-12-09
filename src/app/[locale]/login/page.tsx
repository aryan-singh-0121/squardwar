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
    title: 'Player Sign In & OTP Access',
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
