/**
 * File: src/app/api/v1/admin/mfa-verify/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/admin/mfa-verify.
 * Exports: POST.
 * Key internal imports: @/lib/auth/ffadmin, @/lib/security/cloudflare, @/lib/utilities/rate-limit.
 * Security: checkSharedRateLimit, safeParse.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/mfa-...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createFfadminStepUpToken,
  FFADMIN_STEPUP_COOKIE,
  getFfadminSessionFromCookies,
  isFfadminSessionRevoked,
  verifyFfadminTotpCode,
} from '@/lib/auth/ffadmin';
import { hashRateLimitKey, resolveEdgeClientIp } from '@/lib/security/cloudflare';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';

const verifySchema = z.object({
  code: z.string().trim().min(6).max(8),
});

export async function POST(request: NextRequest) {
  const clientIp = resolveEdgeClientIp(request.headers);
  const rlKey = await hashRateLimitKey('ffadmin_mfa', clientIp);

  const rl = await checkSharedRateLimit(rlKey, 8, 5 * 60 * 1000, { failClosed: true });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many MFA verification attempts. Try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds || 60) } }
    );
  }

  const ffSession = await getFfadminSessionFromCookies();
  if (!ffSession.valid || (ffSession.jti && (await isFfadminSessionRevoked(ffSession.jti)))) {
    return NextResponse.json({ error: 'Unauthorized: active admin session required.' }, { status: 401 });
  }

  const totpSecret = process.env.FFADMIN_TOTP_SECRET?.trim() ?? '';
  if (!totpSecret) {
    return NextResponse.json(
      { error: 'Vault TOTP authenticator is not configured on this environment.' },
      { status: 400 }
    );
  }

  let parsedBody: z.infer<typeof verifySchema>;
  try {
    const json = await request.json();
    const res = verifySchema.safeParse(json);
    if (!res.success) {
      return NextResponse.json({ error: 'Valid 6-digit authenticator code required.' }, { status: 400 });
    }
    parsedBody = res.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!verifyFfadminTotpCode(totpSecret, parsedBody.code)) {
    return NextResponse.json({ error: 'Invalid or expired 6-digit authenticator code.' }, { status: 401 });
  }

  const stepUpToken = createFfadminStepUpToken(
    ffSession.username ?? 'Admin',
    request.headers.get('user-agent')
  );

  const response = NextResponse.json({
    verified: true,
    expiresInSeconds: 30 * 60,
  });

  response.cookies.set(FFADMIN_STEPUP_COOKIE, stepUpToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 60,
  });

  return response;
}
