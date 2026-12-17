import { NextResponse, type NextRequest } from 'next/server';
import {
  clearSharedLoginFailures,
  getFfadminSessionFromCookies,
  getSharedLoginLockStatus,
  recordSharedLoginFailure,
} from '@/lib/auth/ffadmin';
import {
  createVaultMfaStepupToken,
  VAULT_MFA_COOKIE_NAME,
  verifyBase32TotpCode,
} from '@/lib/auth/totp';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { resolveClientIp } from '@/lib/utilities/turnstile';

export async function POST(request: NextRequest) {
  const ffSession = await getFfadminSessionFromCookies();
  if (!ffSession.valid || ffSession.role !== 'super_admin') {
    return NextResponse.json({ error: 'Father Admin session required' }, { status: 403 });
  }

  const ip = resolveClientIp(request.headers);
  const [rlKey, lockIpKey, lockUserKey] = await Promise.all([
    hashRateLimitKey('mfa_verify_ip', ip),
    hashRateLimitKey('mfa_verify_lock_ip', ip),
    hashRateLimitKey('mfa_verify_lock_user', `${(ffSession.username ?? 'admin').toLowerCase()}::${ip}`),
  ]);

  const [rl, ipLock, userLock] = await Promise.all([
    checkSharedRateLimit(rlKey, 6, 60_000),
    getSharedLoginLockStatus(lockIpKey),
    getSharedLoginLockStatus(lockUserKey),
  ]);

  if (ipLock.blocked || userLock.blocked) {
    const retryAfterSeconds = Math.max(ipLock.retryAfterSeconds, userLock.retryAfterSeconds);
    return NextResponse.json(
      {
        error: `Too many wrong TOTP attempts. Locked for 1 hour (${Math.ceil(retryAfterSeconds / 60)} min remaining).`,
        blocked: true,
        retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many Authenticator checks. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const totpSecret = process.env.FFADMIN_TOTP_SECRET?.trim();
  if (!totpSecret) {
    return NextResponse.json(
      { error: 'FFADMIN_TOTP_SECRET is not configured in server environment.' },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  if (!verifyBase32TotpCode(totpSecret, body?.code)) {
    const [uFail, iFail] = await Promise.all([
      recordSharedLoginFailure(lockUserKey),
      recordSharedLoginFailure(lockIpKey),
    ]);
    const blocked = uFail.blocked || iFail.blocked;
    return NextResponse.json(
      {
        error: blocked
          ? '5 wrong Authenticator attempts detected. Vault MFA locked for 1 hour.'
          : 'Invalid 6-digit Authenticator code.',
        blocked,
        remainingAttempts: Math.min(uFail.remainingAttempts, iFail.remainingAttempts),
      },
      { status: blocked ? 429 : 401 }
    );
  }

  await clearSharedLoginFailures([lockUserKey, lockIpKey]);

  const token = createVaultMfaStepupToken(ffSession.username ?? 'Admin');
  const response = NextResponse.json({ verified: true, validMinutes: 30 });
  response.cookies.set(VAULT_MFA_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 60,
  });
  return response;
}
