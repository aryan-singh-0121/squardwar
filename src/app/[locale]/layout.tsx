import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { routing } from '@/i18n/routing';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { LocaleShellClient } from '@/components/layout/locale-shell-client';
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

  const fontMap = {
    'inter-rajdhani': {
      body: 'var(--font-jakarta), system-ui, -apple-system, sans-serif',
      head: 'var(--font-space-grotesk), var(--font-jakarta), sans-serif',
    },
    'space-grotesk': {
      body: 'var(--font-jakarta), system-ui, -apple-system, sans-serif',
      head: 'var(--font-space-grotesk), var(--font-jakarta), sans-serif',
    },
    'system-esports': {
      body: 'var(--font-jakarta), system-ui, -apple-system, Segoe UI, sans-serif',
      head: 'var(--font-space-grotesk), var(--font-jakarta), system-ui, sans-serif',
    },
  };

  const scaleMap = {
    compact: '15px',
    standard: '16px',
    large: '17px',
  };

  const selectedFont = fontMap[settings.theme_config.typography] ?? fontMap['inter-rajdhani'];
  const selectedScale = scaleMap[settings.theme_config.fontScale ?? 'standard'] ?? '16px';

  const themeVars: Record<string, string> = {
    '--ax-primary': settings.theme_config.primaryColor,
    '--ax-secondary': settings.theme_config.secondaryColor,
    '--ax-accent': settings.theme_config.accentColor,
    '--ax-bg': settings.theme_config.backgroundColor,
    '--ax-surface': settings.theme_config.surfaceColor,
    '--ax-text': settings.theme_config.textColor ?? '#F8FAFC',
    '--ax-muted': settings.theme_config.mutedColor ?? '#94A3B8',
    '--ax-radius': settings.theme_config.borderRadius,
    '--ax-font-body': selectedFont.body,
    '--ax-font-head': selectedFont.head,
    '--ax-root-size': selectedScale,
  };

  return (
    <NextIntlClientProvider messages={messages} locale={locale}>
      <LocaleShellClient
        locale={locale}
        settings={settings}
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
