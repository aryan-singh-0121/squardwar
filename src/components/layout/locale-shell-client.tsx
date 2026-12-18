'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';
import type { AdminRole, SiteSettings } from '@/types/database';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { Navbar } from '@/components/layout/navbar';
import { PwaRegister } from '@/components/layout/pwa-register';
import { DeviceCookieSync } from '@/components/layout/device-cookie-sync';
import { LazyAmbientPopups } from '@/components/layout/lazy-ambient-popups';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { MaintenanceClientGuard } from '@/components/layout/maintenance-screen';

interface ClientSessionSummary {
  isLoggedIn: boolean;
  userId: string | null;
  username: string | null;
  fullName: string;
  freefireUid: string;
  gameNickname: string;
  identityVerified: boolean;
  roles: AdminRole[];
  unreadNotifications: number;
}

const EMPTY_SESSION: ClientSessionSummary = {
  isLoggedIn: false,
  userId: null,
  username: null,
  fullName: '',
  freefireUid: '',
  gameNickname: '',
  identityVerified: false,
  roles: [],
  unreadNotifications: 0,
};

function readCachedUserSummary(): ClientSessionSummary | null {
  try {
    const raw = localStorage.getItem('sqw_device_cache_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      user?: {
        loggedIn?: boolean;
        id?: string;
        username?: string;
        fullName?: string;
        freefireUid?: string;
        gameNickname?: string;
        verified?: boolean;
      } | null;
    };
    const u = parsed?.user;
    if (!u?.loggedIn || !u.id) return null;
    return {
      isLoggedIn: true,
      userId: u.id,
      username: u.username ?? null,
      fullName: u.fullName ?? '',
      freefireUid: u.freefireUid ?? '',
      gameNickname: u.gameNickname ?? '',
      identityVerified: Boolean(u.verified),
      roles: [],
      unreadNotifications: 0,
    };
  } catch {
    return null;
  }
}

export function LocaleShellClient({
  locale,
  settings,
  maintenanceEnabled,
  themeVars,
  fontBody,
  children,
}: {
  locale: string;
  settings: SiteSettings;
  maintenanceEnabled: boolean;
  themeVars: Record<string, string>;
  fontBody: string;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? '';
  const isAdminPanelRoute =
    pathname.includes('/admin') ||
    pathname.includes('/ffadmin') ||
    pathname.includes('/staff-admin');
  const isFfadminPage = pathname.includes('/ffadmin');
  const isAdminRoute = isAdminPanelRoute || pathname.includes('/maintenance');

  const [session, setSession] = useState<ClientSessionSummary>(EMPTY_SESSION);

  useEffect(() => {
    let active = true;
    const hasCookie =
      typeof document !== 'undefined' &&
      /(?:^|;\s*)(?:sb-|arenax_ffadmin_session)/.test(document.cookie);

    if (!hasCookie) {
      return;
    }

    const cacheTimer = setTimeout(() => {
      const cached = readCachedUserSummary();
      if (cached && active) {
        setSession(cached);
      }
    }, 0);

    fetch('/api/v1/auth/session-summary', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: ClientSessionSummary | null) => {
        if (active && payload) {
          setSession(payload);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      clearTimeout(cacheTimer);
    };
  }, [pathname]);

  const isAdminUser = isAnyAdmin(session.roles);
  const unreadCount =
    !maintenanceEnabled || isAdminUser || isAdminRoute ? session.unreadNotifications : 0;

  return (
    <div
      style={{
        ...themeVars,
        fontFamily: fontBody,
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
              isLoggedIn={session.isLoggedIn}
              userId={session.userId ?? undefined}
              unreadNotifications={unreadCount}
              username={session.username}
              roles={session.roles}
            />
          )}
          <main className={`flex-1 ${isAdminRoute ? 'pb-4' : 'pb-16 lg:pb-0'}`}>{children}</main>
          {!isAdminRoute && <MobileBottomNav isLoggedIn={session.isLoggedIn} />}
        </MaintenanceClientGuard>
      </div>
      {!isAdminRoute && <PwaRegister />}
      <DeviceCookieSync
        locale={locale}
        siteName={settings.site_name}
        themePrimary={settings.theme_config.primaryColor}
        userSummary={
          session.isLoggedIn && session.userId
            ? {
                id: session.userId,
                username: session.username ?? '',
                fullName: session.fullName,
                freefireUid: session.freefireUid,
                gameNickname: session.gameNickname,
                identityVerified: session.identityVerified,
              }
            : null
        }
      />
      {!isAdminRoute && <LazyAmbientPopups userId={session.userId ?? undefined} />}
    </div>
  );
}
