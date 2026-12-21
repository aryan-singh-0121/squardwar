'use client';

/**
 * File: src/components/admin/use-admin-gate-form.ts
 * Kya Kam Hai (Job): Admin Console component (use-admin-gate-form) managing tournament/match/player/finance operations.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: useAdminGateForm.
 * Endpoints: /api/v1/ffadmin/captcha.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';

interface AdminGateConfig {
  endpoint: string;
  initialCaptchaToken: string;
  initialCaptchaImg: string;
  defaultError: string;
  welcomeMessage: (username: string) => string;
}

/**
 * Shared state, CAPTCHA refresh, lockout timer, and submission flow for admin & staff gates.
 */
export function useAdminGateForm(config: AdminGateConfig) {
  const locale = useLocale();
  const [captchaToken, setCaptchaToken] = useState(config.initialCaptchaToken);
  const [captchaImg, setCaptchaImg] = useState(config.initialCaptchaImg);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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

  const submitGate = async (e: React.FormEvent, payload: Record<string, unknown>) => {
    e.preventDefault();
    if (isBlocked) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          captchaToken,
          captchaAnswer,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || config.defaultError;
        setErrorMsg(msg);
        if (typeof data.remainingAttempts === 'number') setRemainingAttempts(data.remainingAttempts);
        if (data.blocked && data.blockedUntil) setBlockedUntil(data.blockedUntil);
        toast.error(msg);
        await loadCaptcha();
        return;
      }

      toast.success(config.welcomeMessage(String(data.username || 'Admin')));
      window.location.href = `/${locale}/admin`;
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  return {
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
  };
}
