'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Flame, KeyRound, MailCheck, ArrowRight, ArrowLeft, AlertCircle, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TurnstileWidget } from '@/components/security/turnstile-widget';
import { checkTrustedTurnstileDevice, verifyClientTurnstile } from '@/lib/utilities/turnstile-client';

function autoNormalizeGmail(raw: string): string {
  const v = raw.trim();
  if (!v || v.includes('@')) return v;
  return `${v}@gmail.com`;
}

export default function ForgotPasswordPage() {
  const locale = useLocale();
  const t = useTranslations('auth');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [cfDeviceTrusted, setCfDeviceTrusted] = useState(false);

  useEffect(() => {
    checkTrustedTurnstileDevice().then((trusted) => {
      if (trusted) setCfDeviceTrusted(true);
    });
  }, []);

  const handleTurnstileSolved = async (token: string) => {
    setTurnstileToken(token);
    if (!token) return;
    const res = await verifyClientTurnstile(token, 'squadwar_auth');
    if (res.ok && res.trusted) setCfDeviceTrusted(true);
  };

  const showGmailChip = email.trim().length >= 2 && !email.includes('@');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const { configured } = getSupabasePublicConfig();
    if (!configured) {
      const msg = 'Supabase authentication is not configured yet.';
      setErrorMessage(msg);
      toast.error(msg);
      return;
    }
    const targetEmail = autoNormalizeGmail(email);
    setEmail(targetEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const msg = 'Please enter a valid email address.';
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
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/auth/callback?next=/${locale}/reset-password`,
      });
      if (error && (error.status === 429 || /rate limit|too many/i.test(error.message))) {
        const msg = 'Too many reset requests. Please wait a minute and try again.';
        setErrorMessage(msg);
        toast.error(msg);
      } else if (error && /captcha/i.test(error.message)) {
        const msg = 'Complete the Cloudflare security verification and retry.';
        setErrorMessage(msg);
        toast.error(msg);
      } else {
        // Never reveal whether the email address exists in the database
        setSent(true);
        toast.success('If an account exists for that email, a reset link has been sent.');
      }
    } catch {
      const msg = 'Network error while requesting password reset. Please try again.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  return (
    <div className="ax-grid-bg mx-auto max-w-md px-4 py-16">
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader>
          <Badge variant="warning" className="w-fit">
            <Flame className="mr-1 h-3 w-3" /> ACCOUNT RECOVERY
          </Badge>
          <CardTitle className="ax-booyah-text mt-2 text-2xl">{t('resetPasswordTitle')}</CardTitle>
          <CardDescription className="text-slate-300">
            Enter your Gmail username or email. Type just your handle and we auto-add <code>@gmail.com</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {sent ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <MailCheck className="h-5 w-5" />
                <span>Check Your Inbox</span>
              </div>
              <p className="text-xs leading-relaxed">
                If an account is registered for <strong>{email}</strong>, a password reset link has been dispatched.
                Check Spam/Promotions if you don&apos;t see it within a minute.
              </p>
              <Button variant="outline" size="sm" asChild className="w-full">
                <Link href="/login">
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                  Back to Login
                </Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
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
              {cfDeviceTrusted ? (
                <div className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Cloudflare Verified &bull; Saved on this device (24h)</span>
                </div>
              ) : (
                <TurnstileWidget size="compact" action="squadwar_auth" resetKey={turnstileResetKey} onToken={handleTurnstileSolved} />
              )}
              <Button type="submit" className="ax-ff-btn-gold w-full border-0" disabled={loading}>
                <KeyRound className="h-4 w-4" />
                <span>{loading ? 'Sending...' : t('sendResetLink')}</span>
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
  );
}
