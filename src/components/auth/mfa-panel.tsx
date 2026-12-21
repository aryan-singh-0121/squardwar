'use client';

/**
 * File: src/components/auth/mfa-panel.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (mfa-panel) used across Squad War screens.
 * Controls Features: Google Authenticator (2FA), Set Up Google Authenticator, Verify Your Identity.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TotpFactorItem, MfaPanel.
 * Endpoints: /api/v1/auth/mfa-status.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  ShieldCheck,
  QrCode,
  KeyRound,
  Copy,
  CheckCircle2,
  AlertCircle,
  Lock,
  Plus,
  Trash2,
  LogOut,
  ArrowRight,
  Smartphone,
} from 'lucide-react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface TotpFactorItem {
  id: string;
  friendlyName: string;
  status: 'verified' | 'unverified';
  createdAt: string;
}

export function MfaPanel({
  mode = 'verify',
  isAdmin = false,
  required = false,
  nextUrl = '/dashboard',
}: {
  mode?: 'verify' | 'enroll' | 'prompt' | 'settings';
  isAdmin?: boolean;
  required?: boolean;
  nextUrl?: string;
}) {
  const locale = useLocale();
  const router = useRouter();

  const [activeMode, setActiveMode] = useState<'verify' | 'enroll' | 'prompt' | 'settings'>(mode);
  const [factors, setFactors] = useState<TotpFactorItem[]>([]);
  const [selectedFactorId, setSelectedFactorId] = useState<string>('');
  const [currentLevel, setCurrentLevel] = useState<'aal1' | 'aal2'>('aal1');
  const [loadingFactors, setLoadingFactors] = useState(true);

  // Enroll state
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [qrSrc, setQrSrc] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [friendlyLabel, setFriendlyLabel] = useState('Google Authenticator');

  // Verify / code input state
  const [otpCode, setOtpCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadMfaState = useCallback(async () => {
    setLoadingFactors(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const [{ data: aal }, { data: list }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const verified = (list?.totp ?? [])
        .filter((f) => f.status === 'verified')
        .map((f) => ({
          id: f.id,
          friendlyName: f.friendly_name || 'Google Authenticator',
          status: f.status as 'verified',
          createdAt: f.created_at,
        }));
      setFactors(verified);
      setSelectedFactorId((prev) => (prev && verified.some((v) => v.id === prev) ? prev : verified[0]?.id ?? ''));
      setCurrentLevel((aal?.currentLevel as 'aal1' | 'aal2') ?? 'aal1');
    } catch {
      // Keep current state safely
    } finally {
      setLoadingFactors(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadMfaState();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMfaState]);

  const startEnrollment = useCallback(async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data: list } = await supabase.auth.mfa.listFactors();

      // Remove stale unverified pending factors before creating a fresh enrollment
      const staleUnverified = (list?.all ?? []).filter(
        (f) => f.factor_type === 'totp' && f.status !== 'verified'
      );
      for (const stale of staleUnverified) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id }).catch(() => {});
      }

      const nameToUse =
        factors.length === 0
          ? friendlyLabel.trim() || 'Google Authenticator'
          : `Google Authenticator (${factors.length + 1})`;

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: nameToUse,
      });

      if (error || !data) {
        const msg = error?.message || 'Could not initialize Google Authenticator setup.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      setEnrollingId(data.id);
      setManualSecret(data.totp.secret);

      if (data.totp.qr_code) {
        setQrSrc(data.totp.qr_code);
      } else if (data.totp.uri) {
        const pngDataUrl = await QRCode.toDataURL(data.totp.uri, { width: 220, margin: 1 });
        setQrSrc(pngDataUrl);
      }

      setOtpCode('');
      setActiveMode('enroll');
    } finally {
      setBusy(false);
    }
  }, [factors.length, friendlyLabel]);

  // Auto-initialize QR setup when landing directly on enroll screen
  useEffect(() => {
    if (mode === 'enroll' && !enrollingId && !loadingFactors) {
      const timer = setTimeout(() => {
        void startEnrollment();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [mode, enrollingId, loadingFactors, startEnrollment]);

  const handleVerifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit code shown in Google Authenticator.');
      return;
    }
    if (!enrollingId) {
      setErrorMsg('Setup session expired. Reloading QR...');
      await startEnrollment();
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId: enrollingId,
      });
      if (challengeErr || !challengeData) {
        const msg = challengeErr?.message || 'Could not create MFA challenge.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: enrollingId,
        challengeId: challengeData.id,
        code: cleanCode,
      });

      if (verifyErr) {
        const msg = verifyErr.message || 'Incorrect 6-digit code. Check your authenticator clock and retry.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setEnrollingId(null);
      setQrSrc(null);
      setManualSecret(null);
      setOtpCode('');
      toast.success('Google Authenticator enabled and verified (AAL2 active)!');

      if (mode === 'settings') {
        setActiveMode('settings');
        await loadMfaState();
        router.refresh();
      } else {
        window.location.href = nextUrl;
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Open Google Authenticator and enter the 6-digit code.');
      return;
    }

    const factorId = selectedFactorId || factors[0]?.id;
    if (!factorId) {
      setErrorMsg('No verified Google Authenticator factor found for this account.');
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeErr || !challengeData) {
        const msg = challengeErr?.message || 'Failed to start verification challenge.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData.id,
        code: cleanCode,
      });

      if (verifyErr) {
        const msg = verifyErr.message || 'Incorrect 6-digit verification code.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel !== 'aal2') {
        setErrorMsg('Could not upgrade session to AAL2. Please try again.');
        return;
      }

      setOtpCode('');
      toast.success('Identity verified (AAL2). Welcome back!');
      if (mode === 'settings') {
        setActiveMode('settings');
        await loadMfaState();
        router.refresh();
      } else {
        window.location.href = nextUrl;
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFactor = async (factorId: string) => {
    setErrorMsg(null);
    if (isAdmin && factors.length <= 1) {
      toast.error('Admin accounts require mandatory Google Authenticator MFA. Add a replacement device first.');
      return;
    }
    if (currentLevel !== 'aal2') {
      toast.info('Verify your current 6-digit code to upgrade to AAL2 before removing a device.');
      setSelectedFactorId(factorId);
      setActiveMode('verify');
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        setErrorMsg(error.message);
        toast.error(error.message);
        return;
      }
      toast.success('Authenticator device removed.');
      await loadMfaState();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSkipPrompt = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/mfa-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'skip_prompt' }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        toast.error(d?.error || 'Could not skip MFA setup.');
        return;
      }
      window.location.href = nextUrl;
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    window.location.href = `/${locale}/login`;
  };

  if (activeMode === 'prompt') {
    return (
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <Badge variant="success" className="w-fit">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" /> OPTIONAL SECURITY BOOST (FREE)
          </Badge>
          <CardTitle className="ax-booyah-text mt-2 text-2xl">
            Google Authenticator (2FA)
          </CardTitle>
          <CardDescription className="text-slate-300">
            Add 2-step security for withdrawals and account actions.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300">
            Offline 6-digit codes — no SMS needed. Enable anytime in Settings.
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              className="ax-ff-btn-gold flex-1 border-0"
              disabled={busy}
              onClick={startEnrollment}
            >
              <QrCode className="h-4 w-4" />
              <span>Enable Google Authenticator</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            {!required && !isAdmin && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={handleSkipPrompt}
              >
                Skip for Now
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (activeMode === 'enroll') {
    return (
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant={isAdmin ? 'warning' : 'success'}>
              <Lock className="mr-1 h-3 w-3" />
              {isAdmin ? 'MANDATORY ADMIN SECURITY' : 'FREE SUPABASE TOTP MFA'}
            </Badge>
          </div>
          <CardTitle className="ax-booyah-text mt-2 text-2xl">
            Set Up Google Authenticator
          </CardTitle>
          <CardDescription className="text-slate-300">
            Scan the QR or enter the key, then type the 6-digit code.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {qrSrc ? (
            <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/85 p-5 sm:flex-row">
              <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-lg">
                <img src={qrSrc} alt="Google Authenticator QR Code" className="h-40 w-40 object-contain" />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <Label className="text-xs text-slate-400">Manual Setup Secret Key</Label>
                  <div className="mt-1 flex items-center gap-2">
                    <Input
                      readOnly
                      value={manualSecret ?? ''}
                      className="font-mono text-xs tracking-wider"
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      onClick={() => {
                        if (manualSecret) {
                          navigator.clipboard.writeText(manualSecret);
                          toast.success('Manual setup key copied!');
                        }
                      }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-slate-400">
                  In Google Authenticator: <strong>+ &rarr; Scan QR</strong> or <strong>Enter key</strong>.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-sm text-slate-400">
              Generating your secure TOTP QR code...
            </div>
          )}

          <form onSubmit={handleVerifyEnroll} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="mfa-enroll-otp">6-Digit Authenticator Code *</Label>
              <Input
                id="mfa-enroll-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="h-12 text-center font-mono text-2xl tracking-[0.45em]"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                type="submit"
                size="lg"
                className="ax-ff-btn-gold flex-1 border-0"
                disabled={busy || otpCode.length !== 6}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{busy ? 'Activating...' : 'Verify and Enable'}</span>
              </Button>

              {mode === 'settings' ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEnrollingId(null);
                    setActiveMode('settings');
                  }}
                >
                  Cancel
                </Button>
              ) : !required && !isAdmin ? (
                <Button type="button" variant="outline" disabled={busy} onClick={handleSkipPrompt}>
                  Skip
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled={busy} onClick={handleSignOut}>
                  <LogOut className="h-4 w-4" /> Sign Out
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  if (activeMode === 'verify') {
    return (
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <Badge variant={isAdmin ? 'warning' : 'default'} className="w-fit">
            <KeyRound className="mr-1 h-3 w-3" />
            {isAdmin ? 'ADMIN AAL2 VERIFICATION' : '2-STEP SECURITY CHECK'}
          </Badge>
          <CardTitle className="ax-booyah-text mt-2 text-2xl">Verify Your Identity</CardTitle>
          <CardDescription className="text-slate-300">
            Enter your 6-digit Google Authenticator code.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {factors.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="mfa-factor-select">Authenticator Device</Label>
              <select
                id="mfa-factor-select"
                value={selectedFactorId}
                onChange={(e) => setSelectedFactorId(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white"
              >
                {factors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.friendlyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="mfa-verify-otp">6-Digit Code *</Label>
              <Input
                id="mfa-verify-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="h-12 text-center font-mono text-2xl tracking-[0.45em]"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button
                type="submit"
                size="lg"
                className="ax-ff-btn-gold flex-1 border-0"
                disabled={busy || loadingFactors || otpCode.length !== 6}
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{busy ? 'Verifying...' : 'Verify'}</span>
              </Button>
              {mode === 'settings' ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setActiveMode('settings')}
                >
                  Back
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled={busy} onClick={handleSignOut}>
                  <LogOut className="h-4 w-4" /> Sign Out
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  // Settings management panel
  return (
    <Card className="ax-ff-frame border-emerald-500/35">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-xl">
            <Smartphone className="h-5 w-5 text-emerald-400" />
            <span>Google Authenticator (TOTP 2FA)</span>
          </CardTitle>
          <CardDescription className="text-slate-300">
            2FA security for payouts &amp; password changes.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={factors.length > 0 ? 'success' : isAdmin ? 'danger' : 'warning'}>
            {factors.length > 0
              ? `Enabled (${factors.length} device${factors.length > 1 ? 's' : ''})`
              : isAdmin
                ? 'Mandatory for Admin'
                : 'Not Enabled'}
          </Badge>
          {factors.length > 0 && (
            <Badge variant={currentLevel === 'aal2' ? 'success' : 'warning'}>
              Session: {currentLevel.toUpperCase()}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {loadingFactors ? (
          <p className="text-xs text-slate-400">Checking registered authenticator devices...</p>
        ) : (
          <>
            {factors.length > 0 && (
              <div className="space-y-2">
                {factors.map((f) => {
                  const lockedLastAdmin = isAdmin && factors.length <= 1;
                  return (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-white">{f.friendlyName}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          Status: {f.status} &bull; Added {new Date(f.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {currentLevel !== 'aal2' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedFactorId(f.id);
                              setActiveMode('verify');
                            }}
                          >
                            Verify AAL2
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy || lockedLastAdmin}
                          title={
                            lockedLastAdmin
                              ? 'Admin accounts cannot remove their last authenticator factor'
                              : 'Disable this authenticator device'
                          }
                          onClick={() => handleRemoveFactor(f.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{lockedLastAdmin ? 'Admin Required' : 'Disable'}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1 space-y-1.5">
                <Label htmlFor="mfa-device-label" className="text-xs">
                  Authenticator Device Label
                </Label>
                <Input
                  id="mfa-device-label"
                  value={friendlyLabel}
                  onChange={(e) => setFriendlyLabel(e.target.value)}
                  placeholder="Google Authenticator"
                  maxLength={40}
                />
              </div>
              <Button
                type="button"
                className="ax-ff-btn-gold border-0"
                disabled={busy}
                onClick={startEnrollment}
              >
                <Plus className="h-4 w-4" />
                <span>{factors.length > 0 ? 'Add Another Authenticator' : 'Enable Google Authenticator'}</span>
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
