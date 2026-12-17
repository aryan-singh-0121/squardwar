import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sendOtpSchema } from '@/lib/validation/schemas';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
  hasTrustedTurnstileDeviceCookie,
  isTurnstileConfigured,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';
import { isAllowedOtpPurpose } from '@/lib/auth/profile-lock';
import { enforcePhoneOtpNumberLimits } from '@/lib/auth/otp-limits';

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('otp_send', ip);
  const rl = await checkSharedRateLimit(rlKey, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many OTP requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const rawPurpose = typeof body?.purpose === 'string' ? body.purpose : 'forgot_password';
  if (!isAllowedOtpPurpose(rawPurpose)) {
    return NextResponse.json(
      { error: 'OTP verification is only permitted during Withdrawal or Forgot Password.' },
      { status: 403 }
    );
  }
  const parsed = sendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid phone input' },
      { status: 400 }
    );
  }

  const requireCaptcha =
    process.env.REQUIRE_CLOUDFLARE_TURNSTILE === 'true' || isTurnstileConfigured();
  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  if (requireCaptcha && !trustedDevice) {
    const ok = await verifyTurnstileToken(parsed.data.captchaToken, ip);
    if (!ok) {
      return NextResponse.json(
        { error: 'Complete the Cloudflare security check first.' },
        { status: 400 }
      );
    }
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }

  const fullPhone = `${parsed.data.countryCode}${parsed.data.phoneNumber}`;
  const numLimit = await enforcePhoneOtpNumberLimits(fullPhone);
  if (!numLimit.allowed) {
    return NextResponse.json(
      {
        code: 'PHONE_OTP_LIMIT_REACHED',
        error: numLimit.message,
        retryAfterSeconds: numLimit.retryAfterSeconds,
      },
      { status: 429 }
    );
  }

  const { error } = await supabase.auth.signInWithOtp({
    phone: fullPhone,
    options: { shouldCreateUser: false },
  });

  if (error) {
    const isRateLimited = /20429|rate limit|over_sms_send_rate_limit|too many|security purposes/i.test(
      error.message
    );
    const isNotRegistered = /signups not allowed|user not found/i.test(error.message);
    const isUnsupported = /unsupported phone provider|phone_provider_disabled/i.test(error.message);
    const isTrialUnverified =
      /21608|verified tester|during trial|unverified/i.test(error.message);
    const isInvalidTo = /60200|invalid parameter\s+`?to`?|invalid phone/i.test(error.message);
    return NextResponse.json(
      {
        code: isRateLimited
          ? 'PHONE_OTP_LIMIT_REACHED'
          : isNotRegistered
            ? 'PHONE_NOT_REGISTERED'
            : isInvalidTo
              ? 'INVALID_PHONE_NUMBER'
              : isTrialUnverified
                ? 'TWILIO_TRIAL_UNVERIFIED'
                : isUnsupported
                  ? 'PHONE_PROVIDER_UNCONFIGURED'
                  : undefined,
        error: isRateLimited
          ? 'SMS OTP limit reached for this mobile number. Please wait before trying again or use Gmail 6-Digit OTP.'
          : isNotRegistered
            ? 'This mobile number is not verified on any account yet. Verify your number in Wallet/Settings or use Gmail 6-Digit OTP.'
            : isInvalidTo
              ? 'Enter a valid 10-digit mobile number without country code duplication or extra digits.'
              : isTrialUnverified
                ? 'Mobile SMS is in Twilio Trial mode and only works for verified tester numbers. Use Gmail 6-Digit OTP for instant delivery.'
                : isUnsupported
                  ? 'Mobile SMS OTP requires an active SMS provider. Please use Gmail 6-Digit OTP instead.'
                  : error.message,
      },
      { status: isRateLimited ? 429 : 400 }
    );
  }

  const res = NextResponse.json({ sent: true, phone: fullPhone });
  if (!trustedDevice && isTurnstileConfigured()) {
    res.cookies.set(
      TURNSTILE_DEVICE_COOKIE,
      createTurnstileDeviceCookieValue(request.headers.get('user-agent')),
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      }
    );
  }
  return res;
}
