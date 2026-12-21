/**
 * File: src/app/[locale]/dashboard/notifications/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/notifications.
 * Controls Features: @/features/auth/session, @/features/notifications/service, @/components/dashboard/notifications-client.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, DashboardNotificationsPage.
 * Dependencies: @/features/auth/session, @/features/notifications/service, @/components/dashboard/notifications-client.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { getAuthSessionContext } from '@/features/auth/session';
import { getUserNotifications } from '@/features/notifications/service';
import { NotificationsClient } from '@/components/dashboard/notifications-client';

export const dynamic = 'force-dynamic';

export default async function DashboardNotificationsPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const items = await getUserNotifications(session.user.id);
  return <NotificationsClient items={items} />;
}
