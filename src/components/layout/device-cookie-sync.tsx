'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { writeJsonCookie } from '@/lib/utilities/client-cookies';

const DEVICE_CACHE_KEY = 'sqw_device_cache_v1';
const RECONNECT_REFRESH_COOLDOWN_MS = 120_000;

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

  // Refresh server payload only when coming back online after being disconnected (avoid background focus lag)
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
