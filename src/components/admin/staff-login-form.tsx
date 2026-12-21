'use client';

/**
 * File: src/components/admin/staff-login-form.tsx
 * Kya Kam Hai (Job): Admin Console component (staff-login-form) managing tournament/match/player/finance operations.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control.
 * Key UI Sections: Staff Admin Sign In.
 * Exports: StaffLoginForm.
 * Endpoints: /api/v1/staff-admin/login.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, RefreshCw, ShieldAlert, ShieldCheck, UserCheck, UserCog } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TurnstileWidget } from '@/components/security/turnstile-widget';
import { useAdminGateForm } from './use-admin-gate-form';

export function StaffLoginForm({
  initialCaptchaToken,
  initialCaptchaImg,
}: {
  initialCaptchaToken: string;
  initialCaptchaImg: string;
}) {
  const [username, setUsername] = useState('');
  const [fixedEmail, setFixedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const {
    captchaImg,
    captchaAnswer,
    setCaptchaAnswer,
    loadCaptcha,
    setTurnstileToken,
    turnstileResetKey,
    remainingAttempts,
    errorMsg,
    loading,
    isBlocked,
    minsLeft,
    remSecs,
    submitGate,
  } = useAdminGateForm({
    endpoint: '/api/v1/staff-admin/login',
    initialCaptchaToken,
    initialCaptchaImg,
    defaultError: 'Staff authentication failed',
    welcomeMessage: (name) => `Welcome Match Staff Admin ${name}!`,
  });

  const handleSubmit = (e: React.FormEvent) =>
    submitGate(e, { username: username.trim(), fixedEmail: fixedEmail.trim(), password });

  return (
    <div className="ax-grid-bg flex min-h-screen items-center justify-center px-4 py-10">
      <Card className="ax-glow-border w-full max-w-lg rounded-2xl border-cyan-500/35">
        <CardHeader className="space-y-2 border-b border-slate-800/80 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="default">
              <UserCog className="h-3.5 w-3.5" />
              <span>STAFF MATCH ADMIN PORTAL</span>
            </Badge>
            <Badge variant={isBlocked ? 'danger' : 'muted'}>
              {isBlocked
                ? `BLOCKED ${String(minsLeft).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`
                : remainingAttempts !== null
                  ? `${remainingAttempts}/5 LEFT • Built by Aryan Singh`
                  : 'Built by Aryan Singh'}
            </Badge>
          </div>
          <CardTitle className="text-3xl font-bold text-white">Staff Admin Sign In</CardTitle>
          <CardDescription>
            Sign in with your assigned username, Gmail, and password to manage matches &amp; rooms.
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
              <Label htmlFor="staff-user" className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-cyan-400" /> Staff Username
              </Label>
              <Input
                id="staff-user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                disabled={isBlocked}
                placeholder="Enter assigned staff username"
                className="h-11 text-base"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-gmail" className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-amber-400" /> Fixed Assigned Gmail
              </Label>
              <Input
                id="staff-gmail"
                type="email"
                value={fixedEmail}
                onChange={(e) => setFixedEmail(e.target.value)}
                required
                disabled={isBlocked}
                placeholder="assignedstaff@gmail.com"
                className="h-11 text-base"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-password" className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-cyan-400" /> Password
              </Label>
              <div className="relative">
                <Input
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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

            <div className="space-y-3 rounded-2xl border border-cyan-400/25 bg-[#090D18]/90 p-4 shadow-inner">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="staff-captcha" className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
                  Security Verification
                </Label>
                <button
                  type="button"
                  onClick={loadCaptcha}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-cyan-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  <RefreshCw className="h-3 w-3" /> New Puzzle
                </button>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {captchaImg ? (
                  <img
                    src={captchaImg}
                    alt="Staff Security Challenge"
                    className="h-[64px] w-full max-w-[248px] shrink-0 rounded-xl border border-white/10 shadow-[0_10px_28px_-12px_rgba(34,211,238,0.35)]"
                  />
                ) : (
                  <div className="h-[64px] w-full max-w-[248px] shrink-0 rounded-xl bg-slate-900" />
                )}
                <Input
                  id="staff-captcha"
                  inputMode="numeric"
                  value={captchaAnswer}
                  onChange={(e) => setCaptchaAnswer(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  required
                  disabled={isBlocked}
                  placeholder="Answer"
                  className="h-14 flex-1 text-center font-mono text-lg font-bold tracking-widest"
                />
              </div>
            </div>

            <TurnstileWidget action="staff_admin_login" resetKey={turnstileResetKey} onToken={setTurnstileToken} />

            <Button type="submit" size="lg" className="w-full text-base" disabled={loading || isBlocked}>
              <ShieldCheck className="h-4 w-4" />
              {isBlocked
                ? `Blocked for 1 Hour (${minsLeft}m ${remSecs}s)`
                : loading
                  ? 'Verifying Staff Access...'
                  : 'Enter Staff Match Console'}
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            Main Father Admin?{' '}
            <Link href="/ffadmin" className="font-semibold text-amber-300 hover:underline">
              Open Master Vault (/ffadmin)
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
