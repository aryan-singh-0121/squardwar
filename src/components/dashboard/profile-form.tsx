'use client';

/**
 * File: src/components/dashboard/profile-form.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (profile-form) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: Validated image upload & R2/Supabase media storage.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ProfileForm.
 * Tables: profiles | Endpoints: /api/v1/profile/generate-username, /api/v1/freefire/player, /api/v1/profile, /api/v1/profile/contact.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  AtSign,
  Check,
  Clock,
  Copy,
  Flame,
  Gamepad2,
  Lock,
  Mail,
  Pencil,
  Phone,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getFreeFireUidChangeWindow } from '@/lib/freefire/uid-utils';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import type { Profile } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function ProfileForm({
  profile,
  verifiedEmail,
  verifiedPhone,
  userCode,
  isGoogleLinked = false,
  onProfileUpdated,
}: {
  profile: Profile;
  verifiedEmail?: string;
  verifiedPhone?: string;
  userCode?: string;
  isGoogleLinked?: boolean;
  onProfileUpdated?: (updated: Partial<Profile>) => void;
  onOpenSettings?: () => void;
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);

  const [fullName, setFullName] = useState(profile.full_name ?? '');
  const [username, setUsername] = useState(profile.username ?? '');
  const [freefireUid, setFreefireUid] = useState(profile.freefire_uid ?? '');
  const [gameNickname, setGameNickname] = useState(profile.game_nickname ?? '');
  const [lockedFfUid, setLockedFfUid] = useState(profile.freefire_uid?.trim() ?? '');
  const [lockedFfNick, setLockedFfNick] = useState(profile.game_nickname?.trim() ?? '');
  const [uidUpdatedAt, setUidUpdatedAt] = useState<string | null>(profile.ff_uid_updated_at ?? null);
  const [uidVerificationToken, setUidVerificationToken] = useState<{
    uid: string;
    region: string;
    token: string;
  } | null>(null);
  const [ffLevel, setFfLevel] = useState<number | null>(
    typeof profile.ff_level === 'number' ? profile.ff_level : null
  );
  const [lockedFfLevel, setLockedFfLevel] = useState<number | null>(
    typeof profile.ff_level === 'number' ? profile.ff_level : null
  );
  const [contactEmail, setContactEmail] = useState(verifiedEmail ?? '');
  const [contactPhone, setContactPhone] = useState(verifiedPhone ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? '');

  const [saving, setSaving] = useState(false);
  const [generatingUsername, setGeneratingUsername] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const ffRegion = 'IND';
  const [lookingUpUid, setLookingUpUid] = useState(false);
  const [apiLookupFallback, setApiLookupFallback] = useState(false);
  const [failedUidChecks, setFailedUidChecks] = useState<Record<string, string>>({});
  const [uidPreview, setUidPreview] = useState<{
    nickname: string | null;
    level: number | null;
    likes: number | null;
    banStatus: string | null;
    source: string;
    message?: string;
    pendingProfileChange?: boolean;
  } | null>(null);

  const isVerified = Boolean(profile.identity_verified);
  const isLocked = Boolean(profile.identity_locked);
  const lockFullName = isLocked && Boolean(profile.full_name?.trim());
  const lockUsername = isLocked;
  const hasPermanentFfUid = Boolean(lockedFfUid);
  const uidChangeWindow = getFreeFireUidChangeWindow(uidUpdatedAt, lockedFfUid);
  const uidOnCooldown = hasPermanentFfUid && uidChangeWindow.cooldownActive;
  const lockFfUid = uidOnCooldown;
  const cleanDraftUid = freefireUid.replace(/\D/g, '').slice(0, 15);
  const isChangingDraftUid = hasPermanentFfUid && cleanDraftUid !== lockedFfUid;
  const isNewUidVerified = Boolean(
    uidVerificationToken &&
      uidVerificationToken.uid === cleanDraftUid &&
      uidVerificationToken.region === ffRegion
  );
  const lockFfNick = hasPermanentFfUid && !isChangingDraftUid && Boolean(lockedFfNick);
  const allCoreLocked = lockFullName && lockUsername && uidOnCooldown && lockFfNick;

  const lockContactAll = isVerified || isLocked;
  const hasRealSignupEmail = Boolean(verifiedEmail && !/@users\.squadwar\.local$/i.test(verifiedEmail));
  const lockEmailInput = lockContactAll || hasRealSignupEmail;
  const everythingLocked = allCoreLocked && lockContactAll;

  const copyAccountId = () => {
    if (!userCode) return;
    navigator.clipboard?.writeText(userCode);
    setCopiedId(true);
    toast.success(`Copied Player ID #${userCode}`);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleGenerateUsername = async () => {
    if (!isEditing || lockUsername) return;
    const source = fullName.trim() || gameNickname.trim() || 'player';
    setGeneratingUsername(true);
    try {
      const res = await fetch('/api/v1/profile/generate-username', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: source }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not generate username');
        return;
      }
      setUsername(data.username);
      toast.success(`Unique username ready: @${data.username}`);
    } finally {
      setGeneratingUsername(false);
    }
  };

  const handleVerifyFreeFireUid = async () => {
    if (!isEditing || lockFfUid) return;
    const cleanUid = freefireUid.replace(/\D/g, '');
    if (cleanUid.length < 8 || cleanUid.length > 15) {
      toast.error('Enter a valid 8 to 15 digit Free Fire UID first.');
      return;
    }
    if (hasPermanentFfUid && cleanUid === lockedFfUid) {
      toast.info('Enter a different 8–15 digit Free Fire UID to verify and change.');
      return;
    }
    const cacheKey = `${ffRegion}:${cleanUid}`;
    const cachedError = failedUidChecks[cacheKey];
    if (cachedError) {
      setUidPreview({
        nickname: null,
        level: null,
        likes: null,
        banStatus: null,
        source: 'cache',
        message: cachedError,
      });
      toast.error(cachedError);
      return;
    }
    setLookingUpUid(true);
    try {
      const intentParam = hasPermanentFfUid ? '&intent=profile_change' : '';
      const res = await fetch(
        `/api/v1/freefire/player?uid=${encodeURIComponent(cleanUid)}&region=${encodeURIComponent(ffRegion)}${intentParam}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        if ((data?.code === 'UID_ALREADY_LOCKED' || data?.code === 'UID_CHANGE_COOLDOWN') && data.lockedUid) {
          const boundUid = String(data.lockedUid).replace(/\D/g, '').slice(0, 15);
          const boundNick = typeof data.lockedNickname === 'string' ? data.lockedNickname.trim() : '';
          setLockedFfUid(boundUid);
          setFreefireUid(boundUid);
          if (boundNick) {
            setLockedFfNick(boundNick);
            setGameNickname(boundNick);
          }
          if (typeof data.lockedLevel === 'number' && data.lockedLevel >= 1) {
            setFfLevel(data.lockedLevel);
            setLockedFfLevel(data.lockedLevel);
          }
          if (typeof data.nextChangeAt === 'string') {
            const estimatedLastChangeMs = Date.parse(data.nextChangeAt) - 7 * 24 * 60 * 60 * 1000;
            if (Number.isFinite(estimatedLastChangeMs)) {
              setUidUpdatedAt(new Date(estimatedLastChangeMs).toISOString());
            }
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          router.refresh();
        } else {
          const errMsg = data?.error || 'UID lookup failed';
          setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: errMsg }));
          setUidPreview({
            nickname: null,
            level: null,
            likes: null,
            banStatus: null,
            source: 'error',
            message: errMsg,
          });
        }
        toast.error(data?.error || 'UID lookup failed');
        return;
      }
      setUidPreview({
        nickname: data.nickname ?? null,
        level: data.level ?? null,
        likes: data.likes ?? null,
        banStatus: data.banStatus ?? null,
        source: data.source,
        message: data.message,
        pendingProfileChange: Boolean(data.pendingProfileChange),
      });
      if (typeof data.level === 'number' && data.level >= 1) {
        setFfLevel(data.level);
      } else {
        setFfLevel(null);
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
        const resolvedUid = String(data.uid || cleanUid).replace(/\D/g, '').slice(0, 15);
        const resolvedNick = String(data.nickname).trim();
        setFreefireUid(resolvedUid);
        setGameNickname(resolvedNick);
        if (data.pendingProfileChange) {
          toast.success(
            `Verified ${resolvedNick}${data.level ? ` (Lv.${data.level})` : ''} — click Save to apply change (1x/7 days)`
          );
        } else if (data.uidLocked) {
          setLockedFfUid(resolvedUid);
          if (resolvedNick) {
            setLockedFfNick(resolvedNick);
          }
          if (typeof data.level === 'number' && data.level >= 1) {
            setLockedFfLevel(data.level);
          }
          onProfileUpdated?.({
            freefire_uid: resolvedUid,
            game_nickname: resolvedNick,
            ff_level: typeof data.level === 'number' ? data.level : null,
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          toast.success(
            `Verified & Locked UID ${resolvedUid}: ${resolvedNick}${data.level ? ` (Lv.${data.level})` : ''}`
          );
          router.refresh();
        } else {
          toast.success(`Verified FF Player: ${resolvedNick}${data.level ? ` (Lv.${data.level})` : ''}`);
        }
      } else {
        if (!hasPermanentFfUid && (!data.apiConfigured || /quota|limit|timed out|unavailable/i.test(String(data.message ?? '')))) {
          setApiLookupFallback(true);
          toast.info(data.message || 'UID syntax valid.');
        } else {
          const notFoundMsg = data.message || 'Free Fire UID was not found.';
          setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: notFoundMsg }));
          toast.error(notFoundMsg);
        }
      }
    } finally {
      setLookingUpUid(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Avatar must be under 2 MB.');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Only PNG, JPEG, or WEBP avatars are allowed.');
      return;
    }

    const { data, error } = await uploadSecureImage({ bucket: 'avatars', file });
    if (error || !data) {
      toast.error(error || 'Avatar upload failed');
      return;
    }
    const supabase = createBrowserSupabaseClient();
    await supabase.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', profile.id);
    setAvatarUrl(data.publicUrl);
    toast.success('Profile photo updated');
    router.refresh();
  };

  const handleCancelEdit = () => {
    setFullName(profile.full_name ?? '');
    setUsername(profile.username ?? '');
    setFreefireUid(lockedFfUid || profile.freefire_uid || '');
    setGameNickname(lockedFfNick || profile.game_nickname || '');
    setFfLevel(lockedFfLevel);
    setContactEmail(verifiedEmail ?? '');
    setContactPhone(verifiedPhone ?? '');
    setUidPreview(null);
    setUidVerificationToken(null);
    setIsEditing(false);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditing || everythingLocked) return;

    if (isChangingDraftUid) {
      if (cleanDraftUid.length < 8 || cleanDraftUid.length > 15) {
        toast.error('Enter a valid 8 to 15 digit Free Fire UID first.');
        return;
      }
      if (!isNewUidVerified) {
        toast.error('Click "Verify UID" first to verify your new Free Fire ID before saving.');
        return;
      }
    }

    setSaving(true);
    try {
      if (!allCoreLocked) {
        const res = await fetch('/api/v1/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username,
            full_name: fullName,
            freefire_uid: cleanDraftUid,
            game_nickname: isChangingDraftUid ? gameNickname.trim() : (lockedFfNick || gameNickname.trim()),
            ff_level: isChangingDraftUid ? ffLevel : lockedFfLevel,
            freefire_region: ffRegion,
            freefire_verification_token:
              uidVerificationToken &&
              uidVerificationToken.uid === cleanDraftUid &&
              uidVerificationToken.region === ffRegion
                ? uidVerificationToken.token
                : undefined,
            preferred_language: profile.preferred_language ?? 'en',
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Failed to save profile details');
          return;
        }
        if (data?.profile) {
          const savedNextUid = String(data.profile.freefire_uid ?? cleanDraftUid).trim();
          const savedNextNick = String(data.profile.game_nickname ?? gameNickname).trim();
          const savedNextLevel =
            typeof data.profile.ff_level === 'number' ? data.profile.ff_level : null;
          const savedUpdatedAt =
            typeof data.profile.ff_uid_updated_at === 'string'
              ? data.profile.ff_uid_updated_at
              : uidUpdatedAt;
          setFreefireUid(savedNextUid);
          setGameNickname(savedNextNick);
          if (savedNextUid) setLockedFfUid(savedNextUid);
          if (savedNextNick) setLockedFfNick(savedNextNick);
          setFfLevel(savedNextLevel);
          setLockedFfLevel(savedNextLevel);
          if (savedUpdatedAt) setUidUpdatedAt(savedUpdatedAt);
          onProfileUpdated?.(data.profile);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
        }
        setUidPreview(null);
        setUidVerificationToken(null);
        if (data?.uidChanged) {
          toast.success('Free Fire UID updated! Next UID change allowed after 7 days.');
          setIsEditing(false);
          router.refresh();
          return;
        }
      }

      const emailChanged = !lockEmailInput && contactEmail.trim() !== (verifiedEmail ?? '').trim();
      const phoneChanged = !lockContactAll && contactPhone.trim() !== (verifiedPhone ?? '').trim();
      if (!lockContactAll && (emailChanged || phoneChanged)) {
        const contactRes = await fetch('/api/v1/profile/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: lockEmailInput ? '' : contactEmail.trim(),
            phone: contactPhone.trim(),
          }),
        });
        const contactData = await contactRes.json();
        if (!contactRes.ok) {
          toast.error(contactData.error || 'Profile saved, but contact update failed');
          return;
        }
        if (contactData.email !== undefined) setContactEmail(contactData.email || '');
        if (contactData.phone !== undefined) setContactPhone(contactData.phone || '');
      }

      toast.success('Profile changes saved!');
      setIsEditing(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="overflow-hidden rounded-2xl border border-amber-400/25 bg-[#0B101C]/95 shadow-[0_24px_60px_-22px_rgba(245,158,11,0.2)]">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-xl text-white">
            <User className="h-5 w-5 text-amber-400" />
            <span className="font-display">Player Profile</span>
          </CardTitle>
          <CardDescription className="mt-1 text-xs text-slate-400">
            Free Fire UID, IGN, username &amp; contact details.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isVerified ? (
            <Badge variant="success" className="gap-1 rounded-full border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified &bull; Locked
            </Badge>
          ) : isGoogleLinked ? (
            <Badge variant="success" className="gap-1 rounded-full border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Google Verified
            </Badge>
          ) : (
            <Badge variant="danger" className="gap-1 rounded-full border-rose-500/50 bg-rose-500/15 px-3 py-1 text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Unverified
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Avatar + Unique App Username & Unique Account ID */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#090D16] p-4">
          <div className="flex items-center gap-3.5">
            <label
              title="Click to upload profile photo"
              className={`group relative block h-13 w-13 cursor-pointer overflow-hidden rounded-full border-2 bg-slate-900 ${
                isVerified ? 'border-emerald-400/75' : 'border-amber-400/60'
              }`}
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={username}
                  width={52}
                  height={52}
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-amber-300">
                  {(fullName || username).slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/70 py-0.5 text-amber-200 opacity-0 transition group-hover:opacity-100">
                <Upload className="h-2.5 w-2.5" />
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarUpload} />
            </label>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base font-bold text-white">@{username}</span>
                <button
                  type="button"
                  onClick={copyAccountId}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300 hover:bg-amber-500/20"
                >
                  <span>ID #{userCode || '------'}</span>
                  {copiedId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Permanent Squad War Player ID
              </p>
            </div>
          </div>
        </div>

        {/* Single Unified Profile & Contact Form with 1 Edit / Save Flow */}
        <form onSubmit={handleSaveAll} className="space-y-3">
          {/* 1. Full Name */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-blue-400">
              <User className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Label htmlFor="fullName" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Full Name
              </Label>
              <Input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={!isEditing || lockFullName}
                required
                placeholder="Enter your name"
                className={
                  !isEditing || lockFullName
                    ? 'h-7 border-0 bg-transparent px-0 text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                    : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 text-sm text-white'
                }
              />
            </div>
            {lockFullName && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> Fixed
              </span>
            )}
          </div>

          {/* 2. Unique Username */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-sky-400">
              <AtSign className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Label htmlFor="username" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Unique Username
              </Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                disabled={!isEditing || lockUsername}
                required
                className={
                  !isEditing || lockUsername
                    ? 'h-7 border-0 bg-transparent px-0 text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                    : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 text-sm text-white'
                }
              />
            </div>
            {lockUsername ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> Fixed
              </span>
            ) : (
              isEditing && (
                <button
                  type="button"
                  disabled={generatingUsername}
                  onClick={handleGenerateUsername}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {generatingUsername ? 'Generating...' : 'Auto-Generate'}
                </button>
              )
            )}
          </div>

          {/* 3. Free Fire UID */}
          <div className="rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-orange-400">
                  <Flame className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <Label htmlFor="ffUid" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Free Fire UID
                  </Label>
                  <Input
                    id="ffUid"
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    value={freefireUid}
                    onChange={(e) => {
                      const nextUid = e.target.value.replace(/\D/g, '').slice(0, 15);
                      setFreefireUid(nextUid);
                      setUidPreview(null);
                      setUidVerificationToken(null);
                      if (hasPermanentFfUid && nextUid === lockedFfUid) {
                        setGameNickname(lockedFfNick);
                        setFfLevel(lockedFfLevel);
                      } else if (!apiLookupFallback || hasPermanentFfUid) {
                        setGameNickname('');
                        setFfLevel(null);
                      }
                    }}
                    disabled={!isEditing || lockFfUid}
                    required
                    placeholder="Not set"
                    className={
                      !isEditing || lockFfUid
                        ? 'h-7 border-0 bg-transparent px-0 font-mono text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                        : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 font-mono text-sm text-white'
                    }
                  />
                </div>
              </div>
              {lockFfUid ? (
                <span
                  title={
                    uidChangeWindow.nextChangeAt
                      ? `Next change available: ${new Date(uidChangeWindow.nextChangeAt).toLocaleString('en-IN')}`
                      : undefined
                  }
                  className="inline-flex shrink-0 self-end items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 sm:self-center"
                >
                  <Clock className="h-3 w-3" />
                  <span>Locked &bull; {uidChangeWindow.remainingLabel ?? '7d'}</span>
                </span>
              ) : isEditing ? (
                <div className="flex shrink-0 self-end items-center gap-1.5 sm:self-center">
                  <button
                    type="button"
                    onClick={handleVerifyFreeFireUid}
                    disabled={lookingUpUid || (hasPermanentFfUid && cleanDraftUid === lockedFfUid)}
                    className={`inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border px-3 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      isNewUidVerified
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                    }`}
                  >
                    <SearchCheck className="h-3.5 w-3.5" />
                    {lookingUpUid
                      ? 'Checking...'
                      : isNewUidVerified
                        ? 'Verified'
                        : hasPermanentFfUid
                          ? 'Verify UID'
                          : 'Check UID'}
                  </button>
                </div>
              ) : hasPermanentFfUid ? (
                <span className="inline-flex shrink-0 self-end items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-bold text-cyan-200 sm:self-center">
                  <Lock className="h-3 w-3" /> 1x / 7d
                </span>
              ) : null}
            </div>
            {isEditing && hasPermanentFfUid && !lockFfUid && (
              <p className="mt-1.5 pl-12 text-[11px] text-slate-400">
                {isChangingDraftUid
                  ? isNewUidVerified
                    ? 'New UID verified — click Save to apply (locks for 7 days).'
                    : 'Click Verify UID to check Free Fire name & level before saving (1x in 7 days).'
                  : 'Edit UID and verify to change (allowed once every 7 days).'}
              </p>
            )}
            {lockFfUid && uidChangeWindow.nextChangeAt && (
              <p className="mt-1.5 pl-12 text-[11px] text-slate-400">
                UID changed recently &bull; Next change on{' '}
                {new Date(uidChangeWindow.nextChangeAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
            )}
            {uidPreview && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-12 text-[11px]">
                {uidPreview.nickname && <Badge variant="success">{uidPreview.nickname}</Badge>}
                {uidPreview.level !== null && <Badge variant="default">Lv.{uidPreview.level}</Badge>}
                {uidPreview.banStatus && <Badge variant="warning">{uidPreview.banStatus}</Badge>}
                {!uidPreview.nickname && uidPreview.message && (
                  <span className="text-slate-400">{uidPreview.message}</span>
                )}
              </div>
            )}
          </div>

          {/* 4. Free Fire In-Game Name (hidden until UID is verified or fallback enabled) */}
          {(lockFfNick || Boolean(uidPreview?.nickname) || Boolean(gameNickname.trim()) || (!hasPermanentFfUid && apiLookupFallback)) && (
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-slate-300">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Label htmlFor="ffNick" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Free Fire In-Game Name
              </Label>
              <Input
                id="ffNick"
                value={gameNickname}
                onChange={(e) => setGameNickname(e.target.value)}
                disabled={!isEditing || lockFfNick || isChangingDraftUid}
                readOnly={!lockFfNick && (!apiLookupFallback || isChangingDraftUid)}
                placeholder={lockFfUid ? 'Not set' : 'Auto-fills from verified UID'}
                className={
                  !isEditing || lockFfNick || isChangingDraftUid
                    ? 'h-7 border-0 bg-transparent px-0 text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                    : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 text-sm text-white'
                }
              />
            </div>
            {ffLevel !== null && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300">
                {(hasPermanentFfUid && !isChangingDraftUid) && <Lock className="h-3 w-3 text-emerald-300" />}
                Lv.{ffLevel}
              </span>
            )}
            {(lockFfNick || isNewUidVerified) && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> {isNewUidVerified ? 'Verified' : 'Fixed'}
              </span>
            )}
          </div>
          )}

          {/* 5. Email Address */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-cyan-400">
              <Mail className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Label htmlFor="profileEmail" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Email Address
              </Label>
              <Input
                id="profileEmail"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                disabled={!isEditing || lockEmailInput}
                placeholder="name@gmail.com"
                className={
                  !isEditing || lockEmailInput
                    ? 'h-7 border-0 bg-transparent px-0 text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                    : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 text-sm text-white'
                }
              />
            </div>
            {lockEmailInput && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> {isGoogleLinked ? 'Google Linked' : 'Fixed'}
              </span>
            )}
          </div>

          {/* 6. Phone Number */}
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/90 px-3.5 py-2.5 transition focus-within:border-amber-400/50">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#090D16] text-emerald-400">
              <Phone className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <Label htmlFor="profilePhone" className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Phone Number (Optional &bull; Contact Only)
              </Label>
              <Input
                id="profilePhone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                disabled={!isEditing || lockContactAll}
                placeholder="+91 9876543210 (optional)"
                className={
                  !isEditing || lockContactAll
                    ? 'h-7 border-0 bg-transparent px-0 font-mono text-sm font-medium text-white shadow-none focus-visible:ring-0 disabled:cursor-default disabled:opacity-100'
                    : 'mt-1 h-9 rounded-lg border-white/15 bg-[#070B14] px-2.5 font-mono text-sm text-white'
                }
              />
            </div>
            {lockContactAll && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> Fixed
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {everythingLocked ? (
              <Button
                type="button"
                disabled
                variant="outline"
                className="h-11 w-full rounded-xl border-emerald-400/45 bg-emerald-500/10 text-sm font-semibold text-emerald-300 disabled:opacity-100"
              >
                <Lock className="h-4 w-4 text-emerald-300" />
                <span>Profile Verified &amp; Locked</span>
              </Button>
            ) : !isEditing ? (
              <Button
                type="button"
                onClick={() => setIsEditing(true)}
                className="h-11 w-full rounded-xl border-0 bg-amber-400 text-sm font-bold text-slate-950 hover:bg-amber-300"
              >
                <Pencil className="h-4 w-4" />
                <span>Edit Profile</span>
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" className="h-11 flex-1 rounded-xl" disabled={saving} onClick={handleCancelEdit}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="h-11 flex-1 rounded-xl border-0 bg-amber-400 text-sm font-bold text-slate-950 hover:bg-amber-300"
                >
                  <Check className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </Button>
              </>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
