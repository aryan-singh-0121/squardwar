'use client';

import { useState } from 'react';
import { Settings, User } from 'lucide-react';
import type { Profile, SiteSettings } from '@/types/database';
import { ProfileForm } from '@/components/dashboard/profile-form';
import { AccountLinkingPanel } from '@/components/dashboard/account-linking';

export function ProfileSettingsHub({
  initialSection = 'profile',
  profile,
  userCode,
  verifiedEmail,
  verifiedPhone,
  identities = [],
  isAdmin = false,
  isGoogleLinked = false,
  siteSettings,
}: {
  initialSection?: 'profile' | 'settings';
  profile: Profile;
  userCode?: string;
  verifiedEmail?: string;
  verifiedPhone?: string;
  identities?: Array<{ provider?: string; identity_id?: string }>;
  isAdmin?: boolean;
  isGoogleLinked?: boolean;
  siteSettings?: SiteSettings;
}) {
  const [section, setSection] = useState<'profile' | 'settings'>(initialSection);

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl border border-white/10 bg-[#080C18] p-1">
        <button
          type="button"
          onClick={() => setSection('profile')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
            section === 'profile'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <User className="h-3.5 w-3.5" />
          <span>My Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('settings')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition ${
            section === 'settings'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Settings &amp; Support</span>
        </button>
      </div>

      {section === 'profile' ? (
        <ProfileForm
          profile={profile}
          verifiedEmail={verifiedEmail}
          verifiedPhone={verifiedPhone}
          userCode={userCode}
          isGoogleLinked={isGoogleLinked}
          onOpenSettings={() => setSection('settings')}
        />
      ) : (
        <AccountLinkingPanel
          userId={profile.id}
          username={profile.username}
          currentFullName={profile.full_name ?? ''}
          currentGameNickname={profile.game_nickname ?? ''}
          currentFreefireUid={profile.freefire_uid ?? ''}
          identityVerified={Boolean(profile.identity_verified)}
          identityLocked={Boolean(profile.identity_locked)}
          referralCode={profile.referral_code ?? undefined}
          currentEmail={verifiedEmail}
          currentPhone={verifiedPhone}
          identities={identities}
          isAdmin={isAdmin}
          siteSettings={siteSettings}
        />
      )}
    </div>
  );
}
