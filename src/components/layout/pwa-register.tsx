'use client';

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
const POPUP_AUTO_DISMISS_MS = 40_000;

export function PwaRegister() {
  const pathname = usePathname() ?? '';
  const t = useTranslations('pwa');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const hideOnAuthOrAdmin = /\/(login|register|forgot-password|reset-password|ffadmin|mfa|admin)(\/|$)/.test(pathname);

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

  useEffect(() => {
    if (!deferredPrompt || dismissed || hideOnAuthOrAdmin) return;
    const autoDismissTimer = setTimeout(() => {
      setDismissed(true);
    }, POPUP_AUTO_DISMISS_MS);
    return () => clearTimeout(autoDismissTimer);
  }, [deferredPrompt, dismissed, hideOnAuthOrAdmin]);

  if (!deferredPrompt || dismissed || hideOnAuthOrAdmin) return null;

  const handleInstall = async () => {
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-cyan-400/30 bg-[#0b1224]/95 p-4 shadow-2xl backdrop-blur-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="font-display text-base font-bold text-white">{t('installTitle')}</h4>
          <p className="mt-1 text-xs text-slate-300">{t('installDesc')}</p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex justify-end">
        <Button size="sm" onClick={handleInstall}>
          <Download className="h-3.5 w-3.5" />
          <span>{t('installButton')}</span>
        </Button>
      </div>
    </div>
  );
}
