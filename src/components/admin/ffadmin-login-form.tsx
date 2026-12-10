'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { ShieldAlert, Lock, KeyRound, RefreshCw, Eye, EyeOff, Flame, UserCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <div className="ax-grid-bg flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="ax-glow-border w-full max-w-lg rounded-2xl">
        <CardHeader className="space-y-2 border-b border-slate-800/80 pb-5">
          <div className="flex items-center justify-between">
            <Badge variant="warning">
              <Flame className="h-3.5 w-3.5" />
              <span>FFADMIN SECURITY GATE</span>
            </Badge>
            <Badge variant={isBlocked ? 'danger' : 'muted'}>
              {isBlocked
                ? `BLOCKED ${String(minsLeft).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`
                : remainingAttempts !== null
                  ? `${remainingAttempts}/5 ATTEMPTS LEFT`
                  : '5 ATTEMPTS LIMIT'}
            </Badge>
          </div>
          <CardTitle className="text-3xl font-bold text-white">Squad War Admin Portal</CardTitle>
          <CardDescription>
            Authorized Free Fire Tournament Administrators only. 5 failed attempts trigger an automatic 1-hour ID block.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6">
          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/45 bg-rose-500/15 p-3.5 text-sm text-rose-200">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="font-semibold">{errorMsg}</p>
                {isBlocked && (
                  <p className="mt-1 font-mono text-xs text-amber-300">
                    Unlocks in {String(minsLeft).padStart(2, '0')}m : {String(remSecs).padStart(2, '0')}s
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ffadmin-user" className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-amber-400" /> Admin Username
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
                className="h-11 text-base"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ffadmin-pass" className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-amber-400" /> Password
                </Label>
                <span className="text-[11px] font-medium text-slate-400">
                  {capsLockOn ? (
                    <span className="text-amber-300">Caps Lock is ON (case-sensitive)</span>
                  ) : (
                    'Exact upper/lowercase required'
                  )}
                </span>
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
                  className="h-11 pr-10 text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-3 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ffadmin-code" className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" /> 6-Digit Security Passcode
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
                className="h-11 text-center font-mono text-lg tracking-[0.5em]"
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-amber-400/30 bg-slate-950/80 p-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ffadmin-captcha" className="text-amber-200">
                  Tactical Security Challenge (Solve Math)
                </Label>
                <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                  Anti-Bot Shield
                </span>
              </div>
              <div className="flex items-center gap-3">
                {captchaImg ? (
                  <img
                    src={captchaImg}
                    alt="Security Challenge"
                    className="h-[58px] w-[224px] rounded-xl border border-amber-400/35 shadow-[0_0_20px_-8px_rgba(255,184,0,0.45)]"
                  />
                ) : (
                  <div className="h-[58px] w-[224px] rounded-xl bg-slate-900" />
                )}
                <Button type="button" variant="outline" size="icon" onClick={loadCaptcha} title="New Challenge">
                  <RefreshCw className="h-4 w-4 text-amber-300" />
                </Button>
              </div>
              <Input
                id="ffadmin-captcha"
                inputMode="numeric"
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value.replace(/\D/g, '').slice(0, 4))}
                required
                disabled={isBlocked}
                placeholder="Enter exact answer (e.g. 25)"
                className="h-11 font-mono text-base tracking-widest"
              />
            </div>

            <TurnstileWidget action="ffadmin_login" resetKey={turnstileResetKey} onToken={setTurnstileToken} />

            <Button type="submit" size="lg" className="w-full text-base" disabled={loading || isBlocked}>
              {isBlocked
                ? `Blocked for 1 Hour (${minsLeft}m ${remSecs}s)`
                : loading
                  ? 'Verifying Security Gate...'
                  : 'Unlock Admin Panel'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            Sub-Admin / Match Staff?{' '}
            <Link href="/staff-admin" className="font-semibold text-cyan-300 hover:underline">
              Open Staff Match Login (/staff-admin)
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
