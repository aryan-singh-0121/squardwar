/**
 * File: src/lib/notifications/push-sender.ts
 * Purpose: Core library utility (notifications) providing security, caching, external API, or validation primiti...
 * Exports: WebPushPayload, WebPushDispatchResult, sendWebPushToUsers.
 * DB tables: push_subscriptions.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import webpush from 'web-push';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface WebPushDispatchResult {
  configured: boolean;
  sent: number;
  failed: number;
  reason?: string;
}

function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@arenax.gg';

  return {
    publicKey,
    privateKey,
    subject,
    configured: publicKey.length > 10 && privateKey.length > 10,
  };
}

export async function sendWebPushToUsers(
  userIds: string[],
  payload: WebPushPayload
): Promise<WebPushDispatchResult> {
  if (userIds.length === 0) {
    return { configured: true, sent: 0, failed: 0 };
  }

  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return {
      configured: false,
      sent: 0,
      failed: 0,
      reason: 'VAPID keys are not configured in environment variables.',
    };
  }

  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return {
      configured: false,
      sent: 0,
      failed: 0,
      reason: 'SUPABASE_SERVICE_ROLE_KEY is required to query push subscriptions.',
    };
  }

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const { data: subscriptions } = await serviceClient
    .from('push_subscriptions')
    .select('id, endpoint, subscription_keys')
    .in('user_id', userIds);

  if (!subscriptions || subscriptions.length === 0) {
    return { configured: true, sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      const keys = sub.subscription_keys as { p256dh?: string; auth?: string } | null;
      if (!keys?.p256dh || !keys?.auth) {
        failed += 1;
        return;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: keys.p256dh, auth: keys.auth },
          },
          JSON.stringify({
            title: payload.title,
            body: payload.body,
            url: payload.url ?? '/en/dashboard/notifications',
            tag: payload.tag ?? 'arenax-alert',
          })
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await serviceClient.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return { configured: true, sent, failed };
}
