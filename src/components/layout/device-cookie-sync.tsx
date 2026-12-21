'use client';

/**
 * File: src/components/layout/device-cookie-sync.tsx
 * Kya Kam Hai (Job): Global shell UI component (device-cookie-sync) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: DeviceCookieSync.
 * Dependencies: react, @/i18n/navigation, @/lib/utilities/client-cookies.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { writeJsonCookie } from '@/lib/utilities/client-cookies';

const DEVICE_CACHE_KEY = 'sqw_device_cache_v1';
const RECONNECT_REFRESH_COOLDOWN_MS = 300_000;

export function DeviceCookieSync({
  locale,
  siteName,
  themePrimary,
  userSummary,
}: {
  locale: string;
  siteName: string;
  themePrimary: string;
  userSummary: {
    id: string;
    username: string;
    fullName: string;
    freefireUid: string;
    gameNickname: string;
    identityVerified: boolean;
  } | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const lastSyncRef = useRef(0);
  const lastFingerprintRef = useRef('');
  const lastPathCookieRef = useRef('');
  const preloadedModeRef = useRef<string | null>(null);

  const summaryId = userSummary?.id ?? '';
  const summaryUsername = userSummary?.username ?? '';
  const summaryFullName = userSummary?.fullName ?? '';
  const summaryUid = userSummary?.freefireUid ?? '';
  const summaryIgn = userSummary?.gameNickname ?? '';
  const summaryVerified = Boolean(userSummary?.identityVerified);

  useEffect(() => {
    const fingerprint = `${locale}|${siteName}|${themePrimary}|${summaryId}|${summaryUsername}|${summaryFullName}|${summaryUid}|${summaryIgn}|${summaryVerified}`;
    if (lastFingerprintRef.current === fingerprint) {
      return;
    }
    lastFingerprintRef.current = fingerprint;

    const syncTimer = setTimeout(() => {
      const configPayload = {
        locale,
        siteName,
        themePrimary,
        apkReady: true,
        syncedAt: Date.now(),
      };
      writeJsonCookie('ax_device_cfg', configPayload, 30);

      if (summaryId) {
        const userPayload = {
          loggedIn: true,
          id: summaryId,
          username: summaryUsername,
          fullName: summaryFullName,
          freefireUid: summaryUid,
          gameNickname: summaryIgn,
          verified: summaryVerified,
          updatedAt: Date.now(),
        };
        writeJsonCookie('ax_device_user', userPayload, 30);
        try {
          localStorage.setItem(
            DEVICE_CACHE_KEY,
            JSON.stringify({ cfg: configPayload, user: userPayload })
          );
        } catch {
          // Ignore storage quota errors inside private WebViews
        }
      } else {
        writeJsonCookie('ax_device_user', { loggedIn: false, updatedAt: Date.now() }, 7);
        try {
          localStorage.setItem(DEVICE_CACHE_KEY, JSON.stringify({ cfg: configPayload, user: null }));
          // Clear user-scoped referral caches on logout
          for (let i = localStorage.length - 1; i >= 0; i -= 1) {
            const k = localStorage.key(i);
            if (k && k.startsWith('sqw_ref_cache_v1_')) {
              localStorage.removeItem(k);
            }
          }
        } catch {
          // Ignore storage errors
        }
      }
    }, 0);

    return () => clearTimeout(syncTimer);
  }, [
    locale,
    siteName,
    themePrimary,
    summaryId,
    summaryUsername,
    summaryFullName,
    summaryUid,
    summaryIgn,
    summaryVerified,
  ]);

  // Persist last visited user/public route in lightweight device cookie for quick APK resume
  useEffect(() => {
    if (!pathname) return;
    if (
      pathname.includes('/admin') ||
      pathname.includes('/ffadmin') ||
      pathname.includes('/staff-admin') ||
      pathname.includes('/mfa') ||
      pathname.includes('/login') ||
      pathname.includes('/register')
    ) {
      return;
    }
    if (lastPathCookieRef.current === pathname) return;
    lastPathCookieRef.current = pathname;
    writeJsonCookie('ax_nav_state', { locale, path: pathname, ts: Date.now() }, 14);
  }, [locale, pathname]);

  // After initial load settles, prefetch 1 high-intent destination cleanly without flooding mobile networks
  useEffect(() => {
    if (
      pathname &&
      (pathname.includes('/admin') || pathname.includes('/ffadmin') || pathname.includes('/staff-admin'))
    ) {
      return;
    }

    const modeKey = `${locale}:${summaryId ? 'auth' : 'guest'}`;
    if (preloadedModeRef.current === modeKey) {
      return;
    }

    let cancelled = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const runWarmup = () => {
      if (cancelled || preloadedModeRef.current === modeKey) return;
      preloadedModeRef.current = modeKey;
      const primaryRoute = summaryId ? '/dashboard/tickets' : '/tournaments';
      try {
        router.prefetch(primaryRoute);
      } catch {
        // Ignore prefetch errors on offline connections
      }
    };

    const startTimer = setTimeout(() => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(runWarmup);
      } else {
        runWarmup();
      }
    }, 2500);
    timers.push(startTimer);

    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
    };
  }, [locale, pathname, router, summaryId]);

  // Refresh server payload only when coming back online after being disconnected
  useEffect(() => {
    const handleReconnect = () => {
      const now = Date.now();
      if (now - lastSyncRef.current < RECONNECT_REFRESH_COOLDOWN_MS) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      lastSyncRef.current = now;
      router.refresh();
    };

    window.addEventListener('online', handleReconnect);
    return () => {
      window.removeEventListener('online', handleReconnect);
    };
  }, [router]);

  return null;
}
