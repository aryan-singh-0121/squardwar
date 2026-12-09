import { getAuthSessionContext } from '@/features/auth/session';
import { ProfileForm } from '@/components/dashboard/profile-form';
import { getUserAdminControl } from '@/features/admin/user-controls';

export const dynamic = 'force-dynamic';

export default async function DashboardProfilePage() {
  const session = await getAuthSessionContext();
  if (!session.profile || !session.user) return null;

  const userControl = await getUserAdminControl(session.user.id);

  return (
    <ProfileForm
      profile={session.profile}
      verifiedEmail={session.user.email}
      verifiedPhone={session.user.phone}
      userCode={userControl.user_code}
    />
  );
}
