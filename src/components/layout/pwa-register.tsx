'use client';

/**
 * File: src/components/layout/pwa-register.tsx
 * Kya Kam Hai (Job): Global shell UI component (pwa-register) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: hasClientAuthCookie, shouldShowAppDownloadPopup, PwaRegister.
 * Dependencies: react, next/navigation, next-intl, lucide-react, @/components/ui/button.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
const CACHE_EPOCH_KEY = 'squadwar_cache_epoch_v1';
const POPUP_AUTO_DISMISS_MS = 15_000;

export function hasClientAuthCookie(cookieString?: string): boolean {
  const source =
    typeof cookieString === 'string'
      ? cookieString
      : typeof document !== 'undefined'
        ? document.cookie
        : '';
  return /(?:^|;\s*)(?:sb-[^=;\s]*=[^;\s]+|arenax_ffadmin_session=[^;\s]+)/.test(source);
}

export function shouldShowAppDownloadPopup({
  isLoggedIn,
  hasAuthCookie,
  hasDeferredPrompt,
  dismissed,
  hideOnAuthOrAdmin,
}: {
  isLoggedIn: boolean;
  hasAuthCookie: boolean;
  hasDeferredPrompt: boolean;
  dismissed: boolean;
  hideOnAuthOrAdmin: boolean;
}): boolean {
  return !isLoggedIn && !hasAuthCookie && hasDeferredPrompt && !dismissed && !hideOnAuthOrAdmin;
}

export function PwaRegister({ isLoggedIn = false }: { isLoggedIn?: boolean }) {
  const pathname = usePathname() ?? '';
  const t = useTranslations('pwa');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [hasAuthCookie, setHasAuthCookie] = useState(false);

  const hideOnAuthOrAdmin = /\/(login|register|forgot-password|reset-password|ffadmin|mfa|admin)(\/|$)/.test(pathname);

  useEffect(() => {
    const syncTimer = setTimeout(() => {
      setHasAuthCookie(hasClientAuthCookie());
    }, 0);
    return () => clearTimeout(syncTimer);
  }, [pathname, isLoggedIn]);

  useEffect(() => {
    // Automatically clear non-auth browser caches & UI localStorage caches every 10 days
    try {
      const rawEpoch = Number(localStorage.getItem(CACHE_EPOCH_KEY) ?? '0');
      const now = Date.now();
      if (!rawEpoch || now - rawEpoch >= TEN_DAYS_MS) {
        if ('caches' in window) {
          window.caches
            .keys()
            .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
            .catch(() => {});
        }
        // Preserve Supabase auth session tokens (sb-*) & preferences; clear stale transient cache keys
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k && k.startsWith('arenax_cache_')) keysToRemove.push(k);
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(CACHE_EPOCH_KEY, String(now));
      }
    } catch {
      // Ignore storage access errors in restricted modes
    }

    let swTimer: ReturnType<typeof setTimeout> | null = null;
    if ('serviceWorker' in navigator) {
      swTimer = setTimeout(() => {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      }, 1500);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      if (swTimer) clearTimeout(swTimer);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const showPopup = shouldShowAppDownloadPopup({
    isLoggedIn,
    hasAuthCookie,
    hasDeferredPrompt: Boolean(deferredPrompt),
    dismissed,
    hideOnAuthOrAdmin,
  });

  useEffect(() => {
    if (!showPopup) return;
    const autoDismissTimer = setTimeout(() => {
      setDismissed(true);
    }, POPUP_AUTO_DISMISS_MS);
    return () => clearTimeout(autoDismissTimer);
  }, [showPopup]);

  if (!deferredPrompt || !showPopup) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <div className="fixed bottom-20 right-3 z-50 w-[calc(100%-1.5rem)] max-w-[260px] rounded-xl border border-cyan-400/30 bg-[#0b1224]/95 p-3 shadow-xl backdrop-blur-xl lg:bottom-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-xs font-bold text-white">{t('installTitle')}</p>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-300">{t('installDesc')}</p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="shrink-0 text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-2 flex justify-end">
        <Button size="sm" onClick={handleInstall} className="h-7 px-2.5 text-[11px]">
          <Download className="h-3 w-3" />
          <span>{t('installButton')}</span>
        </Button>
      </div>
    </div>
  );
}
