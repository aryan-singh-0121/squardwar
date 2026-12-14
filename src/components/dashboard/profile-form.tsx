'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
  Copy,
  Lock,
  Mail,
  Phone,
  SearchCheck,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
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
  isGoogleLinked = false,
  onOpenSettings,
}: {
  profile: Profile;
  verifiedEmail?: string;
  verifiedPhone?: string;
  userCode?: string;
  isGoogleLinked?: boolean;
  onOpenSettings?: () => void;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.full_name ?? '');
  const [username, setUsername] = useState(profile.username ?? '');
  const [freefireUid, setFreefireUid] = useState(profile.freefire_uid ?? '');
  const [gameNickname, setGameNickname] = useState(profile.game_nickname ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'hi'>(
    profile.preferred_language ?? 'en'
  );
  const [contactEmail, setContactEmail] = useState(verifiedEmail ?? '');
  const [contactPhone, setContactPhone] = useState(verifiedPhone ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? '');
  const [saving, setSaving] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [generatingUsername, setGeneratingUsername] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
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

  const isVerified = Boolean(profile.identity_verified);
  const isLocked = Boolean(profile.identity_locked);
  const lockFullName = isLocked && Boolean(profile.full_name?.trim());
  const lockUsername = isLocked;
  const lockFfUid = isLocked && Boolean(profile.freefire_uid?.trim());
  const lockFfNick = isLocked && Boolean(profile.game_nickname?.trim());
  const allCoreLocked = lockFullName && lockUsername && lockFfUid && lockFfNick;

  const lockContactAll = isVerified || isLocked;
  const lockEmailInput = lockContactAll || (isGoogleLinked && Boolean(verifiedEmail));

  const copyAccountId = () => {
    if (!userCode) return;
    navigator.clipboard?.writeText(userCode);
    setCopiedId(true);
    toast.success(`Copied Player ID #${userCode}`);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleGenerateUsername = async () => {
    if (lockUsername) return;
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
        toast.info(data.message || 'UID syntax valid. Save profile to update it.');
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
      toast.success('Player profile saved!');
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockContactAll) {
      toast.info('Verified Gmail and phone are locked after OTP verification.');
      return;
    }
    setContactSaving(true);
    try {
      const res = await fetch('/api/v1/profile/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: lockEmailInput ? '' : contactEmail.trim(),
          phone: contactPhone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save contact details');
        return;
      }
      if (data.email !== undefined) setContactEmail(data.email || '');
      if (data.phone !== undefined) setContactPhone(data.phone || '');
      toast.success('Email & phone number saved!');
      router.refresh();
    } finally {
      setContactSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card className="border-white/[0.08] bg-[#0B101C]/95">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Player Profile &amp; Free Fire Identity</CardTitle>
            <CardDescription className="mt-1 text-slate-400">
              Your unique Squad War username, Player ID, Free Fire UID, Email &amp; Phone.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isVerified ? (
              <Badge variant="success" className="gap-1 border-emerald-400/50 bg-emerald-500/15 text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified &bull; Locked
              </Badge>
            ) : (
              <Badge variant="danger" className="gap-1 border-rose-500/50 bg-rose-500/15 text-rose-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Unverified
              </Badge>
            )}
            {onOpenSettings && (
              <Button type="button" size="sm" variant="outline" onClick={onOpenSettings}>
                <Settings className="h-3.5 w-3.5 text-amber-300" />
                <span>Settings</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Avatar + Unique App Username & Unique Account ID */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#070B14] p-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`h-14 w-14 overflow-hidden rounded-full border-2 bg-slate-900 ${
                  isVerified ? 'border-emerald-400/70' : 'border-amber-400/60'
                }`}
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt={username} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-amber-300">
                    {(fullName || username).slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-white">@{username}</span>
                  <button
                    type="button"
                    onClick={copyAccountId}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-bold text-amber-300 hover:bg-amber-500/20"
                  >
                    <span>ID #{userCode || '------'}</span>
                    {copiedId ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Unique name-linked handle &amp; permanent Squad War Player ID
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/60">
              <Upload className="h-3.5 w-3.5" />
              <span>Photo</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarUpload} />
            </label>
          </div>

          {/* Core Profile Form: Full Name, Name-based Unique Username, FF UID & IGN */}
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
                placeholder="Enter your name"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="username">Unique Username</Label>
                {lockUsername ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                    <Lock className="h-3 w-3" /> Fixed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={generatingUsername}
                    onClick={handleGenerateUsername}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    <Sparkles className="h-3 w-3" />
                    {generatingUsername ? 'Generating...' : 'Generate from Name'}
                  </button>
                )}
              </div>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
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
                <Label htmlFor="ffNick">Free Fire In-Game Name</Label>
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
              <Button type="submit" disabled={saving || allCoreLocked} className="w-full sm:w-auto">
                {allCoreLocked ? 'Profile Locked (Verified)' : saving ? 'Saving...' : 'Save Profile'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Contact Info Card: Save Gmail & Phone Number inside Profile (locked permanently once OTP verified) */}
      <Card className="border-white/[0.08] bg-[#0B101C]/95">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Email &amp; Phone Number</CardTitle>
          <CardDescription className="text-xs text-slate-400">
            {lockContactAll
              ? 'OTP verification completed — email and phone are permanently fixed.'
              : 'Save your email and mobile number for room alerts and withdrawals (locks permanently after OTP verification).'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveContact} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profileEmail" className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-cyan-400" /> Email Address
                </Label>
                {lockEmailInput && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300">
                    <Lock className="h-3 w-3" /> {isGoogleLinked ? 'Google Linked' : 'Fixed'}
                  </span>
                )}
              </div>
              <Input
                id="profileEmail"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                disabled={lockEmailInput}
                placeholder="name@gmail.com"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="profilePhone" className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-emerald-400" /> Phone Number (+91)
                </Label>
                {lockContactAll && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                    <Lock className="h-3 w-3" /> Fixed
                  </span>
                )}
              </div>
              <Input
                id="profilePhone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                disabled={lockContactAll}
                placeholder="+91 9876543210"
              />
            </div>

            {!lockContactAll && (
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" disabled={contactSaving}>
                  {contactSaving ? 'Saving...' : 'Save Email & Phone'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
