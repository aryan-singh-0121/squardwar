'use client';

/**
 * File: src/app/[locale]/reset-password/page.tsx
 * Purpose: Next.js Client Page component rendering route /[locale]/reset-password.
 * Exports: ResetPasswordPage.
 * Key internal imports: @/i18n/navigation, @/lib/supabase/client, @/lib/supabase/env, @/components/ui/c...
 * Client Component ('use client') | Hooks: useState, useEffect, useRouter, useTranslations.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Link, useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function ResetPasswordPage() {
  const locale = useLocale();
  const t = useTranslations('auth');
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(() => getSupabasePublicConfig().configured);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(() =>
    getSupabasePublicConfig().configured ? null : 'Supabase authentication is not configured yet.'
  );
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    const { configured } = getSupabasePublicConfig();
    if (!configured) return;

    const search = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const linkError =
      search.get('error') || hash.get('error') || search.get('error_code') || hash.get('error_code');

    const supabase = createBrowserSupabaseClient();
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && Boolean(session))) {
        setRecoveryReady(true);
        setRecoveryError(null);
        setCheckingSession(false);
      }
    });

    const timer = setTimeout(() => {
      if (!mounted) return;
      if (linkError) {
        setRecoveryError('This password reset link is invalid or has expired. Please request a fresh link.');
        setRecoveryReady(false);
        setCheckingSession(false);
        return;
      }

      void supabase.auth
        .getUser()
        .then(({ data, error }) => {
          if (!mounted) return;
          if (error || !data.user) {
            setRecoveryError(
              'Recovery session missing or expired. Open the reset link directly from your email or request a new one.'
            );
            setRecoveryReady(false);
          } else {
            setRecoveryReady(true);
            setRecoveryError(null);
          }
        })
        .catch(() => {
          if (!mounted) return;
          setRecoveryError('Unable to verify recovery session. Please try opening your reset link again.');
        })
        .finally(() => {
          if (mounted) setCheckingSession(false);
        });
    }, 0);

    return () => {
      mounted = false;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    if (!recoveryReady) {
      setRecoveryError('Invalid or expired recovery session. Please request a new reset link.');
      return;
    }
    if (password.length < 8) {
      const msg = 'Password must be at least 8 characters long.';
      setRecoveryError(msg);
      toast.error(msg);
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      const msg = 'Password must include both letters and numbers for account security.';
      setRecoveryError(msg);
      toast.error(msg);
      return;
    }
    if (password !== confirmPassword) {
      const msg = 'New Password and Confirm Password must match.';
      setRecoveryError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const [{ data: aal }, { data: list }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const hasTotp = (list?.totp ?? []).some((f) => f.status === 'verified');
      if (hasTotp && aal?.currentLevel !== 'aal2') {
        toast.error('Verify your Google Authenticator 6-digit code first.');
        router.push(`/mfa?mode=verify&next=${encodeURIComponent(`/${locale}/reset-password?recovery=1`)}`);
        return;
      }

      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setRecoveryError(error.message);
        toast.error(error.message);
        return;
      }

      setSuccessMessage('Password changed successfully! You can now continue to your dashboard.');
      toast.success('Password changed successfully!');
      setPassword('');
      setConfirmPassword('');
    } catch {
      const msg = 'Network error updating password. Please try again.';
      setRecoveryError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ax-grid-bg mx-auto max-w-md px-4 py-16">
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <Badge variant="success" className="w-fit">
            <ShieldCheck className="mr-1 h-3 w-3" /> SET NEW PASSWORD
          </Badge>
          <CardTitle className="ax-booyah-text mt-2 text-2xl">{t('resetPasswordTitle')}</CardTitle>
          <CardDescription className="text-slate-300">
            Minimum 8 characters with letters and numbers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {checkingSession ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-center text-sm text-slate-300">
              Verifying secure recovery session...
            </div>
          ) : successMessage ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                <span>Password Changed Successfully</span>
              </div>
              <p className="text-xs leading-relaxed">{successMessage}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button asChild className="w-full">
                  <Link href="/dashboard">Open Dashboard</Link>
                </Button>
                <Button variant="outline" asChild className="w-full">
                  <Link href="/login">Back to Login</Link>
                </Button>
              </div>
            </div>
          ) : !recoveryReady ? (
            <div className="space-y-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <span>{recoveryError ?? 'This password reset link is invalid or expired.'}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button asChild className="ax-ff-btn-gold w-full border-0">
                  <Link href="/forgot-password">Request New Link</Link>
                </Button>
                <Button variant="outline" asChild className="w-full">
                  <Link href="/login">
                    <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                    Back to Login
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {recoveryError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{recoveryError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="newPassword">New Password</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={show ? 'text' : 'password'}
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 chars (letters + numbers)"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute right-3 top-2.5 cursor-pointer text-slate-400 hover:text-white"
                    aria-label="Toggle password visibility"
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirmNewPassword">Confirm Password</Label>
                <Input
                  id="confirmNewPassword"
                  type={show ? 'text' : 'password'}
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                />
              </div>

              <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading}>
                <KeyRound className="h-4 w-4" />
                <span>{loading ? 'Updating Password...' : 'Update Password'}</span>
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
