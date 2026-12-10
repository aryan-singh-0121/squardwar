'use client';

import { useEffect, useId, useState } from 'react';
import { BellRing, X, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

const POPUP_AUTO_DISMISS_MS = 40_000;

export function NotificationPopupManager({ userId }: { userId?: string }) {
  const [livePopup, setLivePopup] = useState<{ title: string; body: string; href: string } | null>(null);
  const [askPush, setAskPush] = useState(false);
  const instanceId = useId().replace(/:/g, '');

  useEffect(() => {
    if (!askPush) return;
    const autoDismiss = setTimeout(() => {
      try {
        sessionStorage.setItem('ax_push_prompt_dismissed', '1');
      } catch {
        // Ignore sessionStorage unavailable
      }
      setAskPush(false);
    }, POPUP_AUTO_DISMISS_MS);
    return () => clearTimeout(autoDismiss);
  }, [askPush]);

  useEffect(() => {
    if (!livePopup) return;
    const autoDismiss = setTimeout(() => {
      setLivePopup(null);
    }, POPUP_AUTO_DISMISS_MS);
    return () => clearTimeout(autoDismiss);
  }, [livePopup]);

  useEffect(() => {
    if (!userId) return;

    // Check push permission once
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default' &&
      Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
    ) {
      const dismissed = sessionStorage.getItem('ax_push_prompt_dismissed');
      if (!dismissed) {
        const timer = setTimeout(() => setAskPush(true), 2500);
        return () => clearTimeout(timer);
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    const triggerReminders = () => {
      try {
        const last = Number(sessionStorage.getItem('ax_reminder_checked_at') ?? '0');
        if (Date.now() - last < 300_000) return;
        sessionStorage.setItem('ax_reminder_checked_at', String(Date.now()));
      } catch {
        // Ignore sessionStorage unavailable
      }
      fetch('/api/v1/cron/match-reminders', { method: 'POST' }).catch(() => {});
    };

    const initialTimer = setTimeout(triggerReminders, 15_000);
    const interval = setInterval(triggerReminders, 300_000);

    const { configured } = getSupabasePublicConfig();
    if (!configured) {
      return () => {
        clearTimeout(initialTimer);
        clearInterval(interval);
      };
    }

    const supabase = createBrowserSupabaseClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;

    try {
      channel = supabase
        .channel(`popup-alerts-${userId}-${instanceId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as { title_en?: string; message_en?: string; type?: string };
            const href =
              row.type === 'room_released' || row.type === 'match_reminder'
                ? '/dashboard/tickets'
                : '/dashboard/notifications';

            setLivePopup({
              title: row.title_en || 'Squad War Live Alert',
              body: row.message_en || '',
              href,
            });
          }
        )
        .subscribe();
    } catch {
      // Prevent realtime client errors from crashing page rendering
    }

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      if (channel) {
        void supabase.removeChannel(channel).catch(() => {});
      }
    };
  }, [userId, instanceId]);

  const enablePushNow = async () => {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        const reg = await navigator.serviceWorker.ready;
        const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!;
        const padding = '='.repeat((4 - (vapidKey.length % 4)) % 4);
        const base64 = (vapidKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const keyBytes = new Uint8Array(rawData.length);
        for (let i = 0; i < rawData.length; ++i) keyBytes[i] = rawData.charCodeAt(i);
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        });
        const json = sub.toJSON();
        await fetch('/api/v1/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
        toast.success('20-min pre-match & room alerts enabled!');
      }
    } catch {
      toast.error('Unable to activate push alerts in this browser.');
    } finally {
      setAskPush(false);
    }
  };

  if (livePopup) {
    return (
      <div className="fixed bottom-4 left-4 z-50 w-[min(92vw,380px)] rounded-2xl border border-cyan-400/50 bg-[#071024]/95 p-4 shadow-2xl backdrop-blur-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-cyan-300">
            <Sparkles className="h-4 w-4" />
            <span className="font-mono text-xs font-bold uppercase">MATCH NOTIFICATION</span>
          </div>
          <button
            type="button"
            onClick={() => setLivePopup(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h4 className="mt-2 font-display text-lg font-bold text-white">{livePopup.title}</h4>
        <p className="mt-1 text-xs text-slate-300">{livePopup.body}</p>
        <div className="mt-3 flex justify-end">
          <Button size="sm" asChild onClick={() => setLivePopup(null)}>
            <Link href={livePopup.href}>Open Now</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (askPush) {
    return (
      <div className="fixed bottom-4 left-4 z-50 w-[min(92vw,380px)] rounded-2xl border border-violet-400/40 bg-[#0b1024]/95 p-4 shadow-2xl backdrop-blur-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-violet-300">
            <BellRing className="h-4 w-4" />
            <span className="font-display text-base font-bold text-white">Enable Match Push Alerts</span>
          </div>
          <button
            type="button"
            onClick={() => {
              sessionStorage.setItem('ax_push_prompt_dismissed', '1');
              setAskPush(false);
            }}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 text-xs text-slate-300">
          Get popup & push alerts 1 hour before match start (every 20 mins), plus instant Room ID & Payout updates.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              sessionStorage.setItem('ax_push_prompt_dismissed', '1');
              setAskPush(false);
            }}
          >
            Later
          </Button>
          <Button size="sm" onClick={enablePushNow}>
            Enable Alerts
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
