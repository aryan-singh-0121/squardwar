'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { readJsonCookie, writeJsonCookie } from '@/lib/utilities/client-cookies';

const DEVICE_CACHE_KEY = 'sqw_device_cache_v1';
const PUBLIC_TOURNAMENTS_CACHE_KEY = 'sqw_public_tournaments_v1';
const CACHE_REFRESH_TTL_MS = 300_000; // 5 minutes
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

  // After initial load settles, preload secondary routes & warm public tournaments cache every 2.5 minutes
  useEffect(() => {
    if (
      pathname &&
      (pathname.includes('/admin') || pathname.includes('/ffadmin') || pathname.includes('/staff-admin'))
    ) {
      return;
    }

    const modeKey = `${locale}:${summaryId ? 'auth' : 'guest'}`;
    let cancelled = false;
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const runWarmup = () => {
      if (cancelled) return;

      if (preloadedModeRef.current !== modeKey) {
        preloadedModeRef.current = modeKey;
        const routesToWarm = summaryId
          ? [
              '/',
              '/tournaments',
              '/dashboard/tickets',
              '/dashboard/wallet',
              '/dashboard/history',
              '/winners',
              '/rules',
              '/settings',
              '/dashboard',
            ]
          : ['/', '/tournaments', '/winners', '/rules', '/login', '/register', '/forgot-password'];

        routesToWarm.forEach((route, idx) => {
          const t = setTimeout(() => {
            if (!cancelled) {
              try {
                router.prefetch(route);
              } catch {
                // Ignore prefetch errors on offline connections
              }
            }
          }, idx * 120);
          timers.push(t);
        });
      }

      const normalizedPath = (pathname || '/').replace(/^\/(en|hi)(?=\/|$)/, '') || '/';
      const isCatalogPage =
        normalizedPath === '/' || normalizedPath.startsWith('/tournaments');

      // Warm public tournaments JSON snapshot at most once every 5 minutes (skip on / or /tournaments where ISR renders them)
      if (!isCatalogPage) {
        const epochCookie = readJsonCookie<{ ts?: number }>('ax_cache_epoch');
        const ageMs = epochCookie?.ts ? Date.now() - epochCookie.ts : Number.POSITIVE_INFINITY;
        if (ageMs >= CACHE_REFRESH_TTL_MS && (typeof navigator === 'undefined' || navigator.onLine)) {
          writeJsonCookie('ax_cache_epoch', { ts: Date.now() }, 1);
          fetch('/api/v1/tournaments?pageSize=48', { priority: 'low' } as RequestInit)
            .then((res) => (res.ok ? res.json() : null))
            .then((payload) => {
              if (!cancelled && payload) {
                try {
                  localStorage.setItem(
                    PUBLIC_TOURNAMENTS_CACHE_KEY,
                    JSON.stringify({ ts: Date.now(), payload })
                  );
                } catch {
                  // Ignore storage quota errors
                }
              }
            })
            .catch(() => {});
        }
      }
    };

    const startTimer = setTimeout(() => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as Window & { requestIdleCallback: (cb: () => void) => number }).requestIdleCallback(runWarmup);
      } else {
        runWarmup();
      }
    }, 1500);
    timers.push(startTimer);

    // Refresh background cache every 2.5 minutes while active
    const interval = setInterval(runWarmup, CACHE_REFRESH_TTL_MS);

    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
      clearInterval(interval);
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
