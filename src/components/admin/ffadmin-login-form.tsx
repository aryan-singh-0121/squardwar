'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { ShieldAlert, Lock, KeyRound, RefreshCw, Eye, EyeOff, Flame, UserCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TurnstileWidget } from '@/components/security/turnstile-widget';

export function FfadminLoginForm({
  initialCaptchaToken,
  initialCaptchaImg,
}: {
  initialCaptchaToken: string;
  initialCaptchaImg: string;
}) {
  const locale = useLocale();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [captchaToken, setCaptchaToken] = useState(initialCaptchaToken);
  const [captchaImg, setCaptchaImg] = useState(initialCaptchaImg);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const loadCaptcha = useCallback(async () => {
    const res = await fetch('/api/v1/ffadmin/captcha', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setCaptchaToken(data.token);
      setCaptchaImg(data.svgDataUrl);
      setCaptchaAnswer('');
    }
  }, []);

  useEffect(() => {
    if (!blockedUntil) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= blockedUntil) {
        setBlockedUntil(null);
        setErrorMsg(null);
        setRemainingAttempts(5);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [blockedUntil]);

  const isBlocked = Boolean(blockedUntil && blockedUntil > nowMs);
  const secsLeft = isBlocked ? Math.max(0, Math.ceil((blockedUntil! - nowMs) / 1000)) : 0;
  const minsLeft = Math.floor(secsLeft / 60);
  const remSecs = secsLeft % 60;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlocked) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/v1/ffadmin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          passcode,
          captchaToken,
          captchaAnswer,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Authentication failed');
        if (typeof data.remainingAttempts === 'number') {
          setRemainingAttempts(data.remainingAttempts);
        }
        if (data.blocked && data.blockedUntil) {
          setBlockedUntil(data.blockedUntil);
        }
        toast.error(data.error || 'Authentication failed');
        await loadCaptcha();
        return;
      }

      toast.success(`Welcome to Squad War Command Center, ${data.username}!`);
      window.location.href = `/${locale}/admin`;
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  return (
    <div
      style={{ backgroundColor: '#ffffff', color: '#0f172a', colorScheme: 'light' }}
      className="flex min-h-screen items-center justify-center bg-white px-4 py-10 text-slate-900"
    >
      <section
        style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-[0_14px_36px_-14px_rgba(15,23,42,0.12)]"
      >
        <div className="flex flex-col space-y-2 border-b border-slate-200 p-6 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              variant="warning"
              className="border border-amber-200 bg-amber-50 text-amber-800"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600" />
              <span>FFADMIN SECURITY GATE</span>
            </Badge>
            <Badge
              variant={isBlocked ? 'danger' : 'muted'}
              className={
                isBlocked
                  ? 'border border-rose-200 bg-rose-50 text-rose-800'
                  : 'border border-slate-200 bg-slate-100 text-slate-700'
              }
            >
              {isBlocked
                ? `BLOCKED ${String(minsLeft).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`
                : remainingAttempts !== null
                  ? `${remainingAttempts}/5 LEFT • Built by Aryan Singh`
                  : 'Built by Aryan Singh'}
            </Badge>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-wide text-slate-900">
            Squad War Admin Portal
          </h1>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-800">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">{errorMsg}</p>
                {isBlocked && (
                  <p className="mt-1 font-mono text-xs text-rose-700">
                    Unlocks in {String(minsLeft).padStart(2, '0')}m : {String(remSecs).padStart(2, '0')}s
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ffadmin-user" className="flex items-center gap-1.5 text-slate-700">
                <UserCheck className="h-3.5 w-3.5 text-amber-600" /> Admin Username
              </Label>
              <Input
                id="ffadmin-user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                required
                disabled={isBlocked}
                placeholder="Enter admin username"
                className="h-11 border-slate-300 !bg-white text-base !text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ffadmin-pass" className="flex items-center gap-1.5 text-slate-700">
                  <Lock className="h-3.5 w-3.5 text-amber-600" /> Password
                </Label>
                {capsLockOn && (
                  <span className="text-[11px] font-medium text-amber-700">
                    Caps Lock is ON
                  </span>
                )}
              </div>
              <div className="relative">
                <Input
                  id="ffadmin-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="current-password"
                  required
                  disabled={isBlocked}
                  placeholder="••••••••"
                  className="h-11 border-slate-300 !bg-white pr-10 text-base !text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-3 cursor-pointer text-slate-500 hover:text-slate-900"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ffadmin-code" className="flex items-center gap-1.5 text-slate-700">
                <KeyRound className="h-3.5 w-3.5 text-amber-600" /> 6-Digit Security Passcode
              </Label>
              <Input
                id="ffadmin-code"
                type="password"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                maxLength={6}
                disabled={isBlocked}
                placeholder="••••••"
                className="h-11 border-slate-300 !bg-white text-center font-mono text-lg tracking-[0.5em] !text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-amber-500"
              />
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ffadmin-captcha" className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Security Verification
                </Label>
                <button
                  type="button"
                  onClick={loadCaptcha}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
                >
                  <RefreshCw className="h-3 w-3" /> New Puzzle
                </button>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {captchaImg ? (
                  <img
                    src={captchaImg}
                    alt="Security Challenge"
                    className="h-[64px] w-full max-w-[248px] shrink-0 rounded-xl border border-slate-300 shadow-sm"
                  />
                ) : (
                  <div className="h-[64px] w-full max-w-[248px] shrink-0 rounded-xl bg-slate-200" />
                )}
                <Input
                  id="ffadmin-captcha"
                  inputMode="numeric"
                  value={captchaAnswer}
                  onChange={(e) => setCaptchaAnswer(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  required
                  disabled={isBlocked}
                  placeholder="Answer"
                  className="h-14 flex-1 border-slate-300 !bg-white text-center font-mono text-lg font-bold tracking-widest !text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-amber-500"
                />
              </div>
            </div>

            <div style={{ colorScheme: 'light' }} className="rounded-xl bg-white">
              <TurnstileWidget
                action="ffadmin_login"
                theme="light"
                resetKey={turnstileResetKey}
                onToken={setTurnstileToken}
              />
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full text-base focus-visible:ring-offset-white"
              disabled={loading || isBlocked}
            >
              {isBlocked
                ? `Blocked for 1 Hour (${minsLeft}m ${remSecs}s)`
                : loading
                  ? 'Verifying Security Gate...'
                  : 'Unlock Admin Panel'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-600">
            Sub-Admin / Match Staff?{' '}
            <Link href="/staff-admin" className="font-semibold text-amber-700 hover:underline">
              Open Staff Match Login (/staff-admin)
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
