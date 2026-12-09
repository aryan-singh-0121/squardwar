import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { AccountLinkingPanel } from '@/components/dashboard/account-linking';

export const dynamic = 'force-dynamic';

export default async function DashboardSettingsPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  return (
    <AccountLinkingPanel
      userId={session.user.id}
      username={session.profile?.username ?? 'player'}
      currentEmail={session.user.email}
      currentPhone={session.user.phone}
      identities={session.user.identities ?? []}
      isAdmin={isAnyAdmin(session.roles)}
    />
  );
}
