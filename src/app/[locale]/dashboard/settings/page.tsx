/**
 * File: src/app/[locale]/dashboard/settings/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/settings.
 * Controls Features: @/features/auth/session, @/lib/permissions/roles, @/features/admin/user-controls.
 * Additional Controls: @/features/website-editor/service, @/components/dashboard/profile-settings-hub.
 * Exports: dynamic, DashboardSettingsPage.
 * Dependencies: @/features/auth/session, @/lib/permissions/roles, @/features/admin/user-controls, @/features/website-editor/service, @/components/dashboard/profile-settings-hub.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { ensureUniqueUserCode } from '@/features/admin/user-controls';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { ProfileSettingsHub } from '@/components/dashboard/profile-settings-hub';

export const dynamic = 'force-dynamic';

export default async function DashboardSettingsPage() {
  const session = await getAuthSessionContext();
  if (!session.profile || !session.user) return null;

  const [userCode, siteSettings] = await Promise.all([
    ensureUniqueUserCode(session.user.id),
    getPublishedSiteSettings(false),
  ]);

  const isGoogleLinked =
    session.user.app_metadata?.provider === 'google' ||
    Boolean(session.user.app_metadata?.providers?.includes('google')) ||
    (session.user.identities ?? []).some((i) => i.provider === 'google');

  return (
    <ProfileSettingsHub
      initialSection="settings"
      profile={session.profile}
      userCode={userCode}
      verifiedEmail={session.user.email}
      verifiedPhone={session.user.phone}
      identities={session.user.identities ?? []}
      isAdmin={isAnyAdmin(session.roles)}
      isGoogleLinked={isGoogleLinked}
      siteSettings={siteSettings}
    />
  );
}
