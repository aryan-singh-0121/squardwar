/**
 * File: src/app/[locale]/settings/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/settings.
 * Controls Features: Settings.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, metadata, SettingsPage.
 * Dependencies: next, lucide-react, @/i18n/navigation, @/features/auth/session, @/lib/permissions/roles (+6 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { BookOpen, Download, Headphones, LogIn, Settings, ShieldCheck, UserPlus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { ensureUniqueUserCode } from '@/features/admin/user-controls';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import { ProfileSettingsHub } from '@/components/dashboard/profile-settings-hub';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Settings & Account',
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const [session, siteSettings] = await Promise.all([
    getAuthSessionContext(),
    getPublishedSiteSettings(false),
  ]);

  if (session.user && session.profile) {
    const userCode = await ensureUniqueUserCode(session.user.id);
    const isGoogleLinked =
      session.user.app_metadata?.provider === 'google' ||
      Boolean(session.user.app_metadata?.providers?.includes('google')) ||
      (session.user.identities ?? []).some((i) => i.provider === 'google');

    return (
      <div className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
        <ProfileSettingsHub
          initialSection="settings"
          profile={session.profile}
          userCode={userCode}
          verifiedEmail={session.user.email}
          verifiedPhone={session.user.phone}
          identities={session.user.identities ?? []}
          isAdmin={isAnyAdmin(session.roles)}
          isGoogleLinked={isGoogleLinked}
          siteSettings={siteSettings}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-3 py-5 sm:space-y-5 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex items-center gap-2.5">
        <Settings className="h-6 w-6 text-amber-400" />
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Settings</h1>
      </div>

      {/* Sign In / Create Account inside Settings */}
      <Card className="border-amber-400/30 bg-[#0B101C]/95">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg text-white">
            <ShieldCheck className="h-5 w-5 text-amber-400" />
            <span>Account &amp; Sign In</span>
          </CardTitle>
          <CardDescription>
            Sign in for profile, tickets &amp; wallet.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
          <Button asChild>
            <Link href="/login">
              <LogIn className="h-4 w-4" />
              <span>Sign In</span>
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/register">
              <UserPlus className="h-4 w-4 text-cyan-300" />
              <span>Create Account</span>
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* App & Android APK */}
      <Card className="border-white/[0.08] bg-[#0B101C]/95">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-white">App Language &amp; Android APK</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200">
            Language: English
          </span>
          <a
            href={SQUADWAR_APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
          >
            <Download className="h-4 w-4" />
            <span>Download Android App (APK)</span>
          </a>
        </CardContent>
      </Card>

      {/* Support & Policy Links */}
      <Card className="border-white/[0.08] bg-[#0B101C]/95">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-white">
            <BookOpen className="h-4 w-4 text-cyan-400" />
            <span>Policy, Guides &amp; Support</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-xs sm:grid-cols-2">
          <div className="space-y-1.5 text-slate-300">
            <p className="font-bold uppercase tracking-wider text-slate-400">Guides &amp; Legal</p>
            <div className="flex flex-col gap-1.5">
              <Link href="/how-to-join" className="hover:text-amber-300">How to Join a Match</Link>
              <Link href="/rules" className="hover:text-amber-300">Rules &amp; Fair Play</Link>
              <Link href="/faq" className="hover:text-amber-300">FAQs</Link>
              <Link href="/terms" className="hover:text-amber-300">Terms &amp; Conditions</Link>
              <Link href="/privacy-policy" className="hover:text-amber-300">Privacy Policy</Link>
              <Link href="/licenses" className="hover:text-amber-300">Licenses &amp; Security</Link>
            </div>
          </div>
          <div className="space-y-2 text-slate-300">
            <p className="font-bold uppercase tracking-wider text-slate-400">Support Desk</p>
            <p>
              Email:{' '}
              <a
                href={`mailto:${siteSettings.contact_config.supportEmail}`}
                className="text-amber-300 hover:underline"
              >
                {siteSettings.contact_config.supportEmail}
              </a>
            </p>
            <Button variant="outline" size="sm" asChild>
              <Link href="/contact">
                <Headphones className="h-3.5 w-3.5 text-violet-300" />
                <span>Grievance &amp; Contact</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
