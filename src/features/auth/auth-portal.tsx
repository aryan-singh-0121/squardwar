'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  Smartphone,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Sparkles,
  Lock,
  User,
  AtSign,
  Zap,
  Trophy,
  Gift,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { sanitizeRedirectPath } from '@/lib/utilities/sanitize';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HeroReveal } from '@/components/animations/motion-primitives';
import { TurnstileWidget } from '@/components/security/turnstile-widget';
import {
  checkTrustedTurnstileDevice,
  verifyClientTurnstile,
} from '@/lib/utilities/turnstile-client';

const COUNTRY_CODES = [
  { code: '+91', label: 'IN +91' },
  { code: '+977', label: 'NP +977' },
  { code: '+880', label: 'BD +880' },
  { code: '+971', label: 'AE +971' },
  { code: '+1', label: 'US +1' },
  { code: '+44', label: 'UK +44' },
];

const SQUAD_AVATARS = [
  { name: 'Booyah Queen', src: ARENAX_CHARACTERS.queen },
  { name: 'Samurai Ghost', src: ARENAX_CHARACTERS.samurai },
  { name: 'Apex Striker', src: ARENAX_CHARACTERS.striker },
  { name: 'Squad Captain', src: ARENAX_CHARACTERS.captain },
];

function GmailQuickChip({
  value,
  onApply,
}: {
  value: string;
  onApply: (nextEmail: string) => void;
}) {
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.includes('@')) return null;
  return (
    <button
      type="button"
      onClick={() => onApply(`${trimmed}@gmail.com`)}
      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-amber-300 hover:text-amber-200 hover:underline"
    >
      <span>Use</span>
      <span className="font-mono">{trimmed}@gmail.com</span>
    </button>
  );
}

function OtpDigitBoxes({
  idPrefix,
  value,
  onChange,
  length = 6,
}: {
  idPrefix: string;
  value: string;
  onChange: (nextValue: string) => void;
  length?: 6 | 8;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');
  const maxIndex = length - 1;

  const setDigitAt = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      onChange(digits.map((d, i) => (i === index ? '' : d)).join(''));
      return;
    }

    if (clean.length > 1) {
      const pasted = (value.slice(0, index) + clean).replace(/\D/g, '').slice(0, length);
      onChange(pasted);
      inputRefs.current[Math.min(pasted.length, maxIndex)]?.focus();
      return;
    }

    const nextChars = [...digits];
    nextChars[index] = clean;
    onChange(nextChars.join('').slice(0, length));
    if (index < maxIndex) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  return (
    <div className={`grid gap-1.5 ${length === 8 ? 'grid-cols-8' : 'grid-cols-6 gap-2'}`}>
      {digits.map((digit, index) => (
        <input
          key={`${idPrefix}-${index}`}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          id={index === 0 ? `${idPrefix}-0` : undefined}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          value={digit}
          aria-label={`Digit ${index + 1} of ${length}`}
          onChange={(e) => setDigitAt(index, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[index] && index > 0) {
              inputRefs.current[index - 1]?.focus();
            }
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
            if (pasted) {
              e.preventDefault();
              onChange(pasted);
              inputRefs.current[Math.min(pasted.length, maxIndex)]?.focus();
            }
          }}
          className={`${length === 8 ? 'h-11 text-base' : 'h-12 text-lg'} w-full rounded-xl border border-white/15 bg-black/40 text-center font-mono font-bold text-amber-200 transition-all focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/20`}
        />
      ))}
    </div>
  );
}

