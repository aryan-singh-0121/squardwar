import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Toaster } from 'sonner';
import { routing } from '@/i18n/routing';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { Navbar } from '@/components/layout/navbar';
import { PwaRegister } from '@/components/layout/pwa-register';
import { DeviceCookieSync } from '@/components/layout/device-cookie-sync';
import { LazyAmbientPopups } from '@/components/layout/lazy-ambient-popups';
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

  const [messages, settings, session, reqHeaders] = await Promise.all([
    getMessages(),
    getPublishedSiteSettings(false),
    getAuthSessionContext(),
    headers(),
  ]);

  const reqPath = reqHeaders.get('x-ax-pathname') ?? '';
  const isAdminUser = isAnyAdmin(session.roles);
  const isAdminPanelRoute =
    reqPath.includes('/admin') ||
    reqPath.includes('/ffadmin') ||
    reqPath.includes('/staff-admin');
  const isFfadminPage = reqPath.includes('/ffadmin');
  const isAdminRoute = isAdminPanelRoute || reqPath.includes('/maintenance');
  const maintenanceEnabled = Boolean(
    settings.homepage_config.maintenance?.enabled || process.env.MAINTENANCE_MODE === 'true'
  );

  const unreadCount = !maintenanceEnabled || isAdminUser || isAdminRoute ? session.unreadNotifications : 0;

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
        style={{
          ...themeVars,
          fontFamily: selectedFont.body,
          ...(isFfadminPage
            ? { backgroundColor: '#ffffff', color: '#0f172a', colorScheme: 'light' }
            : {}),
        }}
        className={`relative isolate flex min-h-screen flex-col ${
          isFfadminPage ? 'bg-white text-slate-900' : 'bg-[var(--ax-bg)] text-[var(--ax-text)]'
        }`}
      >
        {!isAdminPanelRoute && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          >
            <picture className="block h-full w-full">
              <source srcSet="/images/arena-page-bg.avif" type="image/avif" />
              <img
                src="/images/arena-page-bg.webp"
                alt=""
                width={576}
                height={324}
                loading="lazy"
                fetchPriority="low"
                decoding="async"
                className="h-full w-full object-cover object-center opacity-15"
              />
            </picture>
            <div className="absolute inset-0 bg-[#060913]/85" />
          </div>
        )}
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
              {!isAdminRoute && (
                <Navbar
                  siteName={settings.site_name}
                  logoUrl={settings.logo_url}
                  isLoggedIn={Boolean(session.user)}
                  userId={session.user?.id}
                  unreadNotifications={unreadCount}
                  username={session.profile?.username}
                  roles={session.roles}
                />
              )}
              <main className={`flex-1 ${isAdminRoute ? 'pb-4' : 'pb-16 lg:pb-0'}`}>{children}</main>
              {!isAdminRoute && <MobileBottomNav isLoggedIn={Boolean(session.user)} />}
            </MaintenanceClientGuard>
          )}
        </div>
        {!isAdminRoute && <PwaRegister />}
        <DeviceCookieSync
          locale={locale}
          siteName={settings.site_name}
          themePrimary={settings.theme_config.primaryColor}
          userSummary={
            session.user && session.profile
              ? {
                  id: session.user.id,
                  username: session.profile.username,
                  fullName: session.profile.full_name ?? '',
                  freefireUid: session.profile.freefire_uid ?? '',
                  gameNickname: session.profile.game_nickname ?? '',
                  identityVerified: Boolean(session.profile.identity_verified),
                }
              : null
          }
        />
        {!isAdminRoute && <LazyAmbientPopups userId={session.user?.id} />}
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
        {!isAdminRoute && <UmamiAnalyticsScript />}
        {!isAdminRoute && <Ga4AnalyticsScript />}
      </div>
    </NextIntlClientProvider>
  );
}
