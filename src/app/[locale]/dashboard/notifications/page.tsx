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
