'use client';

/**
 * File: src/components/realtime/live-sync-listener.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (live-sync-listener) used across Squad War screens.
 * Controls Features: @/i18n/navigation, @/lib/supabase/env.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: LiveSyncTarget, LiveSyncListener.
 * Dependencies: react, @/i18n/navigation, @/lib/supabase/env.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useId, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export interface LiveSyncTarget {
  table: string;
  schema?: string;
  filter?: string;
}

const FOCUS_REFRESH_COOLDOWN_MS = 60_000;

/**
 * Lightweight Supabase Realtime + foreground refresh listener.
 * Dynamically loads the Supabase Realtime client after browser idle so public initial
 * JS execution and LCP are never blocked by the auth/realtime SDK bundle.
 */
export function LiveSyncListener({
  targets,
  pollIntervalMs = 120_000,
  refreshOnFocus = true,
}: {
  targets: LiveSyncTarget[];
  pollIntervalMs?: number;
  refreshOnFocus?: boolean;
}) {
  const router = useRouter();
  const instanceId = useId().replace(/:/g, '');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefreshRef = useRef(0);
  const targetsKey = JSON.stringify(targets);

  useEffect(() => {
    const parsedTargets = JSON.parse(targetsKey) as LiveSyncTarget[];
    if (parsedTargets.length === 0) return;

    let cancelled = false;
    let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
    let realtimeSubscribed = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let idleCallbackId: number | null = null;

    const triggerRefresh = (force = false) => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastRefreshRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        if (cancelled) return;
        lastRefreshRef.current = Date.now();
        router.refresh();
      }, 280);
    };

    const connectRealtimeAfterIdle = () => {
      const { configured } = getSupabasePublicConfig();
      if (!configured || cancelled) return;

      void import('@/lib/supabase/client')
        .then(({ createBrowserSupabaseClient }) => {
          if (cancelled) return;
          const supabase = createBrowserSupabaseClient();
          let ch = supabase.channel(`sqw-live-${instanceId}`);
          for (const t of parsedTargets) {
            ch = ch.on(
              'postgres_changes',
              {
                event: '*',
                schema: t.schema ?? 'public',
                table: t.table,
                ...(t.filter ? { filter: t.filter } : {}),
              },
              () => triggerRefresh(true)
            );
          }
          const subscribed = ch.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              realtimeSubscribed = true;
            }
          });
          activeChannel = {
            unsubscribe: () => supabase.removeChannel(subscribed),
          };
        })
        .catch(() => {
          // Realtime socket errors never crash UI
        });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      idleCallbackId = win.requestIdleCallback(
        () => {
          idleTimer = setTimeout(connectRealtimeAfterIdle, 600);
        },
        { timeout: 2200 }
      );
    } else {
      idleTimer = setTimeout(connectRealtimeAfterIdle, 1800);
    }

    const onFocus = () => {
      if (refreshOnFocus) triggerRefresh(false);
    };
    const onVisibility = () => {
      if (refreshOnFocus && document.visibilityState === 'visible') triggerRefresh(false);
    };

    if (refreshOnFocus && typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
    }

    // When Realtime WebSocket is live, back off polling so tabs don't spam router.refresh()
    const effectivePollMs =
      pollIntervalMs > 0 ? Math.max(pollIntervalMs, 45_000) : 0;

    const pollTimer =
      effectivePollMs > 0
        ? setInterval(() => {
            if (realtimeSubscribed) {
              // Skip backup poll while Realtime push channel is healthy and recent refresh ran within 2m
              if (Date.now() - lastRefreshRef.current < 120_000) return;
            }
            triggerRefresh(false);
          }, effectivePollMs)
        : null;

    return () => {
      cancelled = true;
      if (idleCallbackId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleCallbackId);
      }
      if (idleTimer) clearTimeout(idleTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (pollTimer) clearInterval(pollTimer);
      if (refreshOnFocus && typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
      }
      if (activeChannel) {
        void activeChannel.unsubscribe().catch(() => {});
      }
    };
  }, [router, instanceId, targetsKey, pollIntervalMs, refreshOnFocus]);

  return null;
}
