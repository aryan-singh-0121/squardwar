import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { verifyOtpSchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { lockVerifiedProfileIdentity } from '@/lib/auth/profile-lock';

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('otp_verify', ip);
  const rl = await checkSharedRateLimit(rlKey, 8, 300_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many verification attempts. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = verifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid OTP' },
      { status: 400 }
    );
  }

  const phoneVerifyKey = await hashRateLimitKey('otp_verify_phone', parsed.data.phone);
  const phoneRl = await checkSharedRateLimit(phoneVerifyKey, 5, 300_000);
  if (!phoneRl.allowed) {
    return NextResponse.json(
      { error: `Too many OTP attempts for this number. Retry in ${phoneRl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const { data, error } = await supabase.auth.verifyOtp({
    phone: parsed.data.phone,
    token: parsed.data.token,
    type: 'sms',
  });

  if (error || !data.user) {
    return NextResponse.json({ error: error?.message ?? 'OTP verification failed' }, { status: 400 });
  }

  await lockVerifiedProfileIdentity(data.user.id, 'phone_otp');

  return NextResponse.json({ authenticated: true, userId: data.user.id, profileLocked: true });
}
