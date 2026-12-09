'use client';

import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export function RealtimeLeaderboardListener() {
  const router = useRouter();

  useEffect(() => {
    const { configured } = getSupabasePublicConfig();
    if (!configured) return;

    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel('arenax-leaderboard-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_results' },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
