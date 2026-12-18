'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Mail,
  Phone,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  Lock,
  User,
  AtSign,
  Trophy,
  Gift,
  ShieldCheck,
  Users,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { resolvePostLoginDestination } from '@/lib/utilities/sanitize';
import { buildBaseUsernameFromName } from '@/lib/utilities/username';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

  const safeNext = resolvePostLoginDestination(nextUrl, locale);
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
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [fullName, setFullName] = useState('');
  const [optionalPhone, setOptionalPhone] = useState('');
  const [loadingProvider, setLoadingProvider] = useState<'google' | 'apple' | 'email' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isCredentialError, setIsCredentialError] = useState(false);
  const [referralCode, setReferralCode] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [cfDeviceTrusted, setCfDeviceTrusted] = useState(false);
  const [rememberHandle, setRememberHandle] = useState(true);

  const loading = loadingProvider !== null;

  const resetTurnstile = () => {
    setTurnstileToken('');
    setCfDeviceTrusted(false);
    setTurnstileResetKey((k) => k + 1);
  };

  const handleTurnstileSolved = (token: string) => {
    setTurnstileToken(token);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const oauthErr = params.get('error_description') || params.get('error');
        if (oauthErr) {
          const readableErr =
            oauthErr === 'auth_callback_failed'
              ? 'Google sign-in session could not be completed. Please click Continue with Google again.'
              : oauthErr;
          setFormError(readableErr);
        }
        const refParam = params.get('ref')?.trim();
        const savedRef =
          localStorage.getItem('arenax_pending_ref')?.trim() ?? readClientCookie('ax_pending_ref');
        const resolvedRef = refParam || savedRef;
        if (resolvedRef) {
          setReferralCode(resolvedRef.toUpperCase());
          localStorage.setItem('arenax_pending_ref', resolvedRef.toUpperCase());
          writeClientCookie('ax_pending_ref', resolvedRef.toUpperCase(), 7);
        }
        const savedEmail =
          localStorage.getItem('arenax_saved_email') ?? readClientCookie('ax_login_email');
        if (savedEmail) setEmail(savedEmail);
      }

      checkTrustedTurnstileDevice()
        .then((ok) => {
          if (ok) setCfDeviceTrusted(true);
        })
        .catch(() => {});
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

    const handlePageShow = () => {
      setLoadingProvider(null);
    };
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [configured, supabaseUrl, supabaseAnonKey]);

  const normalizeGmail = (raw: string) => {
    const v = raw.trim();
    if (!v || v.includes('@')) return v;
    return `${v}@gmail.com`;
  };

  const navigateAfterLogin = async (target: string) => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('arenax_pending_ref');
      deleteClientCookie('ax_pending_ref');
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
        };
        if (!nextUrl && mfa.isAdmin) {
          destination = `/${locale}/admin`;
        } else {
          destination = resolvePostLoginDestination(target, locale, Boolean(mfa.isAdmin));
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
    setIsCredentialError(false);
    if (!configured) {
      const msg = 'Login service unavailable right now.';
      setFormError(msg);
      toast.error(msg);
      return;
    }
    setLoadingProvider(provider);
    try {
      if (authCapabilities && authCapabilities[provider] === false) {
        const msg = `${label} sign-in is unavailable right now. Use email below.`;
        setFormError(msg);
        toast.error(msg);
        setLoadingProvider(null);
        return;
      }

      writeClientCookie('ax_browse', '1', 30);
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
        setLoadingProvider(null);
      }
    } catch {
      const msg = `Could not connect to ${label}. Try again.`;
      setFormError(msg);
      toast.error(msg);
      setLoadingProvider(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsCredentialError(false);

    if (!configured) {
      const msg = 'Login service unavailable right now.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    const finalEmail = normalizeGmail(email);
    setEmail(finalEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
      const msg = 'Enter a valid email or Gmail address.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    if (mode === 'register') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        const msg = 'Password must be at least 8 characters with both letters and numbers.';
        setFormError(msg);
        toast.error(msg);
        return;
      }
      if (!/^[a-zA-Z0-9_]{3,32}$/.test(username.trim())) {
        const msg = 'Username must be 3-32 characters (letters, numbers, underscores).';
        setFormError(msg);
        toast.error(msg);
        return;
      }
    }

    if (typeof window !== 'undefined') {
      if (rememberHandle && finalEmail) {
        localStorage.setItem('arenax_saved_email', finalEmail);
        writeClientCookie('ax_login_email', finalEmail, 30);
      } else {
        localStorage.removeItem('arenax_saved_email');
        deleteClientCookie('ax_login_email');
      }
    }

    setLoadingProvider('email');
    try {
      const turnstileConfigured = Boolean(
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
          process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY?.trim()
      );
      if (!cfDeviceTrusted && turnstileConfigured && !turnstileToken) {
        const msg = 'Complete the security check below password first.';
        setFormError(msg);
        toast.error(msg);
        return;
      }

      writeClientCookie('ax_browse', '1', 30);
      const supabase = createBrowserSupabaseClient();
      if (mode === 'login') {
        if (!cfDeviceTrusted) {
          const cfCheck = await verifyClientTurnstile(turnstileToken, 'squadwar_auth');
          if (!cfCheck.ok) {
            const msg = cfCheck.error || 'Please complete the security check.';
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
          const badCreds = /invalid login credentials/i.test(error.message);
          setIsCredentialError(badCreds);
          const friendly = badCreds
            ? 'Incorrect email or password. If you joined via Google, sign in with Google below or reset password.'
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
            phoneNumber: optionalPhone.trim() || undefined,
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

        toast.success('Welcome to Squad War!');
        await navigateAfterLogin(safeNext);
      }
    } finally {
      setLoadingProvider(null);
    }
  };

  const passwordScore =
    (password.length >= 8 ? 1 : 0) +
    (/[A-Z]/.test(password) ? 1 : 0) +
    (/[0-9]/.test(password) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 1 : 0);

  const forgotPasswordHref = email.trim()
    ? `/forgot-password?email=${encodeURIComponent(normalizeGmail(email))}`
    : '/forgot-password';

  const switchTargetHref = nextUrl
    ? `${mode === 'login' ? '/register' : '/login'}?next=${encodeURIComponent(nextUrl)}`
    : mode === 'login'
      ? '/register'
      : '/login';

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-x-hidden bg-[#090D16] py-5 sm:py-10 lg:flex lg:items-center">
      <div className="relative mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-6 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
        {/* Compact Mobile Intro Strip */}
        <div className="mx-auto flex w-full max-w-[432px] items-center justify-between gap-3 px-1 lg:hidden">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Squad War Arena
            </p>
            <h1 className="font-display text-xl font-bold text-white">
              {mode === 'login' ? 'Sign in & play matches' : 'Create your player profile'}
            </h1>
          </div>
          <div className="flex shrink-0 -space-x-2">
            {SQUAD_AVATARS.slice(0, 3).map((op) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={op.name}
                src={op.src}
                alt={op.name}
                className="h-8 w-8 rounded-full border-2 border-[#090D16] bg-slate-900 object-cover"
              />
            ))}
          </div>
        </div>

        {/* Left Clean Editorial Intro */}
        <div className="hidden min-w-0 space-y-6 pr-2 lg:col-span-6 lg:block">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Squad War India
            </span>
            <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-white xl:text-[42px]">
              {mode === 'login'
                ? 'Sign in and jump into your next custom match.'
                : 'Create your player profile in under a minute.'}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              Solo 1v1, Duo, and Squad 4v4 custom Free Fire rooms with atomic seat locking, Room ID delivery before kickoff, and instant results.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              {
                icon: Trophy,
                title: 'Pick your exact room slot',
                desc: 'Choose Seat 1 or Enemy Side before match kickoff.',
              },
              {
                icon: Users,
                title: 'Unique profile & name-linked ID',
                desc: 'Save your Free Fire UID once and get a unique Squad War ID.',
              },
              {
                icon: ShieldCheck,
                title: 'Zero Free Fire password required',
                desc: t('errors.uidNotice'),
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-[#0E1422] px-3.5 py-3"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-[#151D2F] text-amber-300">
                  <item.icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                  <p className="text-xs text-slate-400">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <div className="flex shrink-0 -space-x-2">
              {SQUAD_AVATARS.map((op) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={op.name}
                  src={op.src}
                  alt={op.name}
                  className="h-9 w-9 rounded-full border-2 border-[#090D16] bg-slate-900 object-cover"
                />
              ))}
            </div>
            <p className="text-xs text-slate-400">
              Trusted by daily custom lobby players across India
            </p>
          </div>
        </div>

        {/* Right Clean Grounded Auth Card */}
        <div className="flex min-w-0 justify-center lg:col-span-6 lg:justify-end">
          <div className="w-full max-w-[432px] min-w-0 rounded-2xl border border-slate-800 border-t-2 border-t-amber-400/70 bg-[#111622] p-5 shadow-2xl sm:p-7">
            {/* Solid Segmented Switch */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#090D16] p-1">
              <Link
                href={mode === 'login' ? (nextUrl ? `/login?next=${encodeURIComponent(nextUrl)}` : '/login') : switchTargetHref}
                className={`rounded-lg py-2 text-center text-xs font-bold transition ${
                  mode === 'login'
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tNav('login')}
              </Link>
              <Link
                href={mode === 'register' ? (nextUrl ? `/register?next=${encodeURIComponent(nextUrl)}` : '/register') : switchTargetHref}
                className={`rounded-lg py-2 text-center text-xs font-bold transition ${
                  mode === 'register'
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tNav('register')}
              </Link>
            </div>

            <div className="mt-5 space-y-1">
              <h2 className="font-display text-2xl font-bold text-white">
                {mode === 'login' ? t('welcomeBack') : t('createAccount')}
              </h2>
              <p className="text-xs text-slate-400">
                {mode === 'login'
                  ? 'One-tap Google sign in or enter your email below.'
                  : 'Use Google for instant signup or create with email.'}
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-500/35 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{formError}</span>
                  </div>
                  {isCredentialError && (
                    <div className="flex flex-wrap gap-2 pl-6">
                      <button
                        type="button"
                        onClick={() => handleOAuthLogin('google')}
                        disabled={loading}
                        className="cursor-pointer rounded-md border border-slate-600 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:border-slate-400"
                      >
                        Try Google Sign In
                      </button>
                      <Link
                        href={forgotPasswordHref}
                        className="rounded-md border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/20"
                      >
                        Reset via Email OTP
                      </Link>
                    </div>
                  )}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => handleOAuthLogin('google')}
                disabled={loading}
                className="h-11 w-full justify-between rounded-xl border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 shadow-none hover:bg-slate-100 hover:text-slate-950"
              >
                <span className="flex items-center gap-2.5">
                  {loadingProvider === 'google' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                  ) : (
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
                  )}
                  <span>
                    {loadingProvider === 'google' ? 'Connecting Google...' : 'Continue with Google'}
                  </span>
                </span>
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Instant
                </span>
              </Button>

              {authCapabilities?.apple && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOAuthLogin('apple')}
                  disabled={loading}
                  className="h-11 w-full justify-center gap-2.5 rounded-xl border-slate-700 bg-[#090D16] text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M16.37 1.64c0 1.14-.42 2.2-1.1 3.01-.73.88-1.93 1.56-3.11 1.46-.15-1.12.4-2.29 1.08-3.04.72-.82 1.97-1.44 3.13-1.43ZM20.5 17.27c-.56 1.25-.83 1.81-1.56 2.92-1.01 1.55-2.43 3.48-4.18 3.5-1.56.02-1.97-1.01-4.1-1-2.12.01-2.57 1.02-4.13 1-1.75-.02-3.09-1.76-4.1-3.31-2.82-4.3-3.12-9.35-1.38-12.03 1.23-1.9 3.18-3.01 5.01-3.01 1.87 0 3.04 1.02 4.59 1.02 1.5 0 2.41-1.02 4.57-1.02 1.63 0 3.36.89 4.59 2.42-4.04 2.21-3.38 7.98.69 9.51Z" />
                  </svg>
                  <span>{loadingProvider === 'apple' ? 'Connecting Apple...' : 'Continue with Apple'}</span>
                </Button>
              )}

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-800" />
                <span className="mx-3 text-[11px] font-medium text-slate-500">or with email &amp; password</span>
                <div className="flex-grow border-t border-slate-800" />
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
                          autoComplete="name"
                          className="h-11 rounded-xl border-slate-700/80 bg-[#090D16] pl-9 text-sm text-white focus-visible:border-amber-400"
                          value={fullName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFullName(val);
                            if (!usernameEdited && val.trim().length >= 2) {
                              setUsername(buildBaseUsernameFromName(val));
                            }
                          }}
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
                          autoComplete="username"
                          className="h-11 rounded-xl border-slate-700/80 bg-[#090D16] pl-9 text-sm text-white focus-visible:border-amber-400"
                          value={username}
                          onChange={(e) => {
                            setUsernameEdited(true);
                            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                          }}
                          required
                          pattern="^[a-zA-Z0-9_]{3,32}$"
                          placeholder="aryan_singh"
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
                      autoComplete="email"
                      className="h-11 rounded-xl border-slate-700/80 bg-[#090D16] pl-9 text-sm text-white focus-visible:border-amber-400"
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

                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="optionalPhone" className="text-xs font-medium text-slate-300">
                      Phone Number <span className="text-slate-500">(Optional &bull; Contact Only)</span>
                    </Label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                      <Input
                        id="optionalPhone"
                        type="tel"
                        autoComplete="tel"
                        className="h-11 rounded-xl border-slate-700/80 bg-[#090D16] pl-9 text-sm text-white focus-visible:border-amber-400"
                        value={optionalPhone}
                        onChange={(e) => setOptionalPhone(e.target.value.replace(/[^0-9+]/g, '').slice(0, 15))}
                        placeholder="+91 9876543210 (optional)"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="password" className="text-xs font-medium text-slate-300">
                      {t('password')}
                    </Label>
                    {mode === 'login' && (
                      <Link href={forgotPasswordHref} className="text-xs font-medium text-amber-300 hover:underline">
                        {t('forgotPassword')}
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      className="h-11 rounded-xl border-slate-700/80 bg-[#090D16] pl-9 pr-10 text-sm text-white focus-visible:border-amber-400"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder={mode === 'register' ? 'Min 8 chars (letters + numbers)' : 'Enter password'}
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
                      <span>Remember email</span>
                    </label>
                  )}

                  {mode === 'register' && (
                    <div className="space-y-1.5 pt-1">
                      {password.length > 0 && (
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((tier) => (
                            <span
                              key={tier}
                              className={`h-1 rounded-full transition-colors ${
                                passwordScore >= tier
                                  ? passwordScore >= 3
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-400'
                                  : 'bg-slate-800'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span className={`inline-flex items-center gap-1 ${password.length >= 8 ? 'text-emerald-400' : ''}`}>
                          <CheckCircle2 className="h-3 w-3" /> 8+ chars
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            /[A-Za-z]/.test(password) && /[0-9]/.test(password) ? 'text-emerald-400' : ''
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" /> Letter &amp; number
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {mode === 'register' && referralCode && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    <Gift className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>Signed up via invite link</span>
                  </div>
                )}

                {!cfDeviceTrusted && (
                  <TurnstileWidget
                    size="normal"
                    action="squadwar_auth"
                    resetKey={turnstileResetKey}
                    onToken={handleTurnstileSolved}
                  />
                )}

                <Button
                  type="submit"
                  size="lg"
                  className="h-11 w-full gap-2 rounded-xl border-0 bg-amber-400 text-sm font-bold text-slate-950 shadow-none hover:bg-amber-300 active:scale-[0.99]"
                  disabled={loading}
                >
                  {loadingProvider === 'email' && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {loadingProvider === 'email'
                      ? mode === 'login'
                        ? 'Signing in...'
                        : 'Creating account...'
                      : mode === 'login'
                        ? tNav('login')
                        : tNav('register')}
                  </span>
                  {loadingProvider !== 'email' && <ArrowRight className="h-4 w-4" />}
                </Button>
              </form>
            </div>

            {/* Clean Footer Actions (Switch Account + Guest Lobby Browse) */}
            <div className="mt-5 space-y-2.5 border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>{mode === 'login' ? 'New to Squad War?' : 'Already have an account?'}</span>
                <Link
                  href={switchTargetHref}
                  className="rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-1.5 font-semibold text-amber-300 transition hover:border-amber-400/50 hover:text-amber-200"
                >
                  {mode === 'login' ? 'Create account' : 'Sign in'}
                </Link>
              </div>
              <Link
                href="/tournaments"
                onClick={() => writeClientCookie('ax_browse', '1', 30)}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#090D16] text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                <span>Explore Live Tournaments</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
