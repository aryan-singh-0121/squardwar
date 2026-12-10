import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createCaptchaChallenge, getFfadminSessionFromCookies } from '@/lib/auth/ffadmin';
import { StaffLoginForm } from '@/components/admin/staff-login-form';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Staff Admin Security Gate | Squad War',
  robots: { index: false, follow: false, nocache: true },
};

export default async function StaffAdminLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getFfadminSessionFromCookies();

  if (session.valid) {
    redirect(`/${locale}/admin`);
  }

  const captcha = createCaptchaChallenge();

  return (
    <StaffLoginForm
      initialCaptchaToken={captcha.token}
      initialCaptchaImg={captcha.svgDataUrl}
    />
  );
}
