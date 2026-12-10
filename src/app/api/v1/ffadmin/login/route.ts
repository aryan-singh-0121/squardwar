import { NextResponse, type NextRequest } from 'next/server';
import {
  FFADMIN_COOKIE_NAME,
  clearFfadminFailures,
  createFfadminSessionToken,
  getFfadminLockStatus,
  recordFfadminFailure,
  verifyCaptchaChallenge,
  verifyFfadminCredentials,
} from '@/lib/auth/ffadmin';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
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
  const ipKey = `ip:${ip}`;
  const userKey = `user:${username.toLowerCase() || 'unknown'}::${ip}`;

  // 1. Cloudflare Turnstile verification (allows 24h HMAC-signed trusted device cookie)
  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const turnstileOk = trustedDevice ? true : await verifyTurnstileToken(body?.turnstileToken, ip);
  if (!turnstileOk) {
    return NextResponse.json(
      { error: 'Cloudflare security verification failed. Refresh and retry.' },
      { status: 400 }
    );
  }

  // 2. Fast in-memory lockout guard
  const ipLock = getFfadminLockStatus(ipKey);
  const userLock = getFfadminLockStatus(userKey);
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

  // 3. Verify interactive SVG CAPTCHA before hitting credential store
  const captchaOk = verifyCaptchaChallenge(captchaToken, captchaAnswer);
  if (!captchaOk) {
    const uFail = recordFfadminFailure(userKey);
    const iFail = recordFfadminFailure(ipKey);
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

  // 4. Prefer PostgreSQL-verified Vault RPC (`verify_ffadmin_db_login`) when Supabase Service Role is configured
  const serviceClient = createServiceRoleSupabaseClient();
  let verifiedUsername = username;

  if (serviceClient) {
    const { data: dbRes, error: dbErr } = await serviceClient.rpc('verify_ffadmin_db_login', {
      p_username: username,
      p_password: password,
      p_passcode: passcode,
      p_ip_key: ipKey,
    });

    if (!dbErr && dbRes && typeof dbRes === 'object') {
      const result = dbRes as {
        ok?: boolean;
        blocked?: boolean;
        remaining_attempts?: number;
        retry_after_seconds?: number;
        username?: string;
      };

      if (result.blocked) {
        return NextResponse.json(
          {
            error: '5 wrong attempts detected in database security log. ID blocked for 1 hour.',
            blocked: true,
            retryAfterSeconds: result.retry_after_seconds ?? 3600,
            remainingAttempts: 0,
          },
          { status: 429 }
        );
      }

      if (!result.ok) {
        if (verifyFfadminCredentials(username, password, passcode)) {
          verifiedUsername = username.trim();
        } else {
          recordFfadminFailure(userKey);
          recordFfadminFailure(ipKey);
          return NextResponse.json(
            {
              error: `Invalid admin username, password, or passcode. ${result.remaining_attempts ?? 0} attempt(s) remaining before 1-hour lock.`,
              blocked: false,
              remainingAttempts: result.remaining_attempts ?? 0,
            },
            { status: 401 }
          );
        }
      } else {
        verifiedUsername = result.username || username;
      }
    } else {
      // Fallback only if migration 0007 RPC is not yet pushed
      const credsOk = verifyFfadminCredentials(username, password, passcode);
      if (!credsOk) {
        const uFail = recordFfadminFailure(userKey);
        const iFail = recordFfadminFailure(ipKey);
        const blocked = uFail.blocked || iFail.blocked;
        return NextResponse.json(
          {
            error: blocked
              ? '5 wrong attempts detected. Your ID has been blocked for 1 hour.'
              : `Invalid username, password, or passcode. ${Math.min(uFail.remainingAttempts, iFail.remainingAttempts)} attempt(s) remaining.`,
            blocked,
            remainingAttempts: Math.min(uFail.remainingAttempts, iFail.remainingAttempts),
          },
          { status: blocked ? 429 : 401 }
        );
      }
    }
  } else {
    const credsOk = verifyFfadminCredentials(username, password, passcode);
    if (!credsOk) {
      const uFail = recordFfadminFailure(userKey);
      const iFail = recordFfadminFailure(ipKey);
      const blocked = uFail.blocked || iFail.blocked;
      return NextResponse.json(
        {
          error: blocked
            ? '5 wrong attempts detected. Your ID has been blocked for 1 hour.'
            : `Invalid username, password, or passcode. ${Math.min(uFail.remainingAttempts, iFail.remainingAttempts)} attempt(s) remaining.`,
          blocked,
          blockedUntil: uFail.blockedUntil ?? iFail.blockedUntil,
          retryAfterSeconds: Math.max(uFail.retryAfterSeconds, iFail.retryAfterSeconds),
          remainingAttempts: Math.min(uFail.remainingAttempts, iFail.remainingAttempts),
        },
        { status: blocked ? 429 : 401 }
      );
    }
  }

  clearFfadminFailures(userKey);
  clearFfadminFailures(ipKey);

  const sessionToken = createFfadminSessionToken(verifiedUsername);
  const response = NextResponse.json({
    authenticated: true,
    username: verifiedUsername,
    verifiedVia: serviceClient ? 'database+cloudflare' : 'env+hmac',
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
