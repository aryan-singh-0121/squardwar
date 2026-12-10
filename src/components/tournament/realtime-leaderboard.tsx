'use client';

import { useEffect, useId } from 'react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export function RealtimeLeaderboardListener() {
  const router = useRouter();
  const instanceId = useId().replace(/:/g, '');

  useEffect(() => {
    const { configured } = getSupabasePublicConfig();
    if (!configured) return;

    const supabase = createBrowserSupabaseClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;

    try {
      channel = supabase
        .channel(`arenax-leaderboard-live-${instanceId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'match_results' },
          () => {
            router.refresh();
          }
        )
        .subscribe();
    } catch {
      // Ignore realtime client errors
    }

    return () => {
      if (channel) {
        void supabase.removeChannel(channel).catch(() => {});
      }
    };
  }, [router, instanceId]);

  return null;
}
