'use client';

/**
 * File: src/app/[locale]/forgot-password/page.tsx
 * Kya Kam Hai (Job): Next.js Client page rendering view & SEO metadata for /[locale]/forgot-password.
 * Controls Features: One-time permanent Free Fire UID/IGN/level account lock, Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ForgotPasswordPage.
 * Endpoints: /api/v1/auth/session-summary, /api/v1/auth/password-reset/otp, /api/v1/profile/verify-lock.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { Link, useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TurnstileWidget } from '@/components/security/turnstile-widget';
import { checkTrustedTurnstileDevice } from '@/lib/utilities/turnstile-client';
import { readClientCookie } from '@/lib/utilities/client-cookies';

function autoNormalizeGmail(raw: string): string {
  const v = raw.trim();
  if (!v || v.includes('@')) return v;
  return `${v}@gmail.com`;
}

export default function ForgotPasswordPage() {
  const locale = useLocale();
  const t = useTranslations('auth');
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [fixedAccountEmail, setFixedAccountEmail] = useState('');
  const [sentSenderLabel, setSentSenderLabel] = useState<string>('aryanrajppm@gmail.com');
  const [step, setStep] = useState<'request' | 'verify_otp' | 'set_password' | 'done'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [cfDeviceTrusted, setCfDeviceTrusted] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const queryEmail = params.get('email')?.trim();
        const queryCode = (params.get('code') ?? '').replace(/\D/g, '').slice(0, 8);
        const savedEmail =
          localStorage.getItem('arenax_saved_email')?.trim() || readClientCookie('ax_login_email') || '';
        const prefill = queryEmail || savedEmail;
        if (prefill) setEmail(prefill);
        if (queryCode.length >= 6 && prefill) {
          setOtpCode(queryCode);
          setStep('verify_otp');
          navigator.clipboard?.writeText(queryCode).catch(() => {});
          params.delete('code');
          const nextSearch = params.toString();
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`
          );
        }
      }

      fetch('/api/v1/auth/session-summary', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((summary: { isLoggedIn?: boolean; email?: string } | null) => {
          if (!active || !summary?.isLoggedIn || !summary.email) return;
          const fixed = summary.email.trim().toLowerCase();
          if (fixed) {
            setFixedAccountEmail(fixed);
            setEmail(fixed);
          }
        })
        .catch(() => null);

      checkTrustedTurnstileDevice().then((trusted) => {
        if (active && trusted) setCfDeviceTrusted(true);
      });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleTurnstileSolved = (token: string) => {
    setTurnstileToken(token);
  };

  const showGmailChip = !fixedAccountEmail && email.trim().length >= 2 && !email.includes('@');

  const requestResetOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMessage(null);

    const { configured } = getSupabasePublicConfig();
    if (!configured) {
      const msg = 'Supabase authentication is not configured yet.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const targetEmail = (fixedAccountEmail || autoNormalizeGmail(email)).trim().toLowerCase();
    setEmail(targetEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const msg = 'Please enter a valid Gmail / email address.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    const turnstileConfigured = Boolean(
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
        process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY?.trim()
    );
    if (!cfDeviceTrusted && turnstileConfigured && !turnstileToken) {
      const msg = 'Complete the Cloudflare security check below before requesting OTP.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/v1/auth/password-reset/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          captchaToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Could not send 6-digit password reset OTP.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      const resolvedSender = data.sender || 'aryanrajppm@gmail.com';
      setSentSenderLabel(resolvedSender);
      setCfDeviceTrusted(true);
      setStep('verify_otp');
      setCooldown(60);
      toast.success(`If registered, a 6-digit security code has been sent from ${resolvedSender} to ${targetEmail}.`);
    } catch {
      const msg = 'Network error while requesting 6-digit OTP. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  const verifyOtpOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length < 6) {
      const msg = 'Enter the 6-digit OTP sent to your Gmail.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const cleanEmail = (fixedAccountEmail || email).trim().toLowerCase();
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanOtp,
        type: 'recovery',
      });
      if (verifyErr) {
        const msg = verifyErr.message || 'Invalid or expired 6-digit OTP.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      const [{ data: aal }, { data: list }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const hasTotp = (list?.totp ?? []).some((f) => f.status === 'verified');
      if (hasTotp && aal?.currentLevel !== 'aal2') {
        toast.error('Complete your Google Authenticator 6-digit verification first.');
        router.push(`/mfa?mode=verify&next=${encodeURIComponent(`/${locale}/reset-password?recovery=1`)}`);
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      setStep('set_password');
      toast.success('OTP verified! Now set your new password.');
    } catch {
      const msg = 'Network error verifying OTP. Please retry.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const saveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      const msg = 'New password must be 8+ characters with letters and numbers.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }
    if (newPassword !== confirmPassword) {
      const msg = 'New password and confirm password must match.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setErrorMessage(updateErr.message);
        toast.error(updateErr.message);
        return;
      }

      await fetch('/api/v1/profile/verify-lock', { method: 'POST' }).catch(() => null);

      setStep('done');
      toast.success('Password updated & account verified.');
      setTimeout(() => {
        window.location.href = `/${locale}`;
      }, 900);
    } catch {
      const msg = 'Network error updating password. Please retry.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#090D16] px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-md">
        <Card className="rounded-2xl border border-slate-800 border-t-2 border-t-amber-400/70 bg-[#111622] shadow-2xl">
          <CardHeader className="space-y-1.5 pb-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="default" className="w-fit text-[10px] uppercase tracking-wider">
                GMAIL 6-DIGIT OTP
              </Badge>
              <span className="text-[11px] font-medium text-slate-400">
                {step === 'request'
                  ? '1/3 · Email'
                  : step === 'verify_otp'
                    ? '2/3 · Verify OTP'
                    : step === 'set_password'
                      ? '3/3 · New Password'
                      : 'Completed'}
              </span>
            </div>
            <CardTitle className="font-display text-xl font-bold text-white sm:text-2xl">
              {t('resetPasswordTitle')}
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              {step === 'request'
                ? fixedAccountEmail
                  ? `OTP will be sent to your fixed Gmail (${fixedAccountEmail}).`
                  : 'Enter your registered Gmail to receive a 6-digit OTP.'
                : step === 'verify_otp'
                  ? `Enter the 6-digit OTP sent from ${sentSenderLabel} to ${email}.`
                  : step === 'set_password'
                    ? `OTP verified for ${email}. Create your new password below.`
                    : 'Password updated successfully.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {errorMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            {step === 'done' ? (
              <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Password Updated</span>
                </div>
                <Button size="sm" asChild className="w-full">
                  <Link href="/">Go to Home</Link>
                </Button>
              </div>
            ) : step === 'verify_otp' ? (
              <form onSubmit={verifyOtpOnly} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="resetOtp">6-Digit OTP Code *</Label>
                    {otpCode.length >= 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(otpCode).then(
                            () => toast.success('OTP copied!'),
                            () => toast.info('Select the code box to copy.')
                          );
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-sky-400/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        <Copy className="h-3 w-3" />
                        <span>Copy Code</span>
                      </button>
                    )}
                  </div>
                  <Input
                    id="resetOtp"
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="123456"
                    className="text-center font-mono text-lg font-bold tracking-[0.3em]"
                  />
                </div>

                <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading || otpCode.length < 6}>
                  <ShieldCheck className="h-4 w-4" />
                  <span>{loading ? 'Verifying OTP...' : 'Verify OTP'}</span>
                </Button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  {!fixedAccountEmail ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStep('request');
                        setOtpCode('');
                        setErrorMessage(null);
                      }}
                      className="cursor-pointer text-slate-400 hover:text-white"
                    >
                      Change Email
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Lock className="h-3 w-3" /> Fixed Gmail
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={() => void requestResetOtp()}
                    className="cursor-pointer font-semibold text-amber-300 disabled:text-slate-500"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend 6-Digit OTP'}
                  </button>
                </div>
              </form>
            ) : step === 'set_password' ? (
              <form onSubmit={saveNewPassword} className="space-y-4">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>OTP verified for {email}</span>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="newPass">New Password (8+ chars, letters + numbers) *</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="newPass"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter strong password"
                      className="pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      className="absolute right-3 top-3 cursor-pointer text-slate-400 hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirmPass">Confirm New Password *</Label>
                  <Input
                    id="confirmPass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                  />
                </div>

                <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading}>
                  <ShieldCheck className="h-4 w-4" />
                  <span>{loading ? 'Saving Password...' : 'Save New Password'}</span>
                </Button>
              </form>
            ) : (
              <form onSubmit={requestResetOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="resetEmail">{t('email')}</Label>
                    {fixedAccountEmail && (
                      <Badge variant="success" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-300">
                        <Lock className="h-2.5 w-2.5" /> Fixed Account Email
                      </Badge>
                    )}
                  </div>
                  <div className="relative">
                    {fixedAccountEmail && (
                      <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-emerald-400" />
                    )}
                    <Input
                      id="resetEmail"
                      type="text"
                      inputMode="email"
                      required
                      readOnly={Boolean(fixedAccountEmail)}
                      value={email}
                      onChange={(e) => {
                        if (!fixedAccountEmail) setEmail(e.target.value);
                      }}
                      onBlur={() => {
                        if (!fixedAccountEmail && email.trim() && !email.includes('@')) {
                          setEmail(autoNormalizeGmail(email));
                        }
                      }}
                      placeholder="playername@gmail.com"
                      className={fixedAccountEmail ? 'border-emerald-500/35 bg-slate-900/70 pl-9 text-slate-200' : undefined}
                    />
                  </div>
                  {showGmailChip && (
                    <button
                      type="button"
                      onClick={() => setEmail(autoNormalizeGmail(email))}
                      className="cursor-pointer rounded-md border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-400/20"
                    >
                      + Use {email.trim()}@gmail.com
                    </button>
                  )}
                </div>

                {!cfDeviceTrusted && (
                  <TurnstileWidget size="normal" action="squadwar_auth" resetKey={turnstileResetKey} onToken={handleTurnstileSolved} />
                )}
                <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading}>
                  <KeyRound className="h-4 w-4" />
                  <span>{loading ? 'Sending 6-Digit OTP...' : 'Send 6-Digit Reset OTP'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <div className="pt-1 text-center">
                  <Link href="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:underline">
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Login
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
