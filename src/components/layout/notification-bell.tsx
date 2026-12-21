'use client';

/**
 * File: src/components/layout/notification-bell.tsx
 * Kya Kam Hai (Job): Global shell UI component (notification-bell) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: @/i18n/navigation, @/lib/supabase/client, @/lib/supabase/env.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: LiveNotificationBell.
 * Dependencies: react, lucide-react, sonner, @/i18n/navigation, @/lib/supabase/client (+1 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useId, useState } from 'react';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';

export function LiveNotificationBell({
  userId,
  initialUnread = 0,
}: {
  userId: string;
  initialUnread?: number;
}) {
  const [unread, setUnread] = useState(initialUnread);
  const instanceId = useId().replace(/:/g, '');

  useEffect(() => {
    const { configured } = getSupabasePublicConfig();
    if (!configured || !userId) return;

    const supabase = createBrowserSupabaseClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;

    try {
      channel = supabase
        .channel(`user-notifications-${userId}-${instanceId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            setUnread((c) => c + 1);
            const row = payload.new as { title_en?: string; message_en?: string };
            toast.info(row.title_en || 'New Squad War Notification', {
              description: row.message_en,
            });
          }
        )
        .subscribe();
    } catch {
      // Prevent realtime client state errors from crashing the layout shell
    }

    return () => {
      if (channel) {
        void supabase.removeChannel(channel).catch(() => {});
      }
    };
  }, [userId, instanceId]);

  return (
    <Link
      href="/dashboard/notifications"
      aria-label="Notifications"
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
    >
      <Bell className="h-4 w-4 text-cyan-400" />
      {unread > 0 && (
        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}
