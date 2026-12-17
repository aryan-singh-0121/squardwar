'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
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
import { checkTrustedTurnstileDevice, verifyClientTurnstile } from '@/lib/utilities/turnstile-client';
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

  const [otpChannel, setOtpChannel] = useState<'email' | 'phone'>('email');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [sentPhone, setSentPhone] = useState<string | null>(null);
  const [sentSenderLabel, setSentSenderLabel] = useState<string>('squardsupport@gmail.com');
  const [offerEmailSwitch, setOfferEmailSwitch] = useState(false);
  const [step, setStep] = useState<'request' | 'verify' | 'done'>('request');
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
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const queryEmail = params.get('email')?.trim();
        const savedEmail =
          localStorage.getItem('arenax_saved_email')?.trim() || readClientCookie('ax_login_email') || '';
        const prefill = queryEmail || savedEmail;
        if (prefill) setEmail(prefill);
      }
      checkTrustedTurnstileDevice().then((trusted) => {
        if (trusted) setCfDeviceTrusted(true);
      });
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleTurnstileSolved = async (token: string) => {
    setTurnstileToken(token);
    if (!token) return;
    const res = await verifyClientTurnstile(token, 'squadwar_auth');
    if (res.ok && res.trusted) setCfDeviceTrusted(true);
  };

  const showGmailChip = email.trim().length >= 2 && !email.includes('@');

  const requestResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const { configured } = getSupabasePublicConfig();
    if (!configured) {
      const msg = 'Supabase authentication is not configured yet.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    if (otpChannel === 'phone') {
      const cleanPhone = phoneNumber.replace(/\D/g, '');
      const expectedValid =
        countryCode === '+91' ? /^[0-9]{10}$/.test(cleanPhone) : cleanPhone.length >= 8 && cleanPhone.length <= 14;
      if (!expectedValid) {
        const msg =
          countryCode === '+91'
            ? 'Enter a valid 10-digit Indian mobile number (+91).'
            : 'Enter a valid mobile number linked to your account.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setLoading(true);
      try {
        if (!cfDeviceTrusted) {
          const cfCheck = await verifyClientTurnstile(turnstileToken, 'squadwar_auth');
          if (!cfCheck.ok) {
            const msg = cfCheck.error || 'Complete the human verification check.';
            setErrorMessage(msg);
            toast.error(msg);
            return;
          }
          setCfDeviceTrusted(true);
        }

        const res = await fetch('/api/v1/auth/otp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            countryCode,
            phoneNumber: cleanPhone,
            purpose: 'forgot_password',
            captchaToken: turnstileToken || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const isTrialOrDisabled =
            data.code === 'TWILIO_TRIAL_UNVERIFIED' || data.code === 'PHONE_PROVIDER_UNCONFIGURED';
          setOfferEmailSwitch(isTrialOrDisabled);
          const msg =
            data.code === 'TWILIO_TRIAL_UNVERIFIED'
              ? 'This number is not verified on the SMS trial gateway yet. Use Gmail 6-Digit OTP instead.'
              : data.error || 'Could not send mobile reset OTP.';
          setErrorMessage(msg);
          toast.error(msg);
          return;
        }
        setOfferEmailSwitch(false);
        setSentPhone(data.phone || `${countryCode}${cleanPhone}`);
        setSentSenderLabel(data.sender || 'squardsupport@gmail.com');
      setStep('verify');
        setCooldown(60);
        toast.success(`6-digit OTP sent to ${data.phone || `${countryCode}${cleanPhone}`}.`);
      } catch {
        const msg = 'Network error while requesting mobile OTP.';
        setErrorMessage(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
        setTurnstileToken('');
        setTurnstileResetKey((prev) => prev + 1);
      }
      return;
    }

    const targetEmail = autoNormalizeGmail(email);
    setEmail(targetEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const msg = 'Please enter a valid Gmail / email address.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      if (!cfDeviceTrusted) {
        const cfCheck = await verifyClientTurnstile(turnstileToken, 'squadwar_auth');
        if (!cfCheck.ok) {
          const msg = cfCheck.error || 'Complete the human verification check.';
          setErrorMessage(msg);
          toast.error(msg);
          return;
        }
        setCfDeviceTrusted(true);
      }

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

      setSentSenderLabel(data.sender || 'squardsupport@gmail.com');
      setStep('verify');
      setCooldown(60);
      toast.success(`If registered, a 6-digit OTP has been sent to ${targetEmail}.`);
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

  const verifyOtpAndUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length < 6) {
      const msg = 'Enter the 6-digit OTP sent to your email.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }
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
      if (otpChannel === 'phone') {
        const phoneToVerify = sentPhone || `${countryCode}${phoneNumber.replace(/\D/g, '')}`;
        const otpRes = await fetch('/api/v1/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: phoneToVerify, token: cleanOtp }),
        });
        const otpData = await otpRes.json().catch(() => ({}));
        if (!otpRes.ok) {
          const msg = otpData.error || 'Invalid or expired mobile OTP.';
          setErrorMessage(msg);
          toast.error(msg);
          return;
        }
        await supabase.auth.refreshSession().catch(() => null);
      } else {
        const cleanEmail = email.trim().toLowerCase();
        let { error: verifyErr } = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanOtp,
          type: 'recovery',
        });
        if (verifyErr) {
          const emailFallback = await supabase.auth.verifyOtp({
            email: cleanEmail,
            token: cleanOtp,
            type: 'email',
          });
          if (!emailFallback.error) {
            verifyErr = null;
          }
        }
        if (verifyErr) {
          const msg = verifyErr.message || 'Invalid or expired 6-digit OTP.';
          setErrorMessage(msg);
          toast.error(msg);
          return;
        }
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

      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setErrorMessage(updateErr.message);
        toast.error(updateErr.message);
        return;
      }

      // Permanently lock verified profile data after OTP verification
      await fetch('/api/v1/profile/verify-lock', { method: 'POST' }).catch(() => null);

      setStep('done');
      toast.success('Password updated & account verified (data permanently locked).');
      setTimeout(() => {
        window.location.href = `/${locale}/dashboard`;
      }, 900);
    } catch {
      const msg = 'Network error verifying OTP. Please retry.';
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
        <CardHeader className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="warning" className="w-fit border-amber-400/40 bg-amber-400/10 text-amber-300">
              <Flame className="mr-1 h-3 w-3" /> 6-DIGIT OTP RESET
            </Badge>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <span className={step === 'request' ? 'text-amber-300' : 'text-emerald-400'}>1. Request</span>
              <span>/</span>
              <span className={step === 'verify' ? 'text-amber-300' : step === 'done' ? 'text-emerald-400' : ''}>
                2. OTP &amp; New Password
              </span>
            </div>
          </div>
          <div>
            <CardTitle className="font-display text-2xl font-bold text-white">{t('resetPasswordTitle')}</CardTitle>
            <CardDescription className="mt-1 text-xs text-slate-400">
              {step === 'request'
                ? 'Receive a 6-digit OTP on your registered Gmail or mobile number to reset your password.'
                : step === 'verify'
                  ? otpChannel === 'phone'
                    ? `Enter the 6-digit SMS OTP sent to ${sentPhone || phoneNumber} and set a new password.`
                    : `Enter the 6-digit OTP sent via ${sentSenderLabel} to ${email} and set a new password.`
                  : 'Your password has been updated securely.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMessage && (
            <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMessage}</span>
              </div>
              {offerEmailSwitch && otpChannel === 'phone' && (
                <button
                  type="button"
                  onClick={() => {
                    setOtpChannel('email');
                    setErrorMessage(null);
                    setOfferEmailSwitch(false);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25"
                >
                  <Mail className="h-3 w-3" /> Switch to Gmail 6-Digit OTP
                </button>
              )}
            </div>
          )}

          {step === 'done' ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                <span>Password Updated</span>
              </div>
              <p className="text-xs leading-relaxed">
                Password updated successfully for <strong>{otpChannel === 'phone' ? sentPhone || phoneNumber : email}</strong>. Redirecting to your Player Dashboard...
              </p>
              <Button size="sm" asChild className="w-full">
                <Link href="/dashboard">Go to Dashboard</Link>
              </Button>
            </div>
          ) : step === 'verify' ? (
            <form onSubmit={verifyOtpAndUpdatePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="resetOtp">6-Digit OTP Code *</Label>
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

              <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading || otpCode.length < 6}>
                <ShieldCheck className="h-4 w-4" />
                <span>{loading ? 'Updating Password...' : 'Verify OTP & Reset Password'}</span>
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs">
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
                <button
                  type="button"
                  disabled={cooldown > 0 || loading}
                  onClick={requestResetOtp}
                  className="cursor-pointer font-semibold text-amber-300 disabled:text-slate-500"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend 6-Digit OTP'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={requestResetOtp} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/30 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtpChannel('email');
                    setErrorMessage(null);
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    otpChannel === 'email' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Gmail OTP</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpChannel('phone');
                    setErrorMessage(null);
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    otpChannel === 'phone' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>+91 Number OTP</span>
                </button>
              </div>

              {otpChannel === 'email' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="resetEmail">{t('email')}</Label>
                  <Input
                    id="resetEmail"
                    type="text"
                    inputMode="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => {
                      if (email.trim() && !email.includes('@')) setEmail(autoNormalizeGmail(email));
                    }}
                    placeholder="playername@gmail.com"
                  />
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
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="resetCountryCode">Code</Label>
                    <select
                      id="resetCountryCode"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-sm text-white"
                    >
                      <option value="+91">IN +91</option>
                      <option value="+977">NP +977</option>
                      <option value="+880">BD +880</option>
                      <option value="+971">AE +971</option>
                    </select>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="resetPhone">Mobile Number</Label>
                    <Input
                      id="resetPhone"
                      type="tel"
                      required
                      maxLength={countryCode === '+91' ? 10 : 14}
                      value={phoneNumber}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        setPhoneNumber(digits.slice(0, countryCode === '+91' ? 10 : 14));
                      }}
                      placeholder="9876543210"
                    />
                  </div>
                </div>
              )}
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
