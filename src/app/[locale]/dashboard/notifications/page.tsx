/**
 * File: src/app/[locale]/dashboard/notifications/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/dashboard/notifications.
 * Exports: dynamic, DashboardNotificationsPage.
 * Key internal imports: @/features/auth/session, @/features/notifications/service, @/components/dashboa...
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
