'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { writeJsonCookie } from '@/lib/utilities/client-cookies';

const DEVICE_CACHE_KEY = 'sqw_device_cache_v1';
const REFRESH_DEBOUNCE_MS = 20_000;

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
  const lastSyncRef = useRef(0);

  useEffect(() => {
    const syncTimer = setTimeout(() => {
      const configPayload = {
        locale,
        siteName,
        themePrimary,
        apkReady: true,
        syncedAt: Date.now(),
      };
      writeJsonCookie('ax_device_cfg', configPayload, 30);

      if (userSummary) {
        const userPayload = {
          loggedIn: true,
          id: userSummary.id,
          username: userSummary.username,
          fullName: userSummary.fullName,
          freefireUid: userSummary.freefireUid,
          gameNickname: userSummary.gameNickname,
          verified: userSummary.identityVerified,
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
  }, [locale, siteName, themePrimary, userSummary]);

  // Automatically accept latest server updates when APK / browser tab resumes or reconnects
  useEffect(() => {
    const triggerRefresh = () => {
      const now = Date.now();
      if (now - lastSyncRef.current < REFRESH_DEBOUNCE_MS) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      lastSyncRef.current = now;
      router.refresh();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', triggerRefresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', triggerRefresh);
    };
  }, [router]);

  return null;
}
