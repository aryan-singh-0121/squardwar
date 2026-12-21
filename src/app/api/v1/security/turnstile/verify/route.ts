/**
 * File: src/app/api/v1/security/turnstile/verify/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST) handling /api/v1/security/turnstile/verify requests.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GET, POST.
 * Endpoints: /api/v1/security/turnstile/verify.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { recordCloudflareSecurityEvent, writeCloudflareTempSession } from '@/lib/cloudflare/edge-client';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
  hasTrustedTurnstileDeviceCookie,
  resolveCloudflareContext,
  verifyTurnstileDetailed,
} from '@/lib/utilities/turnstile';

const verifySchema = z.object({
  token: z.string().max(4096).optional().nullable(),
  action: z
    .enum([
      'squadwar_auth',
      'player_login',
      'player_register',
      'forgot_password',
      'ffadmin_login',
    ])
    .default('squadwar_auth'),
});

export async function GET(request: NextRequest) {
  const trusted = hasTrustedTurnstileDeviceCookie(request.headers);
  return NextResponse.json({ ok: true, trusted });
}

export async function POST(request: NextRequest) {
  const cf = resolveCloudflareContext(request.headers);
  if (hasTrustedTurnstileDeviceCookie(request.headers)) {
    return NextResponse.json({
      ok: true,
      trusted: true,
      mode: 'device_cookie',
      proxied: cf.isProxiedByCloudflare,
    });
  }

  const rlKey = await hashRateLimitKey('cf_turnstile', cf.ip);
  const rl = await checkSharedRateLimit(rlKey, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many verification requests. Retry in ${rl.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'X-RateLimit-Remaining': '0',
        },
      }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = verifySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Invalid Turnstile payload' }, { status: 400 });
  }

  const result = await verifyTurnstileDetailed(
    parsed.data.token,
    cf.ip,
    parsed.data.action
  );

  if (!result.success) {
    void recordCloudflareSecurityEvent({
      eventType: 'turnstile_failed',
      path: '/api/v1/security/turnstile/verify',
      ipHash: rlKey,
      country: request.headers.get('cf-ipcountry'),
      details: { action: parsed.data.action, codes: result.errorCodes ?? [] },
    });
    return NextResponse.json(
      {
        ok: false,
        error: 'Cloudflare security verification failed. Please retry the human check.',
        codes: result.errorCodes ?? [],
      },
      { status: 403 }
    );
  }

  const res = NextResponse.json({
    ok: true,
    trusted: true,
    mode: result.configured ? 'enforced' : 'standby',
    proxied: cf.isProxiedByCloudflare,
  });

  if (result.configured) {
    const cookieVal = createTurnstileDeviceCookieValue(request.headers.get('user-agent'));
    res.cookies.set(
      TURNSTILE_DEVICE_COOKIE,
      cookieVal,
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      }
    );
    void writeCloudflareTempSession(
      `turnstile:${rlKey.slice(0, 64)}`,
      { action: parsed.data.action, trustedAt: Date.now() },
      60 * 60 * 24
    );
  }
  return res;
}
