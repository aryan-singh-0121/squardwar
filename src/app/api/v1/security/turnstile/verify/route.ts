import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/utilities/rate-limit';
import {
  resolveCloudflareContext,
  verifyTurnstileDetailed,
} from '@/lib/utilities/turnstile';

const verifySchema = z.object({
  token: z.string().max(4096).optional().nullable(),
  action: z
    .enum([
      'player_login',
      'player_register',
      'player_email_otp',
      'forgot_password',
      'ffadmin_login',
    ])
    .default('player_login'),
});

export async function POST(request: NextRequest) {
  const cf = resolveCloudflareContext(request.headers);
  const rl = checkRateLimit(`cf_turnstile:${cf.ip}`, 20, 60_000);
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
    return NextResponse.json(
      {
        ok: false,
        error: 'Cloudflare security verification failed. Please retry the human check.',
        codes: result.errorCodes ?? [],
      },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: result.configured ? 'enforced' : 'standby',
    proxied: cf.isProxiedByCloudflare,
  });
}
