import crypto from 'node:crypto';
import type { NextResponse } from 'next/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export const WITHDRAW_OTP_COOKIE = 'ax_withdraw_otp_grant';
const WITHDRAW_OTP_TTL_MS = 15 * 60 * 1000;

export type OtpVerificationVia =
  | 'email_otp'
  | 'phone_otp'
  | 'withdrawal_otp'
  | 'password_reset_otp';

export type AllowedOtpPurpose = 'withdraw' | 'forgot_password';

export function isAllowedOtpPurpose(purpose: string | null | undefined): purpose is AllowedOtpPurpose {
  return purpose === 'withdraw' || purpose === 'forgot_password';
}

function resolveGrantSecret(): string {
  const configured =
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') {
    return 'squadwar-dev-withdraw-otp-grant';
  }
  return '';
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim() === name) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return null;
}

export function signWithdrawOtpGrant(userId: string, nowMs = Date.now()): string | null {
  const secret = resolveGrantSecret();
  if (!secret || !userId) return null;
  const expiresAt = nowMs + WITHDRAW_OTP_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);
  return `${payload}.${sig}`;
}

export function verifyWithdrawOtpGrantValue(
  rawValue: string | null | undefined,
  expectedUserId: string,
  nowMs = Date.now()
): boolean {
  const secret = resolveGrantSecret();
  if (!secret || !rawValue || !expectedUserId) return false;
  const parts = rawValue.split('.');
  if (parts.length !== 3) return false;
  const [userId, expiresStr, sig] = parts;
  if (userId !== expectedUserId) return false;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || expiresAt < nowMs) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${userId}.${expiresStr}`)
    .digest('hex')
    .slice(0, 32);
  try {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function hasValidWithdrawOtpGrant(headers: Headers, expectedUserId: string): boolean {
  const raw = parseCookieHeader(headers.get('cookie'), WITHDRAW_OTP_COOKIE);
  return verifyWithdrawOtpGrantValue(raw, expectedUserId);
}

export function attachWithdrawOtpGrantCookie(response: NextResponse, userId: string): boolean {
  const token = signWithdrawOtpGrant(userId);
  if (!token) return false;
  response.cookies.set(WITHDRAW_OTP_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(WITHDRAW_OTP_TTL_MS / 1000),
  });
  return true;
}

export function clearWithdrawOtpGrantCookie(response: NextResponse): void {
  response.cookies.set(WITHDRAW_OTP_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Permanently marks a player profile as OTP-verified & locked server-side.
 * Subsequent player-side updates to verified fields are blocked by API & DB triggers.
 */
export async function lockVerifiedProfileIdentity(
  userId: string,
  via: OtpVerificationVia
): Promise<{ ok: boolean; error?: string }> {
  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return { ok: false, error: 'Service role client not configured.' };
  }

  const { data: existing } = await serviceDb
    .from('profiles')
    .select('identity_verified_via, identity_verified_at')
    .eq('id', userId)
    .maybeSingle();

  const { error } = await serviceDb
    .from('profiles')
    .update({
      identity_verified: true,
      identity_locked: true,
      identity_verified_via: existing?.identity_verified_via || via,
      identity_verified_at: existing?.identity_verified_at || new Date().toISOString(),
    })
    .eq('id', userId);

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
