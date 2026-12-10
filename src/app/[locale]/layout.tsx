import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { routing } from '@/i18n/routing';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { Navbar } from '@/components/layout/navbar';
import { Footer } from '@/components/layout/footer';
import { PwaRegister } from '@/components/layout/pwa-register';
import { NotificationPopupManager } from '@/components/layout/notification-popup';
import { ReferralRewardPopup } from '@/components/layout/referral-reward-popup';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { MaintenanceClientGuard, MaintenanceScreen } from '@/components/layout/maintenance-screen';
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

  const [messages, settings, session, supabase, reqHeaders] = await Promise.all([
    getMessages(),
    getPublishedSiteSettings(false),
    getAuthSessionContext(),
    createServerSupabaseClient(),
    headers(),
  ]);

  const reqPath = reqHeaders.get('x-ax-pathname') ?? '';
  const isAdminUser = isAnyAdmin(session.roles);
  const isAdminRoute =
    reqPath.includes('/admin') || reqPath.includes('/ffadmin') || reqPath.includes('/maintenance');
  const maintenanceEnabled = Boolean(
    settings.homepage_config.maintenance?.enabled || process.env.MAINTENANCE_MODE === 'true'
  );

  let unreadCount = 0;
  if (session.user && supabase && (!maintenanceEnabled || isAdminUser || isAdminRoute)) {
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', session.user.id)
      .is('read_at', null);
    unreadCount = count ?? 0;
  }

  const fontMap = {
    'inter-rajdhani': {
      body: 'var(--font-outfit), system-ui, sans-serif',
      head: 'var(--font-oxanium), var(--font-chakra), sans-serif',
    },
    'space-grotesk': {
      body: 'var(--font-space), var(--font-outfit), system-ui, sans-serif',
      head: 'var(--font-orbitron), var(--font-oxanium), sans-serif',
    },
    'system-esports': {
      body: 'var(--font-outfit), system-ui, -apple-system, Segoe UI, sans-serif',
      head: 'var(--font-chakra), var(--font-oxanium), system-ui, sans-serif',
    },
  };

  const scaleMap = {
    compact: '15px',
    standard: '16px',
    large: '17px',
  };

  const selectedFont = fontMap[settings.theme_config.typography] ?? fontMap['inter-rajdhani'];
  const selectedScale = scaleMap[settings.theme_config.fontScale ?? 'standard'] ?? '16px';

  const themeVars = {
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
  } as React.CSSProperties;

  return (
    <NextIntlClientProvider messages={messages} locale={locale}>
      <div
        style={{ ...themeVars, fontFamily: selectedFont.body }}
        className="relative isolate flex min-h-screen flex-col bg-[var(--ax-bg)] text-[var(--ax-text)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <img
            src="/images/arena-page-bg.webp"
            alt=""
            width={1024}
            height={576}
            loading="lazy"
            fetchPriority="low"
            decoding="async"
            className="h-full w-full object-cover object-center opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#07080d]/55 via-[#0b0714]/62 to-[#07080d]/88" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(255,122,0,0.18),transparent_48%),radial-gradient(circle_at_85%_20%,rgba(168,85,247,0.20),transparent_48%)]" />
        </div>
        <div className="relative z-10 flex min-h-screen flex-col">
          {maintenanceEnabled && !isAdminUser && !isAdminRoute && reqPath ? (
            <MaintenanceScreen
              maintenance={settings.homepage_config.maintenance}
              siteName={settings.site_name}
              logoUrl={settings.logo_url}
              supportEmail={settings.contact_config.supportEmail}
              discordUrl={settings.social_config.discord}
            />
          ) : (
            <MaintenanceClientGuard
              enabled={maintenanceEnabled}
              isAdmin={isAdminUser}
              maintenance={settings.homepage_config.maintenance}
              siteName={settings.site_name}
              logoUrl={settings.logo_url}
              supportEmail={settings.contact_config.supportEmail}
              discordUrl={settings.social_config.discord}
            >
              <Navbar
                siteName={settings.site_name}
                logoUrl={settings.logo_url}
                isLoggedIn={Boolean(session.user)}
                userId={session.user?.id}
                unreadNotifications={unreadCount}
                username={session.profile?.username}
                roles={session.roles}
              />
              <main className="flex-1 pb-16 lg:pb-0">{children}</main>
              <Footer settings={settings} />
              <MobileBottomNav isLoggedIn={Boolean(session.user)} />
            </MaintenanceClientGuard>
          )}
        </div>
        <PwaRegister />
        <NotificationPopupManager userId={session.user?.id} />
        <ReferralRewardPopup isLoggedIn={Boolean(session.user)} />
        <Toaster richColors theme="dark" position="top-right" />
        <UmamiAnalyticsScript />
        <Ga4AnalyticsScript />
      </div>
    </NextIntlClientProvider>
  );
}
