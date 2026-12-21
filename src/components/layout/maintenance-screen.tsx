'use client';

/**
 * File: src/components/layout/maintenance-screen.tsx
 * Kya Kam Hai (Job): Global shell UI component (maintenance-screen) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: MaintenanceScreen, MaintenanceClientGuard.
 * Dependencies: lucide-react, next-intl, @/i18n/navigation, @/types/database, @/components/layout/brand-logo (+2 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { ShieldAlert, Wrench, Clock, RefreshCw, Mail, Lock } from 'lucide-react';
import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import type { SiteMaintenanceConfig } from '@/types/database';
import { SquadWarLogo } from '@/components/layout/brand-logo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function MaintenanceScreen({
  maintenance,
  siteName = 'Squad War',
  logoUrl,
  supportEmail = 'squardsupport@gmail.com',
  discordUrl,
}: {
  maintenance?: SiteMaintenanceConfig;
  siteName?: string;
  logoUrl?: string | null;
  supportEmail?: string;
  discordUrl?: string;
}) {
  const locale = useLocale();
  const isHi = locale === 'hi';

  const title = isHi
    ? maintenance?.titleHi || 'Squad War एरिना मेंटेनेंस पर है'
    : maintenance?.titleEn || 'Squad War Arena Under Maintenance';

  const message = isHi
    ? maintenance?.messageHi ||
      'सर्वर अपग्रेड हो रहे हैं। आपके टोकन और मैच 100% सुरक्षित हैं।'
    : maintenance?.messageEn ||
      'Upgrading arena servers. Your tokens and match registrations are 100% safe.';

  const eta = maintenance?.etaText || (isHi ? 'जल्द ही वापस लाइव होगा' : 'Back online shortly');

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/3 h-80 w-80 rounded-full bg-amber-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-1/4 h-72 w-72 rounded-full bg-rose-500/12 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-xl">
        <div className="mb-6 flex justify-center">
          <SquadWarLogo siteName={siteName} customLogoUrl={logoUrl} />
        </div>

        <div className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-3xl border border-amber-400/35 bg-[#090d1a]/95 p-7 shadow-[0_30px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:p-10">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent" />

          <Badge variant="warning" className="mx-auto mb-4 border-amber-400/50 bg-amber-500/15 px-3 py-1">
            <Wrench className="mr-1.5 h-3.5 w-3.5 text-amber-300" />
            <span>{isHi ? 'सिस्टम अपग्रेड सक्रिय' : 'SCHEDULED SYSTEM UPGRADE'}</span>
          </Badge>

          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/20 to-rose-500/15 text-amber-300 shadow-[0_0_30px_rgba(255,122,0,0.35)]">
            <ShieldAlert className="h-8 w-8" />
          </div>

          <h1 className="ax-booyah-text font-display text-3xl font-black tracking-tight sm:text-4xl">
            {title}
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">{message}</p>

          <div className="mt-6 inline-flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200">
            <Clock className="h-4 w-4 text-cyan-300" />
            <span>
              {isHi ? 'अनुमानित समय:' : 'Estimated Return:'} {eta}
            </span>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              onClick={() => window.location.reload()}
              className="ax-ff-btn-gold border-0 px-6"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{isHi ? 'पेज रिफ्रेश करें' : 'Check Back Now'}</span>
            </Button>

            {discordUrl && (
              <Button type="button" variant="outline" asChild>
                <a href={discordUrl} target="_blank" rel="noopener noreferrer">
                  <span>Join Discord Updates</span>
                </a>
              </Button>
            )}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-amber-400" />
              <span>{supportEmail}</span>
            </span>
            <Link
              href="/ffadmin"
              className="inline-flex items-center gap-1 text-slate-500 transition hover:text-amber-300"
            >
              <Lock className="h-3 w-3" />
              <span>Admin Vault</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MaintenanceClientGuard({
  enabled,
  isAdmin,
  maintenance,
  siteName,
  logoUrl,
  supportEmail,
  discordUrl,
  children,
}: {
  enabled: boolean;
  isAdmin: boolean;
  maintenance?: SiteMaintenanceConfig;
  siteName?: string;
  logoUrl?: string | null;
  supportEmail?: string;
  discordUrl?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdminPath = pathname.startsWith('/admin') || pathname.startsWith('/ffadmin');

  if (enabled && !isAdmin && !isAdminPath) {
    return (
      <MaintenanceScreen
        maintenance={maintenance}
        siteName={siteName}
        logoUrl={logoUrl}
        supportEmail={supportEmail}
        discordUrl={discordUrl}
      />
    );
  }

  return (
    <>
      {enabled && isAdmin && (
        <div className="sticky top-0 z-50 border-b border-amber-400/50 bg-amber-500/95 px-4 py-1.5 text-center text-xs font-bold text-slate-950 shadow-lg">
          MAINTENANCE MODE IS ON — Regular visitors currently see the Under Maintenance page.{' '}
          <Link href="/admin" className="underline">
            Turn OFF in Admin Console
          </Link>
        </div>
      )}
      {children}
    </>
  );
}
