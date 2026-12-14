'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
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
import { HeroReveal } from '@/components/animations/motion-primitives';
import { TurnstileWidget } from '@/components/security/turnstile-widget';
import {
  checkTrustedTurnstileDevice,
  verifyClientTurnstile,
} from '@/lib/utilities/turnstile-client';
import {
  deleteClientCookie,
  readClientCookie,
  writeClientCookie,
} from '@/lib/utilities/client-cookies';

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

  const safeNext = sanitizeRedirectPath(nextUrl, `/${locale}`);
  const { url: supabaseUrl, anonKey: supabaseAnonKey, configured } = getSupabasePublicConfig();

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
  const [referralCode, setReferralCode] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [cfDeviceTrusted, setCfDeviceTrusted] = useState(false);
  const [rememberHandle, setRememberHandle] = useState(true);

  const resetTurnstile = () => {
    setTurnstileToken('');
    setTurnstileResetKey((prev) => prev + 1);
  };

  const handleTurnstileSolved = (token: string) => {
    setTurnstileToken(token);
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
        writeClientCookie('ax_pending_ref', upper, 7);
      } else {
        const saved = readClientCookie('ax_pending_ref') || localStorage.getItem('arenax_pending_ref');
        if (saved) setReferralCode(saved);
      }
      const savedHandle = readClientCookie('ax_login_email') || localStorage.getItem('arenax_saved_email');
      if (savedHandle) {
        setEmail((prev) => prev || savedHandle);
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

  const normalizeGmail = (raw: string) => {
    const v = raw.trim();
    if (!v || v.includes('@')) return v;
    return `${v}@gmail.com`;
  };

  const navigateAfterLogin = async (target: string) => {
    const pendingRef =
      referralCode.trim() ||
      (typeof window !== 'undefined' ? localStorage.getItem('arenax_pending_ref')?.trim() ?? '' : '');
    if (pendingRef) {
      await fetch('/api/v1/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referralCode: pendingRef }),
      }).catch(() => {});
      if (typeof window !== 'undefined') {
        localStorage.removeItem('arenax_pending_ref');
        deleteClientCookie('ax_pending_ref');
      }
    }
    writeClientCookie('ax_browse', '1', 30);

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
      if (authCapabilities && authCapabilities[provider] === false) {
        const msg = `${label} Sign-In is temporarily unavailable right now. Please sign in with Password below.`;
        setFormError(msg);
        setLoading(false);
        return;
      }

      const supabase = createBrowserSupabaseClient();
      const refQuery = referralCode.trim() ? `&ref=${encodeURIComponent(referralCode.trim())}` : '';
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}${refQuery}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
        },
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

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!configured) {
      const msg = 'Supabase credentials are not configured in .env.local yet.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const finalEmail = normalizeGmail(email);
    setEmail(finalEmail);
    if (typeof window !== 'undefined') {
      if (rememberHandle && finalEmail) {
        localStorage.setItem('arenax_saved_email', finalEmail);
        writeClientCookie('ax_login_email', finalEmail, 30);
      } else {
        localStorage.removeItem('arenax_saved_email');
        deleteClientCookie('ax_login_email');
      }
    }

    setLoading(true);
    try {
      const turnstileConfigured = Boolean(
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
          process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY?.trim()
      );
      if (!cfDeviceTrusted && turnstileConfigured && !turnstileToken) {
        const msg = 'Please complete the human verification check below password first.';
        setFormError(msg);
        toast.error(msg);
        return;
      }

      const supabase = createBrowserSupabaseClient();
      if (mode === 'login') {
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

        const { error } = await supabase.auth.signInWithPassword({
          email: finalEmail,
          password,
        });
        if (error) {
          const friendly = /invalid login credentials/i.test(error.message)
            ? 'Incorrect email or password. If you joined via Google, click "Continue with Google" above or reset password.'
            : error.message;
          setFormError(friendly);
          toast.error(friendly);
          return;
        }
        toast.success('Signed in to Squad War');
        await navigateAfterLogin(safeNext);
      } else {
        const regRes = await fetch('/api/v1/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: finalEmail,
            password,
            username,
            fullName,
            preferredLanguage: locale === 'hi' ? 'hi' : 'en',
            referralCode: referralCode || undefined,
            captchaToken: turnstileToken || undefined,
          }),
        });
        const regData = await regRes.json().catch(() => ({}));
        if (!regRes.ok) {
          const msg = regData.error || 'Could not create account.';
          setFormError(msg);
          toast.error(msg);
          resetTurnstile();
          return;
        }

        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: finalEmail,
          password,
        });
        if (loginErr) {
          setFormError(loginErr.message);
          toast.error(loginErr.message);
          return;
        }

        if (referralCode) {
          await fetch('/api/v1/referrals', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ referralCode }),
          }).catch(() => {});
        }
        toast.success('Account created! +9 Free AR Tokens added to your wallet!');
        writeClientCookie('ax_browse', '1', 30);
        window.location.href = safeNext;
      }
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
                title: 'Instant Google & Password Access',
                desc: 'Sign in directly with Google or Password — 6-digit email OTP only for password reset.',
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
              </AnimatePresence>

              <Button
                type="button"
                variant="outline"
                onClick={() => handleOAuthLogin('google')}
                disabled={loading}
                className="h-12 w-full justify-center gap-2.5 rounded-xl border-white/15 bg-white/[0.06] text-sm font-bold text-white shadow-sm transition-colors hover:border-amber-400/45 hover:bg-white/[0.11]"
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
                <span className="mx-3 text-[11px] font-medium uppercase tracking-widest text-slate-500">or Email &amp; Password</span>
                <div className="flex-grow border-t border-white/10" />
              </div>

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
                                    if (val) {
                                      localStorage.setItem('arenax_pending_ref', val);
                                      writeClientCookie('ax_pending_ref', val, 7);
                                    } else {
                                      localStorage.removeItem('arenax_pending_ref');
                                      deleteClientCookie('ax_pending_ref');
                                    }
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
                  </form>
            </div>

            <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-center text-xs text-slate-400">
              <div>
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
              <div>
                <Link
                  href="/tournaments"
                  onClick={() => writeClientCookie('ax_browse', '1', 30)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  <span>Explore Live Tournaments</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </motion.div>
        </HeroReveal>
      </div>
    </div>
  );
}
