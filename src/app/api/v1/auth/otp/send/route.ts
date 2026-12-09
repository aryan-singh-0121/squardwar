import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sendOtpSchema } from '@/lib/validation/schemas';
import { checkRateLimit } from '@/lib/utilities/rate-limit';
import { isTurnstileConfigured, resolveClientIp } from '@/lib/utilities/turnstile';

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const rl = checkRateLimit(`otp_send:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many OTP requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = sendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid phone input' },
      { status: 400 }
    );
  }

  const requireCaptcha =
    process.env.REQUIRE_CLOUDFLARE_TURNSTILE === 'true' || isTurnstileConfigured();
  if (requireCaptcha && (!parsed.data.captchaToken || parsed.data.captchaToken.trim().length < 10)) {
    return NextResponse.json(
      { error: 'Complete the Cloudflare Turnstile verification first.' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const fullPhone = `${parsed.data.countryCode}${parsed.data.phoneNumber}`;
  // Pass captchaToken once directly to Supabase Auth so Turnstile token is never double-spent
  const { error } = await supabase.auth.signInWithOtp({
    phone: fullPhone,
    options: {
      captchaToken: parsed.data.captchaToken || undefined,
    },
  });

  if (error) {
    const isUnsupported = /unsupported phone provider|phone_provider_disabled/i.test(error.message);
    return NextResponse.json(
      {
        code: isUnsupported ? 'PHONE_PROVIDER_UNCONFIGURED' : undefined,
        error: isUnsupported
          ? 'Mobile SMS OTP requires Twilio or MSG91 credentials inside Supabase Auth -> Providers -> Phone. Please use Password or Free 6-Digit Gmail Code for instant access.'
          : error.message,
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ sent: true, phone: fullPhone });
}
