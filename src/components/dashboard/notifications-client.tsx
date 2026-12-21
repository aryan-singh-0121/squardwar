'use client';

/**
 * File: src/components/dashboard/notifications-client.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (notifications-client) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/i18n/navigation, @/types/database, @/lib/utilities/cn.
 * Additional Controls: @/components/ui/card, @/components/ui/button, @/components/ui/badge.
 * Exports: NotificationsClient.
 * Endpoints: /api/v1/notifications, /api/v1/push/subscribe.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Bell, CheckCheck, BellRing, LifeBuoy } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import type { NotificationItem } from '@/types/database';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationsClient({ items }: { items: NotificationItem[] }) {
  const locale = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const visibleItems = onlyUnread ? items.filter((n) => !n.read_at) : items;

  const markAllRead = async () => {
    setBusy(true);
    try {
      await fetch('/api/v1/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      });
      toast.success('All notifications marked read.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const enableWebPush = async () => {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      toast.error('Web Push VAPID public key is not configured in .env.local.');
      return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      toast.error('Web Push is not supported by this browser.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast.error('Notification permission denied.');
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });
    const json = sub.toJSON();
    const res = await fetch('/api/v1/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
    });
    if (!res.ok) toast.error('Could not register push subscription.');
    else toast.success('Push notifications enabled on this device!');
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2.5 pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-bold text-white sm:text-xl">
          <Bell className="h-5 w-5 text-cyan-400" />
          <span>Notifications</span>
        </CardTitle>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => setOnlyUnread((u) => !u)}>
            {onlyUnread ? 'All' : 'Unread'}
          </Button>
          <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={enableWebPush}>
            <BellRing className="h-3.5 w-3.5 text-cyan-400" />
            <span>Push</span>
          </Button>
          <Button variant="secondary" size="sm" className="h-8 px-2.5 text-xs" disabled={busy} onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Mark Read</span>
          </Button>
          <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" asChild>
            <Link href="/dashboard/support">
              <LifeBuoy className="h-3.5 w-3.5 text-amber-400" />
              <span>Support</span>
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {visibleItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No notifications yet.</p>
        ) : (
          visibleItems.map((n) => (
            <div
              key={n.id}
              className={`rounded-xl border px-3.5 py-3 transition ${
                n.read_at
                  ? 'border-slate-800 bg-slate-950/40'
                  : 'border-cyan-400/35 bg-cyan-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-white">
                  {pickLocalized(locale, n.title_en, n.title_hi)}
                </p>
                <Badge variant={n.read_at ? 'muted' : 'default'} className="h-5 px-1.5 text-[10px]">
                  {n.read_at ? 'Read' : 'New'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                {pickLocalized(locale, n.message_en, n.message_hi)}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-slate-500" suppressHydrationWarning>
                {formatDateTime(n.created_at, locale)}
              </p>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
