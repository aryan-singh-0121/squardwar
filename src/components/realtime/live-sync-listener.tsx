'use client';

import { useEffect, useId, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export interface LiveSyncTarget {
  table: string;
  schema?: string;
  filter?: string;
}

/**
 * Lightweight Supabase Realtime + foreground refresh listener.
 * Refreshes the active Next.js App Router payload immediately when watched
 * database tables change, on window focus recovery, or on a slow fallback interval.
 */
export function LiveSyncListener({
  targets,
  pollIntervalMs = 30_000,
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

    const triggerRefresh = (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastRefreshRef.current < 1200) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        lastRefreshRef.current = Date.now();
        router.refresh();
      }, 280);
    };

    const { configured } = getSupabasePublicConfig();
    const supabase = configured ? createBrowserSupabaseClient() : null;
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

    if (supabase) {
      try {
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
        channel = ch.subscribe();
      } catch {
        // Realtime socket errors never crash UI
      }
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

    const pollTimer =
      pollIntervalMs > 0
        ? setInterval(() => {
            triggerRefresh(false);
          }, pollIntervalMs)
        : null;

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (pollTimer) clearInterval(pollTimer);
      if (refreshOnFocus && typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibility);
      }
      if (supabase && channel) {
        void supabase.removeChannel(channel).catch(() => {});
      }
    };
  }, [router, instanceId, targetsKey, pollIntervalMs, refreshOnFocus]);

  return null;
}
