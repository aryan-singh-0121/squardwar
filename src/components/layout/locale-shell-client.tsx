'use client';

/**
 * File: src/components/layout/locale-shell-client.tsx
 * Kya Kam Hai (Job): Global shell UI component (locale-shell-client) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ShellSettingsSummary, LocaleShellClient.
 * Endpoints: /api/v1/auth/session-summary.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';
import type { AdminRole, SiteMaintenanceConfig } from '@/types/database';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { Navbar } from '@/components/layout/navbar';
import { PwaRegister } from '@/components/layout/pwa-register';
import { DeviceCookieSync } from '@/components/layout/device-cookie-sync';
import { LazyAmbientPopups } from '@/components/layout/lazy-ambient-popups';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { MaintenanceClientGuard } from '@/components/layout/maintenance-screen';

export interface ShellSettingsSummary {
  siteName: string;
  logoUrl: string | null;
  primaryColor: string;
  supportEmail?: string;
  discordUrl?: string;
  maintenance?: SiteMaintenanceConfig;
}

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

const SESSION_SUMMARY_REFRESH_MIN_MS = 180_000;

function readAuthCookieMarker(): string {
  if (typeof document === 'undefined') return '';
  return document.cookie
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.startsWith('sb-') || p.startsWith('arenax_ffadmin_session='))
    .sort()
    .join('|');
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
  settings: ShellSettingsSummary;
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
  const lastFetchedMarkerRef = useRef<string>('');
  const lastFetchAtRef = useRef<number>(0);

  useEffect(() => {
    let active = true;

    const syncSession = (force = false) => {
      const marker = readAuthCookieMarker();
      if (!marker) {
        lastFetchedMarkerRef.current = '';
        lastFetchAtRef.current = 0;
        if (active) setSession(EMPTY_SESSION);
        return;
      }

      const now = Date.now();
      const markerChanged = marker !== lastFetchedMarkerRef.current;
      const isStale = now - lastFetchAtRef.current >= SESSION_SUMMARY_REFRESH_MIN_MS;
      if (!force && !markerChanged && !isStale) {
        return;
      }

      if (markerChanged) {
        const cached = readCachedUserSummary();
        if (cached && active) {
          setSession(cached);
        }
      }

      lastFetchedMarkerRef.current = marker;
      lastFetchAtRef.current = now;

      fetch('/api/v1/auth/session-summary', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((payload: ClientSessionSummary | null) => {
          if (active && payload) {
            setSession(payload);
          }
        })
        .catch(() => {});
    };

    const initTimer = setTimeout(() => syncSession(false), 0);
    const onFocus = () => syncSession(false);
    const onSessionEvent = () => syncSession(true);

    window.addEventListener('focus', onFocus);
    window.addEventListener('arenax:session-changed', onSessionEvent);

    return () => {
      active = false;
      clearTimeout(initTimer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('arenax:session-changed', onSessionEvent);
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
          className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.06),transparent_60%)]"
        />
      )}
      <div className="relative z-10 flex min-h-screen flex-col">
        <MaintenanceClientGuard
          enabled={maintenanceEnabled}
          isAdmin={isAdminUser}
          maintenance={settings.maintenance}
          siteName={settings.siteName}
          logoUrl={settings.logoUrl}
          supportEmail={settings.supportEmail}
          discordUrl={settings.discordUrl}
        >
          {!isAdminRoute && (
            <Navbar
              siteName={settings.siteName}
              logoUrl={settings.logoUrl}
              isLoggedIn={session.isLoggedIn}
              userId={session.userId ?? undefined}
              unreadNotifications={unreadCount}
              username={session.username}
              roles={session.roles}
            />
          )}
          <main
            className={`flex-1 ${
              isAdminRoute
                ? 'pb-4'
                : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0'
            }`}
          >
            {children}
          </main>
          {!isAdminRoute && <MobileBottomNav isLoggedIn={session.isLoggedIn} />}
        </MaintenanceClientGuard>
      </div>
      {!isAdminRoute && <PwaRegister isLoggedIn={session.isLoggedIn} />}
      <DeviceCookieSync
        locale={locale}
        siteName={settings.siteName}
        themePrimary={settings.primaryColor}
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
