'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import {
  Link2,
  Mail,
  Smartphone,
  KeyRound,
  CheckCircle2,
  Globe,
  Camera,
  Trash2,
  Sparkles,
  ShieldCheck,
  HardDrive,
  Gamepad2,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MfaPanel } from '@/components/auth/mfa-panel';
import { ReferralRewardsPanel } from '@/components/dashboard/referral-rewards-panel';

export function AccountLinkingPanel({
  userId,
  username,
  currentFullName = '',
  currentGameNickname = '',
  currentFreefireUid = '',
  referralCode,
  currentEmail,
  currentPhone,
  identities = [],
  isAdmin = false,
}: {
  userId?: string;
  username?: string;
  currentFullName?: string;
  currentGameNickname?: string;
  currentFreefireUid?: string;
  referralCode?: string;
  currentEmail?: string;
  currentPhone?: string;
  identities?: Array<{ provider?: string; identity_id?: string }>;
  isAdmin?: boolean;
}) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations('auth');
  const router = useRouter();

  const avatarStorageKey = userId ? `arenax_local_avatar_${userId}` : 'arenax_local_avatar_guest';

  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState(currentEmail ?? '');
  const [newPhone, setNewPhone] = useState(currentPhone ?? '+91');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [awaitingPhoneOtp, setAwaitingPhoneOtp] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [freeCodeInfo, setFreeCodeInfo] = useState<{ code: string; expires_at: string } | null>(null);
  const [fullName, setFullName] = useState(currentFullName);
  const [gameNickname, setGameNickname] = useState(currentGameNickname);
  const [freefireUid, setFreefireUid] = useState(currentFreefireUid);
  const [busy, setBusy] = useState(false);

  const handleSaveGameProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName.trim() || undefined,
          game_nickname: gameNickname.trim() || undefined,
          freefire_uid: freefireUid.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not update game profile');
        return;
      }
      toast.success('Free Fire profile settings saved!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem(avatarStorageKey);
        if (stored) setLocalAvatar(stored);
      } catch {
        // Ignore storage access errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [avatarStorageKey]);

  const saveLocalAvatar = (dataUrl: string) => {
    try {
      localStorage.setItem(avatarStorageKey, dataUrl);
      setLocalAvatar(dataUrl);
      window.dispatchEvent(new Event('arenax-avatar-updated'));
      toast.success('Profile picture saved locally on this device (₹0 cloud storage cost)!');
    } catch {
      toast.error('Image is too large for browser local storage. Try a smaller photo.');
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
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        saveLocalAvatar(compressed);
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

  const handleLinkEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail =
      newEmail.trim() && !newEmail.includes('@') ? `${newEmail.trim()}@gmail.com` : newEmail.trim();
    setNewEmail(targetEmail);
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.updateUser({ email: targetEmail });
      if (error) toast.error(error.message);
      else toast.success('Verification email sent. Confirm via inbox link to complete email linking.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPhoneLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.updateUser({ phone: newPhone });
      if (error) toast.error(error.message);
      else {
        setAwaitingPhoneOtp(true);
        toast.success(`Verification OTP sent to ${newPhone}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPhoneLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.verifyOtp({
        phone: newPhone,
        token: phoneOtp,
        type: 'phone_change',
      });
      if (error) toast.error(error.message);
      else {
        setAwaitingPhoneOtp(false);
        setPhoneOtp('');
        toast.success('Mobile number verified and linked to your account.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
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

  const generateFreeDbCode = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/free-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', purpose: 'account_verify' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not generate free DB code');
        return;
      }
      setFreeCodeInfo(data.generated);
      toast.success('6-digit PostgreSQL verification code generated free!');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Player Game Profile & Free Fire UID Settings */}
      <Card className="ax-ff-frame border-amber-400/35">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Gamepad2 className="h-5 w-5 text-amber-400" />
              <span className="ax-booyah-text uppercase">Player Account &amp; Game Settings</span>
            </CardTitle>
            <Badge variant="muted">@{username}</Badge>
          </div>
          <CardDescription className="text-slate-300">
            Keep your Free Fire In-Game Name (IGN) and numeric UID updated for instant custom room verification.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveGameProfile} className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="settingsFullName" className="text-xs text-slate-300">Full Name</Label>
              <Input
                id="settingsFullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="settingsIgn" className="text-xs text-slate-300">Free Fire IGN</Label>
              <Input
                id="settingsIgn"
                value={gameNickname}
                onChange={(e) => setGameNickname(e.target.value)}
                placeholder="e.g. ARYAN_PRO"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="settingsUid" className="text-xs text-slate-300">Free Fire UID</Label>
              <div className="flex gap-2">
                <Input
                  id="settingsUid"
                  value={freefireUid}
                  onChange={(e) => setFreefireUid(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456789"
                  className="font-mono"
                />
                <Button type="submit" disabled={busy} className="ax-ff-btn-gold shrink-0 border-0">
                  Save
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Referral & Rewards Hub Inside Settings */}
      <ReferralRewardsPanel initialReferralCode={referralCode} />

      {/* Free Google Authenticator TOTP 2FA Management */}
      <MfaPanel mode="settings" isAdmin={isAdmin} nextUrl={`/${locale}/dashboard/settings`} />

      {/* Local-First Profile Photo Card (Saved ONLY in browser localStorage) */}
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Camera className="h-5 w-5 text-amber-400" />
              <span className="ax-booyah-text uppercase">Local Device Profile Picture</span>
            </CardTitle>
            <Badge variant="success">
              <HardDrive className="mr-1 h-3 w-3" /> Saved Locally on Device
            </Badge>
          </div>
          <CardDescription className="text-slate-300">
            Upload your custom avatar or choose a Free Fire warrior portrait. Stored locally inside this device&apos;s browser storage for instant load and zero server upload cost.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-5">
          <img
            src={localAvatar || ARENAX_CHARACTERS.queen}
            alt={username || 'Player Avatar'}
            className="h-24 w-24 rounded-2xl border-2 border-amber-400 bg-slate-950 object-cover shadow-xl"
          />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="ax-ff-btn-gold inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs">
                <Camera className="h-4 w-4" />
                <span>Upload Local Photo</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleLocalPhotoPick} />
              </label>
              {localAvatar && (
                <Button type="button" size="sm" variant="outline" onClick={clearLocalAvatar}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-400" /> Remove
                </Button>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-400">Or tap a Free Fire Character:</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(ARENAX_CHARACTERS).map(([key, src]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => saveLocalAvatar(src)}
                    className={`cursor-pointer overflow-hidden rounded-lg border-2 transition hover:scale-105 ${
                      localAvatar === src ? 'border-amber-400 shadow-md' : 'border-slate-800'
                    }`}
                  >
                    <img src={src} alt={key} className="h-10 w-10 object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account Linking (Gmail + Mobile) */}
      <Card className="ax-glow-border">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-2xl">
              <Link2 className="h-5 w-5 text-cyan-400" />
              <span>{t('linkAccountsTitle')}</span>
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              {currentEmail && (
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" /> Email Verified
                </Badge>
              )}
              {currentPhone && (
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" /> Mobile Verified
                </Badge>
              )}
              {identities.map((id, idx) => (
                <Badge key={id.identity_id ?? idx} variant="muted">
                  Provider: {id.provider ?? 'auth'}
                </Badge>
              ))}
            </div>
          </div>
          <CardDescription>{t('linkAccountsDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <form onSubmit={handleLinkEmail} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
            <Label className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-cyan-400" /> Verified Gmail / Email Address
            </Label>
            <Input
              type="text"
              inputMode="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="name@gmail.com"
              required
            />
            <Button type="submit" size="sm" disabled={busy}>
              {currentEmail ? 'Update & Verify Email' : 'Link Verified Email'}
            </Button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
            <Label className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-violet-400" /> Verified Mobile (+91)
            </Label>
            {!awaitingPhoneOtp ? (
              <form onSubmit={handleRequestPhoneLink} className="space-y-3">
                <Input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+919876543210"
                  required
                />
                <Button type="submit" size="sm" disabled={busy}>
                  {currentPhone ? 'Update Mobile via OTP' : 'Link Mobile via OTP'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerifyPhoneLink} className="space-y-3">
                <Input
                  value={phoneOtp}
                  onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit OTP"
                  maxLength={6}
                  required
                  className="font-mono tracking-[0.4em]"
                />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    Verify OTP
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setAwaitingPhoneOtp(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Change Password + Free DB Security Code + Language */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="ax-ff-frame">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <KeyRound className="h-5 w-5 text-emerald-400" />
              <span>Change / Set Password</span>
            </CardTitle>
            <CardDescription>
              Update your ArenaX account password directly from settings (also supports Forgot Password recovery).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpdatePassword} className="space-y-3">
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
              <Button type="submit" disabled={busy} className="w-full">
                Change Password
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="ax-ff-frame">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                <span>Free Database Security Code (₹0)</span>
              </CardTitle>
              <CardDescription>
                Generate a 6-digit verification code directly from Supabase PostgreSQL without any paid SMS gateway.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button type="button" variant="outline" onClick={generateFreeDbCode} disabled={busy} className="w-full">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>Generate Free 6-Digit DB Code</span>
              </Button>
              {freeCodeInfo && (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-center">
                  <p className="text-[11px] text-emerald-300">YOUR POSTGRES CODE (VALID 10 MIN)</p>
                  <p className="font-mono text-2xl font-black tracking-[0.35em] text-white">
                    {freeCodeInfo.code}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="ax-ff-frame border-cyan-400/35">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Sparkles className="h-5 w-5 text-cyan-400" />
                <span>Customer Support &amp; Help Desk</span>
              </CardTitle>
              <CardDescription>
                Need help with match rooms, tournament disputes, wallet requests, or account issues? Chat directly with Squad War Support.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row">
              <Button
                type="button"
                onClick={() => router.push('/dashboard/support')}
                className="flex-1"
              >
                Open Customer Support Chat
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push('/contact')}
                className="sm:w-auto"
              >
                Grievance &amp; Contact
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-xl">
                <Globe className="h-5 w-5 text-cyan-400" />
                <span>Interface Language</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex gap-3">
              <Button
                type="button"
                variant={locale === 'en' ? 'default' : 'outline'}
                onClick={() => router.replace(pathname, { locale: 'en' })}
              >
                English (Default)
              </Button>
              <Button
                type="button"
                variant={locale === 'hi' ? 'default' : 'outline'}
                onClick={() => router.replace(pathname, { locale: 'hi' })}
              >
                हिन्दी (Hindi)
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
