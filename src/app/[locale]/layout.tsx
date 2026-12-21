/**
 * File: src/app/[locale]/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale].
 * Controls Features: @/i18n/routing, @/features/website-editor/service, @/components/layout/locale-shell-client.
 * Additional Controls: @/components/analytics/umami-script, @/components/analytics/ga4-script.
 * Exports: generateStaticParams, LocaleLayout.
 * Dependencies: react, next-intl, next-intl/server, next/navigation, sonner (+5 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { routing } from '@/i18n/routing';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { LocaleShellClient, type ShellSettingsSummary } from '@/components/layout/locale-shell-client';
import { UmamiAnalyticsScript } from '@/components/analytics/umami-script';
import { Ga4AnalyticsScript } from '@/components/analytics/ga4-script';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as 'en' | 'hi')) {
    notFound();
  }
  setRequestLocale(locale);

  const [messages, settings] = await Promise.all([
    getMessages(),
    getPublishedSiteSettings(false),
  ]);

  const maintenanceEnabled = Boolean(
    settings.homepage_config.maintenance?.enabled || process.env.MAINTENANCE_MODE === 'true'
  );

  const appleBodyFont =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", var(--font-inter), "Segoe UI", system-ui, sans-serif';
  const appleDisplayFont =
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", var(--font-inter), "Segoe UI", system-ui, sans-serif';

  const fontMap = {
    'inter-rajdhani': {
      body: appleBodyFont,
      head: appleDisplayFont,
    },
    'space-grotesk': {
      body: appleBodyFont,
      head: appleDisplayFont,
    },
    'system-esports': {
      body: appleBodyFont,
      head: appleDisplayFont,
    },
  };

  const scaleMap = {
    compact: '15px',
    standard: '16px',
    large: '17px',
  };

  const selectedFont = fontMap[settings.theme_config.typography] ?? fontMap['inter-rajdhani'];
  const selectedScale = scaleMap[settings.theme_config.fontScale ?? 'standard'] ?? '16px';

  const rawPrimary = settings.theme_config.primaryColor;
  const rawSecondary = settings.theme_config.secondaryColor;
  const rawAccent = settings.theme_config.accentColor;
  const rawBg = settings.theme_config.backgroundColor;
  const rawSurface = settings.theme_config.surfaceColor;

  const isLegacyTheme =
    rawPrimary.toUpperCase() === '#FF7A00' &&
    rawSecondary.toUpperCase() === '#FFB800' &&
    rawBg.toUpperCase() === '#08090F';

  const themeVars: Record<string, string> = {
    '--ax-primary': isLegacyTheme ? '#0EA5E9' : rawPrimary,
    '--ax-secondary': isLegacyTheme ? '#38BDF8' : rawSecondary,
    '--ax-accent': isLegacyTheme ? '#10B981' : rawAccent,
    '--ax-bg': isLegacyTheme ? '#07090D' : rawBg,
    '--ax-surface': isLegacyTheme ? '#11151E' : rawSurface,
    '--ax-text': settings.theme_config.textColor ?? '#F8FAFC',
    '--ax-muted': settings.theme_config.mutedColor ?? '#94A3B8',
    '--ax-radius': settings.theme_config.borderRadius,
    '--ax-font-body': selectedFont.body,
    '--ax-font-head': selectedFont.head,
    '--ax-root-size': selectedScale,
  };

  const shellSettings: ShellSettingsSummary = {
    siteName: settings.site_name,
    logoUrl: settings.logo_url,
    primaryColor: themeVars['--ax-primary'],
    supportEmail: settings.contact_config.supportEmail,
    discordUrl: settings.social_config.discord,
    maintenance: settings.homepage_config.maintenance,
  };

  return (
    <NextIntlClientProvider messages={messages} locale={locale}>
      <LocaleShellClient
        locale={locale}
        settings={shellSettings}
        maintenanceEnabled={maintenanceEnabled}
        themeVars={themeVars}
        fontBody={selectedFont.body}
      >
        {children}
      </LocaleShellClient>
      <Toaster
        position="top-center"
        closeButton
        visibleToasts={3}
        duration={4500}
        offset="max(env(safe-area-inset-top, 12px), 16px)"
        mobileOffset={{ top: 'max(env(safe-area-inset-top, 14px), 16px)', left: 12, right: 12 }}
        toastOptions={{
          classNames: {
            toast:
              'rounded-2xl border border-white/15 bg-[#101625]/95 px-4 py-3 text-xs font-medium text-slate-100 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:max-w-md',
            title: 'font-semibold leading-snug text-slate-100',
            description: 'text-slate-300 leading-snug',
            error: '!border-rose-500/50 !bg-[#1A1018]/96 !text-rose-100',
            success: '!border-emerald-500/45 !bg-[#0C1915]/96 !text-emerald-100',
            warning: '!border-amber-500/50 !bg-[#1A150B]/96 !text-amber-100',
            info: '!border-cyan-500/45 !bg-[#0D1624]/96 !text-cyan-100',
            closeButton:
              '!border-white/15 !bg-slate-900 !text-slate-300 hover:!bg-slate-800 hover:!text-white',
          },
        }}
      />
      <UmamiAnalyticsScript />
      <Ga4AnalyticsScript />
    </NextIntlClientProvider>
  );
}
