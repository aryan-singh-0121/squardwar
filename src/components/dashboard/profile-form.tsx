'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Lock, SearchCheck, ShieldAlert, ShieldCheck, Upload } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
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
}: {
  profile: Profile;
  verifiedEmail?: string;
  verifiedPhone?: string;
  userCode?: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name ?? '');
  const [username, setUsername] = useState(profile.username ?? '');
  const [freefireUid, setFreefireUid] = useState(profile.freefire_uid ?? '');
  const [gameNickname, setGameNickname] = useState(profile.game_nickname ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'hi'>(
    profile.preferred_language ?? 'en'
  );
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? '');
  const [saving, setSaving] = useState(false);
  const [ffRegion, setFfRegion] = useState('IND');
  const [lookingUpUid, setLookingUpUid] = useState(false);
  const [uidPreview, setUidPreview] = useState<{
    nickname: string | null;
    level: number | null;
    likes: number | null;
    banStatus: string | null;
    source: string;
    message?: string;
  } | null>(null);

  const handleVerifyFreeFireUid = async () => {
    const cleanUid = freefireUid.replace(/\D/g, '');
    if (cleanUid.length < 6) {
      toast.error('Enter a valid 6 to 15 digit Free Fire UID first.');
      return;
    }
    setLookingUpUid(true);
    try {
      const res = await fetch(
        `/api/v1/freefire/player?uid=${encodeURIComponent(cleanUid)}&region=${encodeURIComponent(ffRegion)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'UID lookup failed');
        return;
      }
      setUidPreview({
        nickname: data.nickname ?? null,
        level: data.level ?? null,
        likes: data.likes ?? null,
        banStatus: data.banStatus ?? null,
        source: data.source,
        message: data.message,
      });
      if (data.found && data.nickname) {
        setGameNickname(data.nickname);
        toast.success(`Verified FF Player: ${data.nickname}${data.level ? ` (Lv.${data.level})` : ''}`);
      } else {
        toast.info(data.message || 'UID syntax valid (6-15 digits). Save profile to lock it.');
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
    toast.success('Avatar verified & uploaded');
    router.refresh();
  };

  const isVerified = Boolean(profile.identity_verified);
  const isLocked = Boolean(profile.identity_locked);
  const lockFullName = isLocked && Boolean(profile.full_name?.trim());
  const lockUsername = isLocked;
  const lockFfUid = isLocked && Boolean(profile.freefire_uid?.trim());
  const lockFfNick = isLocked && Boolean(profile.game_nickname?.trim());
  const allCoreLocked = lockFullName && lockUsername && lockFfUid && lockFfNick;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (allCoreLocked) {
      toast.info('Your OTP-verified profile data is permanently locked.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          full_name: fullName,
          freefire_uid: freefireUid,
          game_nickname: gameNickname,
          preferred_language: preferredLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to save profile');
        return;
      }
      toast.success('Player profile updated');
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Player Profile &amp; Free Fire Identity</CardTitle>
          <CardDescription className="mt-1 flex items-center gap-2 text-cyan-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Only your public Free Fire UID &amp; nickname are used. Contact email &amp; phone are strictly read-only.
          </CardDescription>
        </div>
        {isVerified ? (
          <Badge variant="success" className="gap-1.5 border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Verified &bull; Data Locked
          </Badge>
        ) : (
          <Badge variant="danger" className="gap-1.5 border-rose-500/50 bg-rose-500/15 px-3 py-1 text-rose-300">
            <ShieldAlert className="h-4 w-4" />
            Unverified Profile
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
            isVerified
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {isVerified ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <div className="space-y-0.5">
            <p className="font-bold">
              {isVerified
                ? 'OTP Verified Profile — Permanent Lock Active'
                : 'Profile Unverified — OTP Required on Withdrawal or Forgot Password'}
            </p>
            <p className="opacity-90">
              {isVerified
                ? 'Your verified identity fields, Gmail, and mobile number are permanently fixed and cannot be changed.'
                : 'Neither verified nor unverified players can edit registered Gmail or mobile number. Verification happens automatically via 6-digit OTP on Withdrawal or Forgot Password.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div
            className={`h-16 w-16 overflow-hidden rounded-full border-2 bg-slate-900 ${
              isVerified ? 'border-emerald-400/70' : 'border-rose-500/70'
            }`}
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt={username} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-cyan-300">
                {username.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Avatar</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarUpload} />
          </label>
        </div>

        <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs sm:grid-cols-3">
          <div>
            <span className="text-slate-400">Account Code:</span>{' '}
            <strong className="rounded border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-amber-300">
              #{userCode || '------'}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate text-slate-400">
              Gmail: <strong className={isVerified ? 'text-emerald-300' : 'text-rose-200'}>{verifiedEmail || 'Not linked'}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate text-slate-400">
              Mobile: <strong className={isVerified ? 'text-emerald-300' : 'text-rose-200'}>{verifiedPhone || 'Not linked'}</strong>
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="fullName">Full Name</Label>
              {lockFullName && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3 w-3" /> Fixed
                </span>
              )}
            </div>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={lockFullName}
              required
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="username">ArenaX Username</Label>
              {lockUsername && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3 w-3" /> Fixed
                </span>
              )}
            </div>
            <Input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={lockUsername}
              required
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="ffUid">Free Fire UID (6-15 digits)</Label>
              {lockFfUid ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3 w-3" /> Fixed
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Free Fire Region"
                    value={ffRegion}
                    onChange={(e) => setFfRegion(e.target.value)}
                    className="h-6 rounded border border-slate-700 bg-slate-900 px-1.5 font-mono text-[10px] text-slate-200"
                  >
                    <option value="IND">IND</option>
                    <option value="BD">BD</option>
                    <option value="SG">SG</option>
                    <option value="BR">BR</option>
                    <option value="ID">ID</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleVerifyFreeFireUid}
                    disabled={lookingUpUid}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <SearchCheck className="h-3 w-3" />
                    {lookingUpUid ? 'Checking...' : 'Check UID'}
                  </button>
                </div>
              )}
            </div>
            <Input
              id="ffUid"
              value={freefireUid}
              onChange={(e) => setFreefireUid(e.target.value.replace(/\D/g, ''))}
              disabled={lockFfUid}
              required
              placeholder="2194857321"
            />
            {uidPreview && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                {uidPreview.nickname && <Badge variant="success">{uidPreview.nickname}</Badge>}
                {uidPreview.level !== null && <Badge variant="default">Lv.{uidPreview.level}</Badge>}
                {uidPreview.banStatus && <Badge variant="warning">{uidPreview.banStatus}</Badge>}
                {!uidPreview.nickname && uidPreview.message && (
                  <span className="text-slate-400">{uidPreview.message}</span>
                )}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="ffNick">Free Fire In-Game Nickname</Label>
              {lockFfNick && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                  <Lock className="h-3 w-3" /> Fixed
                </span>
              )}
            </div>
            <Input
              id="ffNick"
              value={gameNickname}
              onChange={(e) => setGameNickname(e.target.value)}
              disabled={lockFfNick}
              required
              placeholder="AX•Shadow"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prefLang">Preferred Language</Label>
            <select
              id="prefLang"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as 'en' | 'hi')}
              className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={saving || allCoreLocked}>
              {allCoreLocked ? 'Profile Locked (Verified)' : saving ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
