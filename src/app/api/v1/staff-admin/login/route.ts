/**
 * File: src/app/api/v1/staff-admin/login/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/staff-admin/login requests.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * RPCs: verify_staff_admin_login | Endpoints: /api/v1/staff-admin/login.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import {
  clearSharedLoginFailures,
  createFfadminSessionToken,
  FFADMIN_COOKIE_NAME,
  getSharedLoginLockStatus,
  recordSharedLoginFailure,
  verifyCaptchaChallenge,
} from '@/lib/auth/ffadmin';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { recordCloudflareSecurityEvent } from '@/lib/cloudflare/edge-client';
import {
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';

const staffLoginSchema = z.object({
  username: z.string().trim().min(3, 'Staff username is required').max(64),
  fixedEmail: z.string().trim().email('Valid fixed Gmail / email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
  captchaToken: z.string().min(10, 'Security CAPTCHA missing'),
  captchaAnswer: z.string().trim().min(1, 'Please solve the CAPTCHA'),
  turnstileToken: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const clientIp = resolveClientIp(request.headers);

  const body = await request.json().catch(() => null);
  const parsed = staffLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid Staff Admin credentials payload' },
      { status: 400 }
    );
  }

  const { username, fixedEmail, password, captchaToken, captchaAnswer, turnstileToken } = parsed.data;
  const ipKey = await hashRateLimitKey('staff_ip', clientIp);
  const userKey = await hashRateLimitKey('staff_user', `${username.toLowerCase()}@${clientIp}`);

  // 1. Check existing shared brute-force lockout BEFORE evaluating CAPTCHA/credentials
  const [ipLock, userLock] = await Promise.all([
    getSharedLoginLockStatus(ipKey),
    getSharedLoginLockStatus(userKey),
  ]);
  if (ipLock.blocked || userLock.blocked) {
    const blockedUntil = Math.max(ipLock.blockedUntil ?? 0, userLock.blockedUntil ?? 0);
    const retryAfter = Math.max(ipLock.retryAfterSeconds, userLock.retryAfterSeconds);
    return NextResponse.json(
      {
        error: `Staff account locked after 5 failed attempts. Wait ${Math.ceil(retryAfter / 60)} minutes.`,
        blocked: true,
        blockedUntil,
        retryAfterSeconds: retryAfter,
        remainingAttempts: 0,
      },
      { status: 429 }
    );
  }

  // 2. Verify Cloudflare Turnstile (or device 24h verification cookie)
  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const turnstileOk = trustedDevice ? true : await verifyTurnstileToken(turnstileToken, clientIp);
  if (!turnstileOk) {
    void recordCloudflareSecurityEvent({
      eventType: 'staff_turnstile_failed',
      path: '/api/v1/staff-admin/login',
      ipHash: ipKey,
      actorHash: userKey,
      country: request.headers.get('cf-ipcountry'),
    });
    return NextResponse.json(
      {
        error: 'Cloudflare Turnstile anti-bot check failed. Refresh and retry.',
        remainingAttempts: Math.min(ipLock.remainingAttempts, userLock.remainingAttempts),
      },
      { status: 403 }
    );
  }

  // 3. Verify SVG math CAPTCHA (atomic single-use nonce)
  const captchaValid = await verifyCaptchaChallenge(captchaToken, captchaAnswer);
  if (!captchaValid) {
    const [uFail, iFail] = await Promise.all([
      recordSharedLoginFailure(userKey),
      recordSharedLoginFailure(ipKey),
    ]);
    const blocked = uFail.blocked || iFail.blocked;
    return NextResponse.json(
      {
        error: blocked
          ? '5 wrong attempts detected. Locked for 1 hour.'
          : 'Wrong security CAPTCHA answer. Please solve the new challenge.',
        blocked,
        blockedUntil: uFail.blockedUntil ?? iFail.blockedUntil,
        remainingAttempts: Math.min(uFail.remainingAttempts, iFail.remainingAttempts),
      },
      { status: blocked ? 429 : 400 }
    );
  }

  // 4. Verify against Postgres staff_admins via SECURITY DEFINER RPC
  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return NextResponse.json(
      { error: 'Server configuration error: Supabase Service Role key required for Staff Admin verification.' },
      { status: 503 }
    );
  }

  const { data: dbRes, error: dbErr } = await serviceClient.rpc('verify_staff_admin_login', {
    p_username: username,
    p_fixed_email: fixedEmail,
    p_password: password,
    p_ip_key: clientIp,
  });

  if (dbErr || !dbRes || typeof dbRes !== 'object') {
    return NextResponse.json(
      { error: dbErr?.message ?? 'Unable to verify Staff Admin credentials.' },
      { status: 500 }
    );
  }

  const result = dbRes as {
    ok?: boolean;
    blocked?: boolean;
    remaining_attempts?: number;
    retry_after_seconds?: number;
    id?: string;
    username?: string;
    fixed_email?: string;
    display_name?: string | null;
  };

  if (result.blocked) {
    return NextResponse.json(
      {
        error: '5 wrong attempts detected. Staff login blocked for 1 hour.',
        blocked: true,
        retryAfterSeconds: result.retry_after_seconds ?? 3600,
        remainingAttempts: 0,
      },
      { status: 429 }
    );
  }

  if (!result.ok) {
    await Promise.all([
      recordSharedLoginFailure(userKey),
      recordSharedLoginFailure(ipKey),
    ]);
    void recordCloudflareSecurityEvent({
      eventType: 'staff_login_failed',
      path: '/api/v1/staff-admin/login',
      ipHash: ipKey,
      actorHash: userKey,
      country: request.headers.get('cf-ipcountry'),
      details: { remainingAttempts: result.remaining_attempts ?? 0 },
    });
    return NextResponse.json(
      {
        error: `Invalid Staff username, fixed Gmail, or password. ${result.remaining_attempts ?? 0} attempt(s) remaining before 1-hour lock.`,
        blocked: false,
        remainingAttempts: result.remaining_attempts ?? 0,
      },
      { status: 401 }
    );
  }

  await clearSharedLoginFailures([userKey, ipKey]);

  const sessionToken = createFfadminSessionToken(result.username || username, {
    role: 'staff_admin',
    staffId: result.id,
    fixedEmail: result.fixed_email || fixedEmail,
    userAgent: request.headers.get('user-agent'),
  });

  const response = NextResponse.json({
    ok: true,
    role: 'staff_admin',
    username: result.username || username,
    fixedEmail: result.fixed_email || fixedEmail,
    displayName: result.display_name ?? null,
  });

  response.cookies.set(FFADMIN_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 8 * 60 * 60,
  });

  return response;
}
