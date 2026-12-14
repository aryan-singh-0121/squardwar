import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { AccountLinkingPanel } from '@/components/dashboard/account-linking';

export const dynamic = 'force-dynamic';

export default async function DashboardSettingsPage() {
  const session = await getAuthSessionContext();
  if (!session.user) return null;

  const supabase = await createServerSupabaseClient();
  const [{ data: profileExtra }, siteSettings] = await Promise.all([
    supabase
      ? supabase
          .from('profiles')
          .select('referral_code')
          .eq('id', session.user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    getPublishedSiteSettings(false),
  ]);

  return (
    <AccountLinkingPanel
      userId={session.user.id}
      username={session.profile?.username ?? 'player'}
      currentFullName={session.profile?.full_name ?? ''}
      currentGameNickname={session.profile?.game_nickname ?? ''}
      currentFreefireUid={session.profile?.freefire_uid ?? ''}
      identityVerified={Boolean(session.profile?.identity_verified)}
      identityLocked={Boolean(session.profile?.identity_locked)}
      referralCode={profileExtra?.referral_code ?? undefined}
      currentEmail={session.user.email}
      currentPhone={session.user.phone}
      identities={session.user.identities ?? []}
      isAdmin={isAnyAdmin(session.roles)}
      siteSettings={siteSettings}
    />
  );
}
