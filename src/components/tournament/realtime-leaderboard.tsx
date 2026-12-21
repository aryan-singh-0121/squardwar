'use client';

/**
 * File: src/components/tournament/realtime-leaderboard.tsx
 * Purpose: Tournament UI client component handling lobby cards, filtering, seat maps, or enrollment.
 * Exports: RealtimeLeaderboardListener.
 * Key internal imports: @/i18n/navigation, @/lib/supabase/env.
 * Client Component ('use client') | Hooks: useEffect, useRouter.
 * Scope: Rendered on /, /tournaments, /[slug] detail pages, and mode-specific SEO landing views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect, useId, useRef } from 'react';
import { useRouter } from '@/i18n/navigation';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export function RealtimeLeaderboardListener() {
  const router = useRouter();
  const instanceId = useId().replace(/:/g, '');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const { configured } = getSupabasePublicConfig();
    if (!configured) return;

    let cancelled = false;
    let activeCleanup: (() => void) | null = null;
    let startTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (cancelled) return;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        if (!cancelled) router.refresh();
      }, 1000);
    };

    startTimer = setTimeout(() => {
      void import('@/lib/supabase/client')
        .then(({ createBrowserSupabaseClient }) => {
          if (cancelled) return;
          const supabase = createBrowserSupabaseClient();
          const channel = supabase
            .channel(`arenax-leaderboard-live-${instanceId}`)
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'match_results' },
              scheduleRefresh
            )
            .subscribe();
          activeCleanup = () => {
            void supabase.removeChannel(channel).catch(() => {});
          };
        })
        .catch(() => {});
    }, 2500);

    return () => {
      cancelled = true;
      if (startTimer) clearTimeout(startTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (activeCleanup) activeCleanup();
    };
  }, [router, instanceId]);

  return null;
}