export function AuthPortal({
  mode,
  nextUrl,
}: {
  mode: 'login' | 'register';
  nextUrl?: string;
}) {
  const locale = useLocale();
  const t = useTranslations('auth');
  const tNav = useTranslations('nav');

  const safeNext = sanitizeRedirectPath(nextUrl, `/${locale}/dashboard`);
  const { url: supabaseUrl, anonKey: supabaseAnonKey, configured } = getSupabasePublicConfig();

  const [authTab, setAuthTab] = useState<'email' | 'free_code' | 'phone'>('email');
  const [authCapabilities, setAuthCapabilities] = useState<{
    google: boolean;
    apple: boolean;
    phone: boolean;
  } | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [referralCode, setReferralCode] = useState('');
  const [freeOtpEmail, setFreeOtpEmail] = useState('');
  const [freeOtpSent, setFreeOtpSent] = useState(false);
  const [freeOtpToken, setFreeOtpToken] = useState('');
  const [freeOtpCodeLength, setFreeOtpCodeLength] = useState<6 | 8>(6);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [cfDeviceTrusted, setCfDeviceTrusted] = useState(false);
  const [twilioTrialBlocked, setTwilioTrialBlocked] = useState(false);
  const [rememberHandle, setRememberHandle] = useState(true);

  const resetTurnstile = () => {
    setTurnstileToken('');
    setTurnstileResetKey((prev) => prev + 1);
  };

  const handleTurnstileSolved = async (token: string) => {
    setTurnstileToken(token);
    if (!token) return;
    const res = await verifyClientTurnstile(token, 'squadwar_auth');
    if (res.ok && res.trusted) {
      setCfDeviceTrusted(true);
    }
  };
  const [showReferralField, setShowReferralField] = useState(false);

  useEffect(() => {
    checkTrustedTurnstileDevice().then((trusted) => {
      if (trusted) setCfDeviceTrusted(true);
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = setTimeout(() => {
      const sp = new URLSearchParams(window.location.search);
      const ref = sp.get('ref')?.trim();
      const errParam = sp.get('error')?.trim();
      if (errParam) {
        const messageMap: Record<string, string> = {
          auth_callback_failed: 'Authentication could not be completed. Please try signing in again.',
          access_denied: 'Sign-in request was cancelled or denied.',
          otp_expired: 'Verification or recovery link expired. Please request a fresh link.',
        };
        setFormError(messageMap[errParam] ?? 'Authentication could not be completed. Please try again.');
      }
      if (ref) {
        const upper = ref.toUpperCase();
        setReferralCode(upper);
        setShowReferralField(true);
        localStorage.setItem('arenax_pending_ref', upper);
      } else {
        const saved = localStorage.getItem('arenax_pending_ref');
        if (saved) setReferralCode(saved);
      }
      const savedHandle = localStorage.getItem('arenax_saved_email');
      if (savedHandle) {
        setEmail((prev) => prev || savedHandle);
        setFreeOtpEmail((prev) => prev || savedHandle);
      }
    }, 0);

    if (configured && supabaseUrl && supabaseAnonKey) {
      fetch(`${supabaseUrl}/auth/v1/settings`, {
        headers: { apikey: supabaseAnonKey },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((settings: { external?: { google?: boolean; apple?: boolean; phone?: boolean } } | null) => {
          if (settings?.external) {
            setAuthCapabilities({
              google: Boolean(settings.external.google),
              apple: Boolean(settings.external.apple),
              phone: Boolean(settings.external.phone),
            });
          }
        })
        .catch(() => {});
    }

    return () => clearTimeout(timer);
  }, [configured, supabaseUrl, supabaseAnonKey]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalizeGmail = (raw: string) => {
    const v = raw.trim();
    if (!v || v.includes('@')) return v;
    return `${v}@gmail.com`;
  };

  const navigateAfterLogin = async (target: string) => {
    const pendingRef =
      referralCode.trim() ||
      (typeof window !== 'undefined' ? localStorage.getItem('arenax_pending_ref')?.trim() ?? '' : '');
    if (pendingRef || mode === 'register') {
      await fetch('/api/v1/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingRef ? { referralCode: pendingRef } : {}),
      }).catch(() => {});
      if (typeof window !== 'undefined') {
        localStorage.removeItem('arenax_pending_ref');
      }
    }

    let destination = target;
    try {
      const res = await fetch('/api/v1/auth/mfa-status', { cache: 'no-store' });
      if (res.ok) {
        const mfa = (await res.json()) as {
          isAdmin?: boolean;
          requiresAdminEnrollment?: boolean;
          requiresOtpVerification?: boolean;
          hasVerifiedTotp?: boolean;
          promptSkipped?: boolean;
        };
        if (!nextUrl && mfa.isAdmin) {
          destination = `/${locale}/admin`;
        }
        if (mfa.requiresAdminEnrollment && destination.startsWith(`/${locale}/admin`)) {
          window.location.href = `/${locale}/mfa?mode=enroll&required=1&next=${encodeURIComponent(destination)}`;
          return;
        }
        if (mfa.requiresOtpVerification) {
          window.location.href = `/${locale}/mfa?mode=verify&next=${encodeURIComponent(destination)}`;
          return;
        }
      }
    } catch {
      // Fallback safely to server-guarded target route
    }
    window.location.href = destination;
  };

  const handleOAuthLogin = async (provider: 'google' | 'apple') => {
    const label = provider === 'google' ? 'Google' : 'Apple';
    setFormError(null);
    if (!configured) {
      const msg = 'Supabase credentials are not configured in .env.local yet.';
      setFormError(msg);
      toast.error(msg);
      return;
    }
    setLoading(true);
    try {
      let enabled = authCapabilities?.[provider];
      if (enabled === undefined && supabaseUrl && supabaseAnonKey) {
        const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
          headers: { apikey: supabaseAnonKey },
        }).catch(() => null);
        if (res?.ok) {
          const settings = (await res.json()) as {
            external?: { google?: boolean; apple?: boolean; phone?: boolean };
          };
          const caps = {
            google: Boolean(settings.external?.google),
            apple: Boolean(settings.external?.apple),
            phone: Boolean(settings.external?.phone),
          };
          enabled = caps[provider];
          setAuthCapabilities(caps);
        }
      }

      if (enabled === false) {
        const msg = `${label} Sign-In is temporarily unavailable right now. Please sign in with Password or Free Email OTP below.`;
        setFormError(msg);
        setLoading(false);
        return;
      }

      const supabase = createBrowserSupabaseClient();
      const refQuery = referralCode.trim() ? `&ref=${encodeURIComponent(referralCode.trim())}` : '';
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}${refQuery}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      });
      if (error) {
        setFormError(error.message);
        toast.error(error.message);
        setLoading(false);
      }
    } catch {
      setFormError(`Could not start ${label} Sign-In. Please check your network and try again.`);
      toast.error(`Could not start ${label} Sign-In.`);
      setLoading(false);
    }
  };

  const handleSendFreeEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!configured) {
      toast.error('Supabase credentials are not configured in .env.local yet.');
      return;
    }
    const targetEmail = normalizeGmail(freeOtpEmail);
    setFreeOtpEmail(targetEmail);
    if (typeof window !== 'undefined' && rememberHandle && targetEmail) {
      localStorage.setItem('arenax_saved_email', targetEmail);
    }
    setLoading(true);
    const wasTrusted = cfDeviceTrusted;
    try {
      const res = await fetch('/api/v1/auth/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          captchaToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Could not send email verification code.';
        setFormError(msg);
        toast.error(msg);
        return;
      }
      setFreeOtpCodeLength(data.codeLength === 8 ? 8 : 6);
      setFreeOtpSent(true);
      setCooldown(60);
      toast.success(`Numeric login code sent to ${targetEmail} from ${data.sender || 'squardsupport@gmail.com'}!`);
      setCfDeviceTrusted(true);
    } finally {
      setLoading(false);
      if (!wasTrusted) resetTurnstile();
    }
  };

  const handleVerifyFreeEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.verifyOtp({
        email: freeOtpEmail,
        token: freeOtpToken.trim(),
        type: 'email',
      });
      if (error) {
        setFormError(error.message);
        toast.error(error.message);
        return;
      }
      toast.success('Email verified! Welcome to Squad War.');
      await navigateAfterLogin(safeNext);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setVerificationNotice(null);

    if (!configured) {
      const msg = 'Supabase credentials are not configured in .env.local yet.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const finalEmail = normalizeGmail(email);
    setEmail(finalEmail);
    if (typeof window !== 'undefined') {
      if (rememberHandle && finalEmail) localStorage.setItem('arenax_saved_email', finalEmail);
      else localStorage.removeItem('arenax_saved_email');
    }

    setLoading(true);
    try {
      if (!cfDeviceTrusted) {
        const cfCheck = await verifyClientTurnstile(turnstileToken, 'squadwar_auth');
        if (!cfCheck.ok) {
          const msg = cfCheck.error || 'Complete the human verification check below password.';
          setFormError(msg);
          toast.error(msg);
          resetTurnstile();
          return;
        }
        setCfDeviceTrusted(true);
      }

      const supabase = createBrowserSupabaseClient();
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: finalEmail,
          password,
        });
        if (error) {
          setFormError(error.message);
          toast.error(error.message);
          return;
        }
        toast.success('Signed in to Squad War');
        await navigateAfterLogin(safeNext);
      } else {
        const refSuffix = referralCode ? `?ref=${encodeURIComponent(referralCode)}` : '';
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(`${safeNext}${refSuffix}`)}`;
        const { data, error } = await supabase.auth.signUp({
          email: finalEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              username,
              full_name: fullName,
              preferred_language: locale === 'hi' ? 'hi' : 'en',
              referral_code_used: referralCode || undefined,
            },
          },
        });
        if (error) {
          setFormError(error.message);
          toast.error(error.message);
          return;
        }
        if (data.session) {
          if (referralCode) {
            await fetch('/api/v1/referrals', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ referralCode }),
            }).catch(() => {});
          }
          toast.success('Account created! 9 Free AR Tokens added to your wallet!');
          window.location.href = safeNext;
        } else {
          setVerificationNotice(
            `Verification email sent from squardsupport@gmail.com to ${finalEmail}. Confirm via the button or 6-digit code inside to unlock your 9 Free AR Tokens!`
          );
          toast.success('Verification email sent!');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email || !configured) {
      toast.error('Enter your email address first.');
      return;
    }
    const supabase = createBrowserSupabaseClient();
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error) toast.error(error.message);
    else toast.success('Verification email resent.');
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTwilioTrialBlocked(false);
    if (cooldown > 0) return;
    setLoading(true);
    const wasTrusted = cfDeviceTrusted;
    try {
      const res = await fetch('/api/v1/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode, phoneNumber, captchaToken: turnstileToken || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'TWILIO_TRIAL_UNVERIFIED' || /21608|verified tester/i.test(String(data.error || ''))) {
          setTwilioTrialBlocked(true);
          return;
        }
        const err = data.error || t('errors.otpFailed');
        setFormError(err);
        toast.error(err);
        return;
      }
      setOtpSentTo(data.phone);
      setCooldown(60);
      setCfDeviceTrusted(true);
      toast.success(`6-digit OTP sent to ${data.phone}`);
    } finally {
      setLoading(false);
      if (!wasTrusted) resetTurnstile();
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!otpSentTo) return;
    setLoading(true);
    try {
      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: otpSentTo, token: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'OTP verification failed');
        toast.error(data.error || 'OTP verification failed');
        return;
      }
      toast.success('Mobile number verified!');
      await navigateAfterLogin(safeNext);
    } finally {
      setLoading(false);
    }
  };

  const passwordScore =
    (password.length >= 8 ? 1 : 0) +
    (/[A-Z]/.test(password) ? 1 : 0) +
    (/[0-9]/.test(password) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 1 : 0);

  const switchTargetHref = nextUrl
    ? `${mode === 'login' ? '/register' : '/login'}?next=${encodeURIComponent(nextUrl)}`
    : mode === 'login'
      ? '/register'
      : '/login';

  const renderTurnstileBlock = () =>
    cfDeviceTrusted ? (
      <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
        <span className="flex items-center gap-1.5 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          Cloudflare Verified &bull; Saved on this device (24h)
        </span>
      </div>
    ) : (
      <TurnstileWidget
        size="normal"
        action="squadwar_auth"
        resetKey={turnstileResetKey}
        onToken={handleTurnstileSolved}
      />
    );

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-x-hidden py-6 sm:py-10 lg:flex lg:items-center">
      <motion.div
        aria-hidden="true"
        animate={{ opacity: [0.35, 0.55, 0.35], scale: [1, 1.04, 1] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-amber-500/15 blur-3xl"
      />
      <motion.div
        aria-hidden="true"
        animate={{ opacity: [0.25, 0.45, 0.25], scale: [1.03, 1, 1.03] }}
        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute -bottom-24 right-1/5 h-72 w-72 rounded-full bg-cyan-500/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050811]/88 via-[#050811]/55 to-[#050811]/70"
      />

      <div className="relative mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
        {/* Left Atmospheric Editorial Hero — Open Canvas, Zero Nested Boxes */}
        <HeroReveal className="hidden min-w-0 space-y-7 pr-2 lg:col-span-6 lg:block">
          <div className="inline-flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24]" />
            <span>Squad War Tournament Arena</span>
          </div>

          <div className="space-y-4">
            <h1 className="font-display text-4xl font-black leading-[1.06] tracking-tight text-white xl:text-5xl">
              {mode === 'login' ? (
                <>
                  Drop Into Custom{' '}
                  <span className="ax-booyah-text">Free Fire Lobbies.</span>
                </>
              ) : (
                <>
                  Claim Your{' '}
                  <span className="ax-booyah-text">9 Free AR Tokens.</span>
                </>
              )}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300 xl:text-base">
              Verified Solo, Duo, Squad &amp; 4v4 Clash tournaments with instant seat lock and automatic 20-minute pre-match Room ID delivery.
            </p>
          </div>

          <div className="space-y-4 pt-1">
            {[
              {
                icon: Zap,
                title: 'Fast Passwordless or Gmail Access',
                desc: 'Sign in with Gmail password, free 6-digit email code, or Google.',
              },
              {
                icon: Trophy,
                title: 'Pick & Lock Your Room Seat',
                desc: 'Choose your exact match slot once and compete with verified FF UIDs.',
              },
              {
                icon: ShieldCheck,
                title: 'Zero Free Fire Password Needed',
                desc: t('errors.uidNotice'),
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/12 text-amber-300">
                  <item.icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="text-xs leading-relaxed text-slate-400">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3.5 pt-2">
            <div className="flex shrink-0 -space-x-2.5">
              {SQUAD_AVATARS.map((op) => (
                <img
                  key={op.name}
                  src={op.src}
                  alt={op.name}
                  className="h-10 w-10 rounded-full border-2 border-[#070B16] bg-slate-950 object-cover"
                />
              ))}
            </div>
            <div className="text-xs leading-snug text-slate-300">
              <p className="font-semibold text-white">Live Custom Rooms Daily</p>
              <p className="text-slate-400">Instant wallet settlement &amp; prize ledger</p>
            </div>
          </div>
        </HeroReveal>

        {/* Right Single Clean Glass Auth Panel */}
        <HeroReveal delay={0.06} className="flex min-w-0 justify-center lg:col-span-6 lg:justify-end">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="relative w-full max-w-[440px] min-w-0 overflow-hidden rounded-2xl border border-amber-400/20 bg-[#080C18]/90 p-5 shadow-[0_30px_90px_rgba(0,0,0,0.78)] backdrop-blur-2xl sm:p-7"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400/75 to-transparent" />
            {/* Clean underline header switcher */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-5">
                <Link
                  href={mode === 'login' ? (nextUrl ? `/login?next=${encodeURIComponent(nextUrl)}` : '/login') : switchTargetHref}
                  className={`relative pb-1 text-sm font-bold transition-colors ${
                    mode === 'login' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tNav('login')}
                  {mode === 'login' && (
                    <span className="absolute -bottom-[15px] left-0 right-0 h-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500" />
                  )}
                </Link>
                <Link
                  href={mode === 'register' ? (nextUrl ? `/register?next=${encodeURIComponent(nextUrl)}` : '/register') : switchTargetHref}
                  className={`relative pb-1 text-sm font-bold transition-colors ${
                    mode === 'register' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tNav('register')}
                  {mode === 'register' && (
                    <span className="absolute -bottom-[15px] left-0 right-0 h-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500" />
                  )}
                </Link>
              </div>

              {mode === 'register' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#101727]/95 px-2.5 py-1 text-[11px] font-bold tracking-wide text-amber-200 shadow-[0_0_20px_-4px_rgba(251,191,36,0.45)] ring-1 ring-amber-300/20">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  <Gift className="h-3 w-3 text-amber-300" />
                  <span>+9 Free AR</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Arena Live
                </span>
              )}
            </div>

            <div className="mt-5 space-y-2">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                {mode === 'login' ? t('welcomeBack') : t('createAccount')}
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                {mode === 'login'
                  ? 'Sign in to join custom rooms and manage your tournament wallet.'
                  : 'Create your player profile in 15 seconds and enter Free & Token lobbies.'}
              </p>
              {mode === 'register' && (
                <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-400/25 bg-gradient-to-r from-[#0D1426] via-[#11192E] to-[#171629] px-3 py-2 shadow-[0_6px_22px_-12px_rgba(251,191,36,0.45)]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/15 text-amber-300">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 leading-tight">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300/90">
                        Welcome Bonus
                      </p>
                      <p className="truncate text-xs font-medium text-slate-200">
                        Instant <span className="font-bold text-white">+9 Free AR Tokens</span> on signup
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-emerald-300">
                    +9 AR
                  </span>
                </div>
              )}
            </div>

            <div className="mt-5 space-y-4">
              <AnimatePresence mode="wait">
                {formError && (
                  <motion.div
                    key="err"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{formError}</span>
                  </motion.div>
                )}

                {verificationNotice && (
                  <motion.div
                    key="notice"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{verificationNotice}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <Button
                type="button"
                variant="outline"
                onClick={() => handleOAuthLogin('google')}
                disabled={loading}
                className="h-11 w-full justify-center gap-2.5 rounded-xl border-white/12 bg-white/[0.04] text-sm font-semibold text-white transition-colors hover:border-white/25 hover:bg-white/[0.09]"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.3-2.04 3.01l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.47 0-.72-.06-1.42-.19-2.08H12Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 22c2.7 0 4.97-.9 6.63-2.43l-3.3-2.56c-.9.6-2.05.96-3.33.96-2.56 0-4.73-1.73-5.5-4.05H3.1v2.64A10 10 0 0 0 12 22Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M6.5 13.92A5.97 5.97 0 0 1 6.18 12c0-.67.11-1.32.32-1.92V7.44H3.1A10 10 0 0 0 2 12c0 1.61.38 3.13 1.1 4.56l3.4-2.64Z"
                  />
                  <path
                    fill="#4285F4"
                    d="M12 6.03c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.96 2.98 14.7 2 12 2A10 10 0 0 0 3.1 7.44l3.4 2.64C7.27 7.76 9.44 6.03 12 6.03Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </Button>

              {authCapabilities?.apple && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOAuthLogin('apple')}
                  disabled={loading}
                  className="h-11 w-full justify-center gap-2.5 rounded-xl border-white/12 bg-white/[0.04] text-sm font-semibold text-white transition-colors hover:border-white/25 hover:bg-white/[0.09]"
                >
                  <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M16.37 1.64c0 1.14-.42 2.2-1.1 3.01-.73.88-1.93 1.56-3.11 1.46-.15-1.12.4-2.29 1.08-3.04.72-.82 1.97-1.44 3.13-1.43ZM20.5 17.27c-.56 1.25-.83 1.81-1.56 2.92-1.01 1.55-2.43 3.48-4.18 3.5-1.56.02-1.97-1.01-4.1-1-2.12.01-2.57 1.02-4.13 1-1.75-.02-3.09-1.76-4.1-3.31-2.82-4.3-3.12-9.35-1.38-12.03 1.23-1.9 3.18-3.01 5.01-3.01 1.87 0 3.04 1.02 4.59 1.02 1.5 0 2.41-1.02 4.57-1.02 1.63 0 3.36.89 4.59 2.42-4.04 2.21-3.38 7.98.69 9.51Z" />
                  </svg>
                  <span>Continue with Apple</span>
                </Button>
              )}

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-white/10" />
                <span className="mx-3 text-[11px] font-medium uppercase tracking-widest text-slate-500">or</span>
                <div className="flex-grow border-t border-white/10" />
              </div>

              <Tabs
                value={authTab}
                onValueChange={(next) => {
                  setAuthTab(next as 'email' | 'free_code' | 'phone');
                  setFormError(null);
                  setTwilioTrialBlocked(false);
                }}
              >
                <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
                  <TabsTrigger
                    value="email"
                    className="h-9 min-w-0 rounded-lg px-2 text-xs font-semibold text-slate-400 hover:text-slate-200 data-[state=active]:bg-white/12 data-[state=active]:text-white data-[state=active]:shadow-none"
                  >
                    Password
                  </TabsTrigger>
                  <TabsTrigger
                    value="free_code"
                    className="h-9 min-w-0 rounded-lg px-2 text-xs font-semibold text-slate-400 hover:text-slate-200 data-[state=active]:bg-white/12 data-[state=active]:text-white data-[state=active]:shadow-none"
                  >
                    Email OTP
                  </TabsTrigger>
                  <TabsTrigger
                    value="phone"
                    className="h-9 min-w-0 rounded-lg px-2 text-xs font-semibold text-slate-400 hover:text-slate-200 data-[state=active]:bg-white/12 data-[state=active]:text-white data-[state=active]:shadow-none"
                  >
                    +91 OTP
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="email" className="mt-4">
                  <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                    {mode === 'register' && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="fullName" className="text-xs font-medium text-slate-300">
                            {t('fullName')}
                          </Label>
                          <div className="relative">
                            <User className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                            <Input
                              id="fullName"
                              className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 text-sm focus-visible:border-amber-400/70"
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              required
                              placeholder="Aryan Singh"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="username" className="text-xs font-medium text-slate-300">
                            {t('username')}
                          </Label>
                          <div className="relative">
                            <AtSign className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                            <Input
                              id="username"
                              className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 text-sm focus-visible:border-amber-400/70"
                              value={username}
                              onChange={(e) => setUsername(e.target.value)}
                              required
                              pattern="^[a-zA-Z0-9_]{3,32}$"
                              placeholder="arenax_pro"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="email" className="text-xs font-medium text-slate-300">
                        {t('email')}
                      </Label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                        <Input
                          id="email"
                          type="text"
                          inputMode="email"
                          className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 text-sm focus-visible:border-amber-400/70"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          onBlur={() => {
                            if (email.trim() && !email.includes('@')) {
                              setEmail(`${email.trim()}@gmail.com`);
                            }
                          }}
                          required
                          placeholder="name@gmail.com"
                        />
                      </div>
                      <GmailQuickChip value={email} onApply={setEmail} />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="password" className="text-xs font-medium text-slate-300">
                          {t('password')}
                        </Label>
                        {mode === 'login' && (
                          <Link href="/forgot-password" className="text-xs font-medium text-amber-300 hover:underline">
                            {t('forgotPassword')}
                          </Link>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                        <Input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 pr-10 text-sm focus-visible:border-amber-400/70"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          minLength={8}
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-3 cursor-pointer text-slate-400 hover:text-white"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      {mode === 'login' && (
                        <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-400 select-none">
                          <input
                            type="checkbox"
                            checked={rememberHandle}
                            onChange={(e) => setRememberHandle(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-950 accent-amber-400"
                          />
                          <span>Remember Gmail handle</span>
                        </label>
                      )}

                      {mode === 'register' && password.length > 0 && (
                        <div className="grid grid-cols-4 gap-1.5 pt-1">
                          {[1, 2, 3, 4].map((tier) => (
                            <span
                              key={tier}
                              className={`h-1 rounded-full transition-colors ${
                                passwordScore >= tier
                                  ? passwordScore >= 3
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-400'
                                  : 'bg-white/10'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {mode === 'register' && (
                      <div className="pt-0.5">
                        {!showReferralField && !referralCode ? (
                          <button
                            type="button"
                            onClick={() => setShowReferralField(true)}
                            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-amber-300"
                          >
                            <Gift className="h-3.5 w-3.5 text-amber-400" />
                            <span>Have a referral code?</span>
                          </button>
                        ) : (
                          <div className="space-y-1">
                            <Label htmlFor="referralCode" className="text-xs font-medium text-slate-300">
                              Referral Code (Optional)
                            </Label>
                            <Input
                              id="referralCode"
                              value={referralCode}
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                                setReferralCode(val);
                                if (typeof window !== 'undefined') {
                                  if (val) localStorage.setItem('arenax_pending_ref', val);
                                  else localStorage.removeItem('arenax_pending_ref');
                                }
                              }}
                              placeholder="SQUAD9"
                              className="h-10 rounded-xl border-white/10 bg-black/35 font-mono text-xs uppercase tracking-wider"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {renderTurnstileBlock()}

                    <Button
                      type="submit"
                      size="lg"
                      className="h-11 w-full gap-2 rounded-xl border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-transform hover:brightness-105 active:scale-[0.99]"
                      disabled={loading}
                    >
                      <span>{loading ? 'Please wait...' : mode === 'login' ? tNav('login') : tNav('register')}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>

                    {mode === 'register' && (
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="w-full cursor-pointer text-center text-xs text-slate-400 hover:text-amber-300"
                      >
                        {t('resendVerification')}
                      </button>
                    )}
                  </form>
                </TabsContent>

                <TabsContent value="free_code" className="mt-4">
                  {!freeOtpSent ? (
                    <form onSubmit={handleSendFreeEmailOtp} className="space-y-3.5">
                      <p className="text-xs leading-relaxed text-slate-300">
                        Get a free numeric login code sent directly from <strong className="text-amber-300">squardsupport@gmail.com</strong> — no sign-in links, no password required.
                      </p>

                      <div className="space-y-1.5">
                        <Label htmlFor="freeOtpEmail" className="text-xs font-medium text-slate-300">
                          Gmail / Email Address
                        </Label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                          <Input
                            id="freeOtpEmail"
                            type="text"
                            inputMode="email"
                            className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 text-sm focus-visible:border-amber-400/70"
                            value={freeOtpEmail}
                            onChange={(e) => setFreeOtpEmail(e.target.value)}
                            onBlur={() => {
                              if (freeOtpEmail.trim() && !freeOtpEmail.includes('@')) {
                                setFreeOtpEmail(`${freeOtpEmail.trim()}@gmail.com`);
                              }
                            }}
                            required
                            placeholder="name@gmail.com"
                          />
                        </div>
                        <GmailQuickChip value={freeOtpEmail} onApply={setFreeOtpEmail} />
                      </div>

                      {renderTurnstileBlock()}

                      <Button
                        type="submit"
                        size="lg"
                        className="h-11 w-full gap-2 rounded-xl border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-transform hover:brightness-105 active:scale-[0.99]"
                        disabled={loading || cooldown > 0}
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>{cooldown > 0 ? t('resendIn', { seconds: cooldown }) : 'Send Email Login Code'}</span>
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyFreeEmailOtp} className="space-y-4">
                      <p className="text-xs text-slate-300">
                        Enter the {freeOtpCodeLength}-digit numeric code sent from <strong className="text-amber-300">squardsupport@gmail.com</strong> to <strong className="text-white">{freeOtpEmail}</strong>
                      </p>
                      <OtpDigitBoxes idPrefix="free-otp" value={freeOtpToken} onChange={setFreeOtpToken} length={freeOtpCodeLength} />
                      <Button
                        type="submit"
                        size="lg"
                        className="h-11 w-full rounded-xl border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-sm font-bold text-slate-950"
                        disabled={loading || freeOtpToken.length < 6}
                      >
                        Verify Email Code
                      </Button>
                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setFreeOtpSent(false);
                            setFreeOtpToken('');
                          }}
                          className="cursor-pointer text-slate-400 hover:text-white"
                        >
                          Change email
                        </button>
                        <button
                          type="button"
                          disabled={cooldown > 0 || loading}
                          onClick={handleSendFreeEmailOtp}
                          className="cursor-pointer font-medium text-amber-300 disabled:text-slate-500"
                        >
                          {cooldown > 0 ? t('resendIn', { seconds: cooldown }) : 'Resend code'}
                        </button>
                      </div>
                    </form>
                  )}
                </TabsContent>

                <TabsContent value="phone" className="mt-4">
                  {(authCapabilities && !authCapabilities.phone) || twilioTrialBlocked ? (
                    <div className="space-y-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100">
                      <p className="font-bold text-amber-300">
                        {twilioTrialBlocked
                          ? 'SMS Temporarily Restricted to Verified Test Numbers'
                          : 'Mobile SMS OTP Unavailable Right Now'}
                      </p>
                      <p className="leading-relaxed text-slate-200">
                        {twilioTrialBlocked
                          ? 'This mobile number is not yet added as a verified tester on our SMS trial gateway. Switch to instant 6-Digit Email Code or Email & Password below for immediate login!'
                          : 'SMS login is temporarily unavailable. Use Email & Password or get an instant 6-Digit Email Code right now.'}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setTwilioTrialBlocked(false);
                          setAuthTab('free_code');
                        }}
                        className="w-full bg-gradient-to-r from-amber-400 to-orange-500 font-bold text-slate-950"
                      >
                        Switch to Instant Email OTP →
                      </Button>
                    </div>
                  ) : !otpSentTo ? (
                    <form onSubmit={handleSendOtp} className="space-y-3.5">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="space-y-1.5">
                          <Label htmlFor="countryCode" className="text-xs font-medium text-slate-300">
                            Code
                          </Label>
                          <select
                            id="countryCode"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            className="h-11 w-full rounded-xl border border-white/10 bg-black/35 px-2.5 text-sm text-white focus:border-amber-400/70 focus:outline-none"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-2 space-y-1.5">
                          <Label htmlFor="phoneNumber" className="text-xs font-medium text-slate-300">
                            {t('phone')}
                          </Label>
                          <div className="relative">
                            <Smartphone className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                            <Input
                              id="phoneNumber"
                              type="tel"
                              className="h-11 rounded-xl border-white/10 bg-black/35 pl-9 text-sm tabular-nums focus-visible:border-amber-400/70"
                              value={phoneNumber}
                              onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                              required
                              placeholder="9876543210"
                            />
                          </div>
                        </div>
                      </div>
                      {renderTurnstileBlock()}

                      <Button
                        type="submit"
                        size="lg"
                        className="h-11 w-full gap-2 rounded-xl border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-sm font-bold text-slate-950 transition-transform active:scale-[0.99]"
                        disabled={loading || cooldown > 0}
                      >
                        <span>{cooldown > 0 ? t('resendIn', { seconds: cooldown }) : t('sendOtp')}</span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      <p className="text-xs text-slate-300">
                        Enter the 6-digit verification code sent to <strong className="text-white">{otpSentTo}</strong>
                      </p>
                      <div className="space-y-1.5">
                        <Label htmlFor="mobile-otp-0" className="text-xs font-medium text-slate-300">
                          {t('otpLabel')}
                        </Label>
                        <OtpDigitBoxes idPrefix="mobile-otp" value={otpCode} onChange={setOtpCode} />
                      </div>
                      <Button
                        type="submit"
                        size="lg"
                        className="h-11 w-full rounded-xl border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-sm font-bold text-slate-950"
                        disabled={loading || otpCode.length !== 6}
                      >
                        {t('verifyOtp')}
                      </Button>
                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setOtpSentTo(null);
                            setOtpCode('');
                          }}
                          className="cursor-pointer text-slate-400 hover:text-white"
                        >
                          Change number
                        </button>
                        <button
                          type="button"
                          disabled={cooldown > 0}
                          onClick={handleSendOtp}
                          className="cursor-pointer font-medium text-amber-300 disabled:text-slate-500"
                        >
                          {cooldown > 0 ? t('resendIn', { seconds: cooldown }) : t('resendOtp')}
                        </button>
                      </div>
                    </form>
                  )}
                </TabsContent>
              </Tabs>
            </div>

            <div className="mt-5 border-t border-white/10 pt-4 text-center text-xs text-slate-400">
              {mode === 'login' ? (
                <>
                  New to Squad War?{' '}
                  <Link href={switchTargetHref} className="font-semibold text-amber-300 hover:underline">
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link href={switchTargetHref} className="font-semibold text-amber-300 hover:underline">
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </motion.div>
        </HeroReveal>
      </div>
    </div>
  );
}
