import { checkSharedRateLimit, type RateLimitResult } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';

export const PHONE_OTP_COOLDOWN_MS = 60_000;
export const PHONE_OTP_HOURLY_MAX = 3;
export const PHONE_OTP_DAILY_MAX = 5;

export const EMAIL_OTP_COOLDOWN_MS = 60_000;
export const EMAIL_OTP_HOURLY_MAX = 5;
export const EMAIL_OTP_DAILY_MAX = 12;

export async function enforcePhoneOtpNumberLimits(
  normalizedPhone: string,
  bypassInTests = process.env.VITEST === 'true'
): Promise<
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; message: string; tier: 'cooldown' | 'hourly' | 'daily' }
> {
  if (bypassInTests) return { allowed: true };

  const clean = normalizedPhone.trim();
  const [cdKey, hrKey, dayKey] = await Promise.all([
    hashRateLimitKey('phone_otp_cd', clean),
    hashRateLimitKey('phone_otp_1h', clean),
    hashRateLimitKey('phone_otp_24h', clean),
  ]);

  const cd: RateLimitResult = await checkSharedRateLimit(cdKey, 1, PHONE_OTP_COOLDOWN_MS);
  if (!cd.allowed) {
    return {
      allowed: false,
      tier: 'cooldown',
      retryAfterSeconds: cd.retryAfterSeconds,
      message: `Please wait ${cd.retryAfterSeconds}s before requesting another SMS OTP on this number.`,
    };
  }

  const hr: RateLimitResult = await checkSharedRateLimit(hrKey, PHONE_OTP_HOURLY_MAX, 3_600_000);
  if (!hr.allowed) {
    return {
      allowed: false,
      tier: 'hourly',
      retryAfterSeconds: hr.retryAfterSeconds,
      message: `Number OTP hourly limit reached (max ${PHONE_OTP_HOURLY_MAX}/hour). Try again later or use Gmail OTP.`,
    };
  }

  const day: RateLimitResult = await checkSharedRateLimit(dayKey, PHONE_OTP_DAILY_MAX, 86_400_000);
  if (!day.allowed) {
    return {
      allowed: false,
      tier: 'daily',
      retryAfterSeconds: day.retryAfterSeconds,
      message: `Daily SMS OTP limit reached for this number (max ${PHONE_OTP_DAILY_MAX}/day). Use Gmail OTP instead.`,
    };
  }

  return { allowed: true };
}

export async function enforceEmailOtpTargetLimits(
  normalizedEmail: string,
  bypassInTests = process.env.VITEST === 'true'
): Promise<
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; message: string; tier: 'cooldown' | 'hourly' | 'daily' }
> {
  if (bypassInTests) return { allowed: true };

  const clean = normalizedEmail.trim().toLowerCase();
  const [cdKey, hrKey, dayKey] = await Promise.all([
    hashRateLimitKey('email_otp_cd', clean),
    hashRateLimitKey('email_otp_1h', clean),
    hashRateLimitKey('email_otp_24h', clean),
  ]);

  const cd: RateLimitResult = await checkSharedRateLimit(cdKey, 1, EMAIL_OTP_COOLDOWN_MS);
  if (!cd.allowed) {
    return {
      allowed: false,
      tier: 'cooldown',
      retryAfterSeconds: cd.retryAfterSeconds,
      message: `Wait ${cd.retryAfterSeconds}s before requesting another Gmail OTP.`,
    };
  }

  const hr: RateLimitResult = await checkSharedRateLimit(hrKey, EMAIL_OTP_HOURLY_MAX, 3_600_000);
  if (!hr.allowed) {
    return {
      allowed: false,
      tier: 'hourly',
      retryAfterSeconds: hr.retryAfterSeconds,
      message: `Email OTP hourly limit reached (max ${EMAIL_OTP_HOURLY_MAX}/hour). Please retry shortly.`,
    };
  }

  const day: RateLimitResult = await checkSharedRateLimit(dayKey, EMAIL_OTP_DAILY_MAX, 86_400_000);
  if (!day.allowed) {
    return {
      allowed: false,
      tier: 'daily',
      retryAfterSeconds: day.retryAfterSeconds,
      message: `Daily Email OTP limit reached (max ${EMAIL_OTP_DAILY_MAX}/day).`,
    };
  }

  return { allowed: true };
}
