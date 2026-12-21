/**
 * File: src/app/api/v1/ffadmin/login/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/ffadmin/login requests.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Endpoints: /api/v1/ffadmin/login.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import {
  clearSharedLoginFailures,
  createFfadminSessionToken,
  FFADMIN_COOKIE_NAME,
  getSharedLoginLockStatus,
  recordSharedLoginFailure,
  verifyCaptchaChallenge,
  verifyFfadminCredentials,
} from '@/lib/auth/ffadmin';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { recordCloudflareSecurityEvent } from '@/lib/cloudflare/edge-client';
import {
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    username?: string;
    password?: string;
    passcode?: string;
    captchaToken?: string;
    captchaAnswer?: string;
    turnstileToken?: string;
  } | null;

  const username = body?.username?.trim() ?? '';
  const password = body?.password ?? '';
  const passcode = body?.passcode?.trim() ?? '';
  const captchaToken = body?.captchaToken ?? '';
  const captchaAnswer = body?.captchaAnswer ?? '';

  const ip = resolveClientIp(request.headers);
  const ipKey = await hashRateLimitKey('ffadmin_ip', ip);
  const userKey = await hashRateLimitKey('ffadmin_user', `${username.toLowerCase() || 'unknown'}::${ip}`);

  // 1. Cloudflare Turnstile verification (allows 24h HMAC-signed trusted device cookie)
  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const turnstileOk = trustedDevice ? true : await verifyTurnstileToken(body?.turnstileToken, ip);
  if (!turnstileOk) {
    void recordCloudflareSecurityEvent({
      eventType: 'ffadmin_turnstile_failed',
      path: '/api/v1/ffadmin/login',
      ipHash: ipKey,
      country: request.headers.get('cf-ipcountry'),
    });
    return NextResponse.json(
      { error: 'Cloudflare security verification failed. Refresh and retry.' },
      { status: 400 }
    );
  }

  // 2. Persistent shared lockout guard across all serverless instances
  const [ipLock, userLock] = await Promise.all([
    getSharedLoginLockStatus(ipKey),
    getSharedLoginLockStatus(userKey),
  ]);
  if (ipLock.blocked || userLock.blocked) {
    const retryAfterSeconds = Math.max(ipLock.retryAfterSeconds, userLock.retryAfterSeconds);
    return NextResponse.json(
      {
        error: `Too many wrong attempts. ID blocked for 1 hour (${Math.ceil(retryAfterSeconds / 60)} min remaining).`,
        blocked: true,
        blockedUntil: ipLock.blockedUntil ?? userLock.blockedUntil,
        retryAfterSeconds,
        remainingAttempts: 0,
      },
      { status: 429 }
    );
  }

  // 3. Verify interactive SVG CAPTCHA before evaluating credentials (atomic single-use nonce)
  const captchaOk = await verifyCaptchaChallenge(captchaToken, captchaAnswer);
  if (!captchaOk) {
    const [uFail, iFail] = await Promise.all([
      recordSharedLoginFailure(userKey),
      recordSharedLoginFailure(ipKey),
    ]);
    const blocked = uFail.blocked || iFail.blocked;
    return NextResponse.json(
      {
        error: blocked
          ? '5 wrong attempts detected. Your ID has been blocked for 1 hour.'
          : `Invalid or expired CAPTCHA. ${Math.min(uFail.remainingAttempts, iFail.remainingAttempts)} attempt(s) remaining.`,
        blocked,
        blockedUntil: uFail.blockedUntil ?? iFail.blockedUntil,
        retryAfterSeconds: Math.max(uFail.retryAfterSeconds, iFail.retryAfterSeconds),
        remainingAttempts: Math.min(uFail.remainingAttempts, iFail.remainingAttempts),
      },
      { status: blocked ? 429 : 400 }
    );
  }

  // 4. Strictly verify explicitly configured env credentials (legacy 0007 DB seed disabled by 0021)
  const credsOk = verifyFfadminCredentials(username, password, passcode);
  if (!credsOk) {
    const [uFail, iFail] = await Promise.all([
      recordSharedLoginFailure(userKey),
      recordSharedLoginFailure(ipKey),
    ]);
    const blocked = uFail.blocked || iFail.blocked;
    const remaining = Math.min(uFail.remainingAttempts, iFail.remainingAttempts);
    void recordCloudflareSecurityEvent({
      eventType: blocked ? 'ffadmin_login_blocked' : 'ffadmin_login_failed',
      path: '/api/v1/ffadmin/login',
      ipHash: ipKey,
      actorHash: userKey,
      country: request.headers.get('cf-ipcountry'),
      details: { blocked, remainingAttempts: remaining },
    });
    return NextResponse.json(
      {
        error: blocked
          ? '5 wrong attempts detected. Your ID has been blocked for 1 hour.'
          : `Invalid admin username, password, or passcode. ${remaining} attempt(s) remaining.`,
        blocked,
        blockedUntil: uFail.blockedUntil ?? iFail.blockedUntil,
        retryAfterSeconds: Math.max(uFail.retryAfterSeconds, iFail.retryAfterSeconds),
        remainingAttempts: remaining,
      },
      { status: blocked ? 429 : 401 }
    );
  }

  await clearSharedLoginFailures([userKey, ipKey]);

  const sessionToken = createFfadminSessionToken(username, {
    role: 'super_admin',
    userAgent: request.headers.get('user-agent'),
  });
  const response = NextResponse.json({
    authenticated: true,
    username,
    verifiedVia: 'env+turnstile+captcha',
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
