'use client';

/**
 * File: src/components/dashboard/profile-settings-hub.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (profile-settings-hub) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/types/database, @/components/dashboard/profile-form, @/components/dashboard/account-linking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ProfileSettingsHub.
 * Dependencies: react, lucide-react, sonner, @/types/database, @/components/dashboard/profile-form (+1 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { Check, Copy, Crown, Settings, User } from 'lucide-react';
import { toast } from 'sonner';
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
  const [copiedBannerId, setCopiedBannerId] = useState(false);

  const initials = (profile.full_name || profile.username || 'SW').slice(0, 2).toUpperCase();
  const isVerified = Boolean(profile.identity_verified);

  const copyBannerId = () => {
    if (!userCode) return;
    navigator.clipboard?.writeText(userCode);
    setCopiedBannerId(true);
    toast.success(`Copied Player ID #${userCode}`);
    setTimeout(() => setCopiedBannerId(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Top Gold-Accented Player Identity Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#17130E] via-[#0E131F] to-[#1A140C] p-4 shadow-[0_0_28px_-12px_rgba(245,158,11,0.45)]">
        <Crown
          aria-hidden="true"
          className="pointer-events-none absolute -right-2 top-1/2 h-20 w-20 -translate-y-1/2 -rotate-12 text-amber-400/10"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#090D16] ${
              isVerified ? 'border-emerald-400/80 shadow-[0_0_12px_rgba(52,211,153,0.3)]' : 'border-amber-400/70'
            }`}
          >
            {profile.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatar_url}
                alt={profile.username}
                width={56}
                height={56}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="font-display text-lg font-extrabold text-amber-300">{initials}</span>
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-display text-base font-bold text-white sm:text-lg">
                @{profile.username}
              </span>
              <button
                type="button"
                onClick={copyBannerId}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300 transition hover:bg-amber-500/25"
              >
                <span>ID #{userCode || '------'}</span>
                {copiedBannerId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
            <p className="text-xs text-slate-400">Permanent Squad War Player ID</p>
          </div>
        </div>
      </div>

      <div className="inline-flex rounded-full border border-white/10 bg-[#0B0F1A] p-1">
        <button
          type="button"
          onClick={() => setSection('profile')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
            section === 'profile'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <User className="h-3.5 w-3.5" />
          <span>My Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('settings')}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
            section === 'settings'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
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
          currentFfLevel={typeof profile.ff_level === 'number' ? profile.ff_level : null}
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
