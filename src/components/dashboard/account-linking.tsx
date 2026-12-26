'use client';

/**
 * File: src/components/dashboard/account-linking.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (account-linking) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/lib/supabase/client, @/i18n/navigation, @/lib/utilities/posters.
 * Additional Controls: @/lib/constants/app-download, @/types/database, @/components/ui/card.
 * Exports: AccountLinkingPanel.
 * Endpoints: /api/v1/freefire/player, /api/v1/profile.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import {
  Mail,
  Smartphone,
  KeyRound,
  Globe,
  Camera,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Gamepad2,
  SearchCheck,
  ChevronDown,
  ChevronUp,
  Gift,
  Headphones,
  BookOpen,
  Download,
  ExternalLink,
  LogOut,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getFreeFireUidChangeWindow } from '@/lib/freefire/uid-utils';
import { Link, useRouter } from '@/i18n/navigation';
import { ARENAX_CHARACTERS, resolveDefaultPlayerAvatar } from '@/lib/utilities/posters';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import type { Profile, SiteSettings } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MfaPanel } from '@/components/auth/mfa-panel';
import { ReferralRewardsPanel } from '@/components/dashboard/referral-rewards-panel';

type SettingsAccordionKey = 'profile' | 'security' | 'refer' | 'support' | 'policy' | null;

export function AccountLinkingPanel({
  userId,
  username,
  currentFullName = '',
  currentGameNickname = '',
  currentFreefireUid = '',
  currentFfLevel = null,
  currentFfUidUpdatedAt = null,
  identityVerified = false,
  identityLocked = false,
  referralCode,
  currentEmail,
  currentPhone,
  identities = [],
  isAdmin = false,
  siteSettings,
  onProfileUpdated,
}: {
  userId?: string;
  username?: string;
  currentFullName?: string;
  currentGameNickname?: string;
  currentFreefireUid?: string;
  currentFfLevel?: number | null;
  currentFfUidUpdatedAt?: string | null;
  identityVerified?: boolean;
  identityLocked?: boolean;
  referralCode?: string;
  currentEmail?: string;
  currentPhone?: string;
  identities?: Array<{ provider?: string; identity_id?: string }>;
  isAdmin?: boolean;
  siteSettings?: SiteSettings;
  onProfileUpdated?: (updated: Partial<Profile>) => void;
}) {
  const locale = useLocale();
  const router = useRouter();

  const avatarStorageKey = userId ? `arenax_local_avatar_${userId}` : 'arenax_local_avatar_guest';

  const [openSection, setOpenSection] = useState<SettingsAccordionKey>(null);
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState(currentFullName);
  const [gameNickname, setGameNickname] = useState(currentGameNickname);
  const [freefireUid, setFreefireUid] = useState(currentFreefireUid);
  const [savedFfUid, setSavedFfUid] = useState(currentFreefireUid.trim());
  const [savedFfNick, setSavedFfNick] = useState(currentGameNickname.trim());
  const [savedFfLevel, setSavedFfLevel] = useState<number | null>(
    typeof currentFfLevel === 'number' ? currentFfLevel : null
  );
  const [lockedFfLevel, setLockedFfLevel] = useState<number | null>(
    typeof currentFfLevel === 'number' ? currentFfLevel : null
  );
  const [uidUpdatedAt, setUidUpdatedAt] = useState<string | null>(currentFfUidUpdatedAt);
  const [savedFullName, setSavedFullName] = useState(currentFullName.trim());
  const ffRegion = 'IND';
  const [checkingUid, setCheckingUid] = useState(false);
  const [apiLookupFallback, setApiLookupFallback] = useState(false);
  const [failedUidChecks, setFailedUidChecks] = useState<Record<string, string>>({});
  const [uidVerificationToken, setUidVerificationToken] = useState<{
    uid: string;
    region: string;
    token: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const hasGoogleIdentity = identities.some((i) => i.provider === 'google');
  const lockFullName = identityLocked && Boolean(savedFullName);
  const uidWindow = getFreeFireUidChangeWindow(uidUpdatedAt, savedFfUid);
  const uidOnCooldown = Boolean(savedFfUid) && uidWindow.cooldownActive;
  const cleanDraftUid = freefireUid.replace(/\D/g, '').slice(0, 15);
  const isChangingUid = Boolean(savedFfUid) && cleanDraftUid !== savedFfUid;
  const isNewUidVerified = Boolean(
    uidVerificationToken &&
      uidVerificationToken.uid === cleanDraftUid &&
      uidVerificationToken.region === ffRegion
  );
  const lockGameNick = Boolean(savedFfUid) && !isChangingUid && Boolean(savedFfNick);
  const lockFfUid = uidOnCooldown;
  const allGameFieldsLocked = lockFullName && lockGameNick && uidOnCooldown;

  const toggleSection = (key: Exclude<SettingsAccordionKey, null>) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem(avatarStorageKey);
        if (stored) setLocalAvatar(stored);
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [avatarStorageKey]);

  const handleVerifyUidInSettings = async () => {
    if (lockFfUid) return;
    const cleanUid = freefireUid.replace(/\D/g, '').slice(0, 15);
    if (cleanUid.length < 8 || cleanUid.length > 15) {
      toast.error('Enter a valid 8 to 15 digit Free Fire UID first.');
      return;
    }
    if (savedFfUid && cleanUid === savedFfUid) {
      toast.info('Enter a different 8–15 digit Free Fire UID to change it.');
      return;
    }
    const cacheKey = `${ffRegion}:${cleanUid}`;
    const cachedFailed = failedUidChecks[cacheKey];
    if (cachedFailed) {
      toast.error(cachedFailed);
      return;
    }
    setCheckingUid(true);
    try {
      const intentParam = savedFfUid ? '&intent=profile_change' : '';
      const res = await fetch(
        `/api/v1/freefire/player?uid=${encodeURIComponent(cleanUid)}&region=${encodeURIComponent(ffRegion)}${intentParam}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        if ((data?.code === 'UID_ALREADY_LOCKED' || data?.code === 'UID_CHANGE_COOLDOWN') && data.lockedUid) {
          const boundUid = String(data.lockedUid).replace(/\D/g, '').slice(0, 15);
          const boundNick = typeof data.lockedNickname === 'string' ? data.lockedNickname.trim() : '';
          setSavedFfUid(boundUid);
          setFreefireUid(boundUid);
          if (boundNick) {
            setSavedFfNick(boundNick);
            setGameNickname(boundNick);
          }
          if (typeof data.lockedLevel === 'number') {
            setSavedFfLevel(data.lockedLevel);
            setLockedFfLevel(data.lockedLevel);
          }
          if (typeof data.nextChangeAt === 'string') {
            const estMs = Date.parse(data.nextChangeAt) - 7 * 24 * 60 * 60 * 1000;
            if (Number.isFinite(estMs)) setUidUpdatedAt(new Date(estMs).toISOString());
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          router.refresh();
        } else {
          const errMsg = data?.error || 'Could not verify Free Fire UID';
          setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: errMsg }));
        }
        toast.error(data?.error || 'Could not verify Free Fire UID');
        return;
      }
      if (typeof data.level === 'number' && data.level >= 1) {
        setSavedFfLevel(data.level);
      } else {
        setSavedFfLevel(null);
      }
      if (typeof data.verificationToken === 'string') {
        setUidVerificationToken({
          uid: String(data.uid || cleanUid),
          region: ffRegion,
          token: data.verificationToken,
        });
      }
      if (data.found && data.isBanned) {
        setUidVerificationToken(null);
        toast.error(data.message || 'This Free Fire UID is flagged as banned.');
        return;
      }
      if (data.found && data.nickname) {
        const nextUid = String(data.uid || cleanUid).replace(/\D/g, '').slice(0, 15);
        const nextNick = String(data.nickname).trim();
        setFreefireUid(nextUid);
        setGameNickname(nextNick);
        if (data.pendingProfileChange) {
          toast.success(
            `Verified ${nextNick}${data.level ? ` (Lv.${data.level})` : ''} — click Save to apply change (1x/7 days)`
          );
        } else if (data.uidLocked) {
          setSavedFfUid(nextUid);
          setSavedFfNick(nextNick);
          if (typeof data.level === 'number') setLockedFfLevel(data.level);
          onProfileUpdated?.({
            freefire_uid: nextUid,
            game_nickname: nextNick,
            ff_level: typeof data.level === 'number' ? data.level : null,
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          toast.success(
            `Verified & Locked UID ${nextUid}: ${nextNick}${data.level ? ` (Lv.${data.level})` : ''}`
          );
          router.refresh();
        }
      } else {
        if (!savedFfUid && (!data.apiConfigured || /quota|limit|timed out|unavailable/i.test(String(data.message ?? '')))) {
          setApiLookupFallback(true);
          toast.info(data.message || 'Check UID again or enter IGN.');
        } else {
          const notFoundMsg = data.message || 'Free Fire UID was not found.';
          setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: notFoundMsg }));
          toast.error(notFoundMsg);
        }
      }
    } finally {
      setCheckingUid(false);
    }
  };

  const handleSaveGameProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (allGameFieldsLocked) {
      toast.info(`UID changes are locked for ${uidWindow.remainingLabel ?? '7 days'}.`);
      return;
    }
    if (isChangingUid) {
      if (cleanDraftUid.length < 8 || cleanDraftUid.length > 15) {
        toast.error('Enter a valid 8 to 15 digit Free Fire UID first.');
        return;
      }
      if (!isNewUidVerified) {
        toast.error('Click "Verify" first to verify your new Free Fire ID before saving.');
        return;
      }
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username || 'player',
          full_name: fullName.trim(),
          game_nickname: isChangingUid ? gameNickname.trim() : (savedFfNick || gameNickname.trim()),
          freefire_uid: cleanDraftUid,
          ff_level: isChangingUid ? savedFfLevel : lockedFfLevel,
          freefire_region: ffRegion,
          freefire_verification_token:
            uidVerificationToken &&
            uidVerificationToken.uid === cleanDraftUid &&
            uidVerificationToken.region === ffRegion
              ? uidVerificationToken.token
              : undefined,
          preferred_language: locale === 'hi' ? 'hi' : 'en',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not update game profile');
        return;
      }
      if (data?.profile) {
        const nextUid = String(data.profile.freefire_uid ?? cleanDraftUid).trim();
        const nextNick = String(data.profile.game_nickname ?? gameNickname).trim();
        const nextFullName = String(data.profile.full_name ?? fullName).trim();
        const nextLevel = typeof data.profile.ff_level === 'number' ? data.profile.ff_level : null;
        const nextUpdatedAt =
          typeof data.profile.ff_uid_updated_at === 'string'
            ? data.profile.ff_uid_updated_at
            : uidUpdatedAt;
        setFreefireUid(nextUid);
        setGameNickname(nextNick);
        setFullName(nextFullName);
        if (nextUid) setSavedFfUid(nextUid);
        if (nextNick) setSavedFfNick(nextNick);
        setSavedFfLevel(nextLevel);
        setLockedFfLevel(nextLevel);
        if (nextUpdatedAt) setUidUpdatedAt(nextUpdatedAt);
        if (nextFullName) setSavedFullName(nextFullName);
        onProfileUpdated?.(data.profile);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('arenax:session-changed'));
        }
      }
      setUidVerificationToken(null);
      toast.success(
        data?.uidChanged
          ? 'Free Fire UID updated! Next change allowed after 7 days.'
          : 'Free Fire profile settings saved!'
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const saveLocalAvatar = (dataUrl: string) => {
    try {
      localStorage.setItem(avatarStorageKey, dataUrl);
      setLocalAvatar(dataUrl);
      window.dispatchEvent(new Event('arenax-avatar-updated'));
      toast.success('Profile picture saved locally on this device!');
    } catch {
      toast.error('Image is too large for browser local storage.');
    }
  };

  const handleLocalPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        saveLocalAvatar(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const clearLocalAvatar = () => {
    localStorage.removeItem(avatarStorageKey);
    setLocalAvatar(null);
    window.dispatchEvent(new Event('arenax-avatar-updated'));
    toast.success('Local profile photo removed.');
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      toast.error('New password must be at least 8 characters and include both letters and numbers.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const [{ data: aal }, { data: list }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const hasTotp = (list?.totp ?? []).some((f) => f.status === 'verified');
      if (hasTotp && aal?.currentLevel !== 'aal2') {
        toast.error('Google Authenticator (AAL2) verification is required before changing password.');
        router.push('/mfa?mode=verify&next=/en/dashboard/settings');
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) toast.error(error.message);
      else {
        setNewPassword('');
        setConfirmPassword('');
        toast.success('Password changed successfully!');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Verification & Read-Only Contact Card */}
      <Card
        className={`border ${
          identityVerified
            ? 'border-emerald-500/45 bg-emerald-950/15'
            : 'border-rose-500/45 bg-rose-950/15'
        }`}
      >
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
              {identityVerified ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-rose-400" />
              )}
              <span>Account Settings &amp; Identity</span>
            </CardTitle>
            {identityVerified ? (
              <Badge variant="success" className="gap-1 border-emerald-400/50 bg-emerald-500/20 text-emerald-300">
                <Lock className="h-3 w-3" /> Verified • Permanently Fixed
              </Badge>
            ) : hasGoogleIdentity ? (
              <Badge variant="success" className="gap-1 border-emerald-400/50 bg-emerald-500/20 text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> Google Signed In • Active
              </Badge>
            ) : (
              <Badge variant="danger" className="gap-1 border-rose-500/50 bg-rose-500/20 text-rose-300">
                <ShieldAlert className="h-3 w-3" /> Unverified Profile
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-slate-300">
            {identityVerified
              ? 'Gmail-verified and locked.'
              : hasGoogleIdentity
                ? 'Signed in directly via Google (no login OTP needed). Email OTP is used only on Forgot Password.'
                : 'Gmail is fixed. Phone is optional (no SMS OTP). Reset password via Gmail OTP.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-cyan-400" />
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-slate-400">Registered Gmail</p>
                <p className="truncate font-semibold text-white">{currentEmail || 'Not linked'}</p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              <Lock className="h-3 w-3" /> Fixed
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Smartphone className="h-4 w-4 shrink-0 text-violet-400" />
              <div className="min-w-0">
                <p className="text-[10px] uppercase text-slate-400">Contact Phone (Optional)</p>
                <p className="truncate font-semibold text-white">{currentPhone || 'Not provided (optional)'}</p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {identityVerified ? (
                <>
                  <Lock className="h-3 w-3" /> Fixed
                </>
              ) : (
                'Contact Only'
              )}
            </span>
          </div>

          {!identityVerified && !hasGoogleIdentity && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-900/60 px-3.5 py-2.5 text-xs sm:col-span-2">
              <span className="text-slate-300">
                Need to reset your password using your saved Gmail?
              </span>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link
                    href={
                      currentEmail?.trim()
                        ? `/forgot-password?email=${encodeURIComponent(currentEmail.trim())}`
                        : '/forgot-password'
                    }
                  >
                    Forgot Password OTP
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Accordion 1: Free Fire Profile & Avatar */}
      <Card className="overflow-hidden border-slate-800/90">
        <button
          type="button"
          onClick={() => toggleSection('profile')}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            <Gamepad2 className="h-5 w-5 text-amber-400" />
            <div>
              <p className="font-display text-base font-bold text-white">Free Fire ID &amp; Profile Photo</p>
              <p className="text-xs text-slate-400">
                IGN: {savedFfNick || currentGameNickname || 'Unset'}
                {savedFfLevel ? ` • Lv.${savedFfLevel}` : ''} &bull; UID: {savedFfUid || currentFreefireUid || 'Unset'}
                {identities[0]?.provider ? ` • Login: ${identities[0].provider}` : ''}
              </p>
            </div>
          </div>
          {openSection === 'profile' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {openSection === 'profile' && (
          <CardContent className="space-y-5 border-t border-slate-800/80 pt-5">
            <form onSubmit={handleSaveGameProfile} className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="settingsFullName" className="flex items-center justify-between text-xs text-slate-300">
                  <span>Full Name</span>
                  {lockFullName && <Lock className="h-3 w-3 text-emerald-400" />}
                </Label>
                <Input
                  id="settingsFullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={lockFullName}
                  placeholder="Your full name"
                />
              </div>
              {(lockGameNick ||
                Boolean(gameNickname.trim()) ||
                Boolean(uidVerificationToken && uidVerificationToken.uid === cleanDraftUid) ||
                (!savedFfUid && apiLookupFallback)) && (
                <div className="space-y-1">
                  <Label htmlFor="settingsIgn" className="flex items-center justify-between text-xs text-slate-300">
                    <span>Free Fire IGN</span>
                    <span className="inline-flex items-center gap-1.5">
                      {savedFfLevel !== null && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          Lv.{savedFfLevel}
                        </span>
                      )}
                      {(lockGameNick || isNewUidVerified) && <Lock className="h-3 w-3 text-emerald-400" />}
                    </span>
                  </Label>
                  <Input
                    id="settingsIgn"
                    value={gameNickname}
                    onChange={(e) => setGameNickname(e.target.value)}
                    disabled={lockGameNick || isChangingUid}
                    readOnly={!lockGameNick && (!apiLookupFallback || isChangingUid)}
                    placeholder="Verified in-game name"
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="settingsUid" className="flex items-center justify-between text-xs text-slate-300">
                  <span>Free Fire UID</span>
                  {lockFfUid ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <Lock className="h-3 w-3" /> {uidWindow.remainingLabel ?? '7d'}
                    </span>
                  ) : savedFfUid ? (
                    <span className="text-[10px] font-semibold text-cyan-300">1x / 7d</span>
                  ) : null}
                </Label>
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                  <Input
                    id="settingsUid"
                    value={freefireUid}
                    maxLength={15}
                    onChange={(e) => {
                      const nextUid = e.target.value.replace(/\D/g, '').slice(0, 15);
                      setFreefireUid(nextUid);
                      setUidVerificationToken(null);
                      if (savedFfUid && nextUid === savedFfUid) {
                        setGameNickname(savedFfNick);
                        setSavedFfLevel(lockedFfLevel);
                      } else if (!apiLookupFallback || savedFfUid) {
                        setGameNickname('');
                        setSavedFfLevel(null);
                      }
                    }}
                    disabled={lockFfUid}
                    placeholder="8–15 digit UID"
                    className="min-w-[145px] flex-1 font-mono"
                  />
                  <div className="ml-auto flex shrink-0 items-center justify-end gap-1.5">
                    {!lockFfUid && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={checkingUid || (Boolean(savedFfUid) && cleanDraftUid === savedFfUid)}
                        onClick={() => void handleVerifyUidInSettings()}
                        className="h-10 shrink-0 px-3 text-xs"
                      >
                        <SearchCheck className="h-3.5 w-3.5" />
                        {checkingUid ? '...' : isNewUidVerified ? 'Verified' : 'Verify'}
                      </Button>
                    )}
                    <Button type="submit" disabled={busy || allGameFieldsLocked} className="ax-ff-btn-gold h-10 shrink-0 border-0 px-4">
                      {allGameFieldsLocked ? 'Locked' : 'Save'}
                    </Button>
                  </div>
                </div>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <img
                src={localAvatar || resolveDefaultPlayerAvatar(userId || username)}
                alt={username || 'Avatar'}
                width={64}
                height={64}
                decoding="async"
                className="h-16 w-16 rounded-xl border border-amber-400/60 bg-slate-950 object-cover"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="ax-ff-btn-gold inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs">
                    <Camera className="h-3.5 w-3.5" />
                    <span>Upload Photo</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleLocalPhotoPick} />
                  </label>
                  {localAvatar && (
                    <Button type="button" size="sm" variant="outline" onClick={clearLocalAvatar}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" /> Remove
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(ARENAX_CHARACTERS).map(([key, src]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => saveLocalAvatar(src)}
                      className={`cursor-pointer overflow-hidden rounded-lg border-2 ${
                        localAvatar === src ? 'border-amber-400' : 'border-slate-800'
                      }`}
                    >
                      <img
                        src={src}
                        alt={key}
                        width={32}
                        height={32}
                        loading="lazy"
                        decoding="async"
                        className="h-8 w-8 object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Accordion 2: Password & Authenticator Security */}
      <Card className="overflow-hidden border-slate-800/90">
        <button
          type="button"
          onClick={() => toggleSection('security')}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            <KeyRound className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="font-display text-base font-bold text-white">Password &amp; 2FA Authenticator</p>
              <p className="text-xs text-slate-400">Password &amp; Google Authenticator 2FA</p>
            </div>
          </div>
          {openSection === 'security' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {openSection === 'security' && (
          <CardContent className="space-y-5 border-t border-slate-800/80 pt-5">
            <form onSubmit={handleUpdatePassword} className="grid gap-3 sm:grid-cols-3">
              <Input
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
              />
              <Input
                type="password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button type="submit" disabled={busy}>
                  Change Password
                </Button>
                <Link
                  href={
                    currentEmail?.trim()
                      ? `/forgot-password?email=${encodeURIComponent(currentEmail.trim())}`
                      : '/forgot-password'
                  }
                  className="text-xs font-medium text-cyan-300 hover:underline"
                >
                  Forgot Password OTP
                </Link>
              </div>
            </form>
            <MfaPanel mode="settings" isAdmin={isAdmin} nextUrl={`/${locale}/dashboard/settings`} />
          </CardContent>
        )}
      </Card>

      {/* Accordion 3: Referrals & Language */}
      <Card className="overflow-hidden border-slate-800/90">
        <button
          type="button"
          onClick={() => toggleSection('refer')}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            <Gift className="h-5 w-5 text-cyan-400" />
            <div>
              <p className="font-display text-base font-bold text-white">Refer &amp; Earn</p>
              <p className="text-xs text-slate-400">
                5% AR (max 100 AR) on friend 1st deposit
              </p>
            </div>
          </div>
          {openSection === 'refer' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {openSection === 'refer' && (
          <CardContent className="space-y-5 border-t border-slate-800/80 pt-5">
            <ReferralRewardsPanel initialReferralCode={referralCode} />
          </CardContent>
        )}
      </Card>

      {/* Accordion 4: Customer Support & Help */}
      <Card className="overflow-hidden border-slate-800/90">
        <button
          type="button"
          onClick={() => toggleSection('support')}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            <Headphones className="h-5 w-5 text-violet-400" />
            <div>
              <p className="font-display text-base font-bold text-white">Customer Support &amp; Help</p>
              <p className="text-xs text-slate-400">Live chat, disputes &amp; contact</p>
            </div>
          </div>
          {openSection === 'support' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {openSection === 'support' && (
          <CardContent className="space-y-4 border-t border-slate-800/80 pt-5">
            <div className="rounded-xl border border-white/[0.07] bg-[#070B14] p-3.5 text-xs">
              <p className="font-semibold text-white">Need Support or Have a Grievance?</p>
              <p className="mt-1 text-slate-300">
                Support &amp; Grievance:{' '}
                <a
                  href={`mailto:${siteSettings?.contact_config?.supportEmail ?? 'squardsupport@gmail.com'}`}
                  className="font-medium text-amber-300 hover:underline"
                >
                  {siteSettings?.contact_config?.supportEmail ?? 'squardsupport@gmail.com'}
                </a>{' '}
                &bull; {siteSettings?.contact_config?.responseHours ?? 'Response within 24-48 hours'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Desk: {siteSettings?.contact_config?.grievanceOfficer ?? 'Squad War Fair Play & Grievance Desk'}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button type="button" onClick={() => router.push('/dashboard/support')} className="flex-1">
                Open Customer Support Chat
              </Button>
              <Button type="button" variant="outline" onClick={() => router.push('/contact')}>
                Grievance &amp; Contact Desk
              </Button>
              <Button type="button" variant="outline" onClick={() => router.push('/dashboard/history')}>
                Match History
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Accordion 5: Policy, Guides & Legal (Moved cleanly from global footer) */}
      <Card className="overflow-hidden border-slate-800/90">
        <button
          type="button"
          onClick={() => toggleSection('policy')}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/[0.02]"
        >
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5 text-cyan-400" />
            <div>
              <p className="font-display text-base font-bold text-white">Policy &amp; Guides</p>
              <p className="text-xs text-slate-400">
                Rules, FAQs, Terms &amp; Privacy
              </p>
            </div>
          </div>
          {openSection === 'policy' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>
        {openSection === 'policy' && (
          <CardContent className="space-y-5 border-t border-slate-800/80 pt-5 text-xs">
            <div className="grid gap-5 sm:grid-cols-3">
              <div className="space-y-2">
                <p className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Guides &amp; Arenas
                </p>
                <div className="flex flex-col gap-1.5 text-slate-400">
                  <Link href="/how-to-join" className="hover:text-amber-300">How to Join a Match</Link>
                  <Link href="/rules" className="hover:text-amber-300">Rules &amp; Fair Play</Link>
                  <Link href="/faq" className="hover:text-amber-300">FAQs</Link>
                  <Link href="/about" className="hover:text-amber-300">About Squad War</Link>
                  <Link href="/winners" className="hover:text-amber-300">Winners &amp; Daily Ranks</Link>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Legal &amp; Security
                </p>
                <div className="flex flex-col gap-1.5 text-slate-400">
                  <Link href="/terms" className="hover:text-amber-300">Terms &amp; Conditions</Link>
                  <Link href="/privacy-policy" className="hover:text-amber-300">Privacy Policy</Link>
                  <Link href="/licenses" className="hover:text-amber-300">Licenses &amp; Security</Link>
                  <Link href="/contact" className="hover:text-amber-300">Grievance Desk</Link>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Support &amp; App
                </p>
                <p className="text-slate-300">
                  Support:{' '}
                  <a
                    href={`mailto:${siteSettings?.contact_config?.supportEmail ?? 'squardsupport@gmail.com'}`}
                    className="text-amber-300 hover:underline"
                  >
                    {siteSettings?.contact_config?.supportEmail ?? 'squardsupport@gmail.com'}
                  </a>
                </p>
                {siteSettings?.social_config && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(siteSettings.social_config).map(([name, url]) =>
                      url ? (
                        <a
                          key={name}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] capitalize text-slate-200 hover:border-amber-400/50"
                        >
                          <Globe className="h-3 w-3 text-cyan-400" />
                          <span>{name}</span>
                          <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                        </a>
                      ) : null
                    )}
                  </div>
                )}
                <a
                  href={SQUADWAR_APK_DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Android App (APK)</span>
                </a>
              </div>
            </div>

            <div className="border-t border-white/[0.08] pt-3 text-[11px] text-slate-500">
              <p>
                &copy; {new Date().getFullYear()} Squad War &bull; Not affiliated with, endorsed, or sponsored by Garena or Free Fire.
              </p>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Always-visible Account Session & Sign Out Control in Settings */}
      <Card className="border-rose-500/25 bg-[#0B101D]/95">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-display text-sm font-bold text-white">
              Account Session {username ? `(@${username})` : ''}
            </p>
            <p className="text-xs text-slate-400">
              Sign out or switch accounts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" asChild>
              <Link href="/login">Switch Account</Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={async () => {
                const supabase = createBrowserSupabaseClient();
                await supabase.auth.signOut();
                router.push('/settings');
                router.refresh();
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
