import { checkSharedRateLimit, type RateLimitResult } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';

const PHONE_OTP_COOLDOWN_MS = 60_000;
const PHONE_OTP_HOURLY_MAX = 3;
const PHONE_OTP_DAILY_MAX = 5;

const EMAIL_OTP_COOLDOWN_MS = 60_000;
const EMAIL_OTP_HOURLY_MAX = 5;
const EMAIL_OTP_DAILY_MAX = 12;

type OtpLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; message: string; tier: 'cooldown' | 'hourly' | 'daily' };

interface OtpBucketConfig {
  prefixes: readonly [string, string, string];
  cooldownMs: number;
  hourlyMax: number;
  dailyMax: number;
  messages: {
    cooldown: (retryAfterSeconds: number) => string;
    hourly: (limit: number) => string;
    daily: (limit: number) => string;
  };
}

async function enforceOtpBucketLimits(
  normalizedTarget: string,
  bypassInTests: boolean,
  config: OtpBucketConfig
): Promise<OtpLimitResult> {
  if (bypassInTests) return { allowed: true };

  const [cdKey, hrKey, dayKey] = await Promise.all([
    hashRateLimitKey(config.prefixes[0], normalizedTarget),
    hashRateLimitKey(config.prefixes[1], normalizedTarget),
    hashRateLimitKey(config.prefixes[2], normalizedTarget),
  ]);

  const cd: RateLimitResult = await checkSharedRateLimit(cdKey, 1, config.cooldownMs);
  if (!cd.allowed) {
    return {
      allowed: false,
      tier: 'cooldown',
      retryAfterSeconds: cd.retryAfterSeconds,
      message: config.messages.cooldown(cd.retryAfterSeconds),
    };
  }

  const hr: RateLimitResult = await checkSharedRateLimit(hrKey, config.hourlyMax, 3_600_000);
  if (!hr.allowed) {
    return {
      allowed: false,
      tier: 'hourly',
      retryAfterSeconds: hr.retryAfterSeconds,
      message: config.messages.hourly(config.hourlyMax),
    };
  }

  const day: RateLimitResult = await checkSharedRateLimit(dayKey, config.dailyMax, 86_400_000);
  if (!day.allowed) {
    return {
      allowed: false,
      tier: 'daily',
      retryAfterSeconds: day.retryAfterSeconds,
      message: config.messages.daily(config.dailyMax),
    };
  }

  return { allowed: true };
}

export async function enforcePhoneOtpNumberLimits(
  normalizedPhone: string,
  bypassInTests = process.env.VITEST === 'true'
): Promise<OtpLimitResult> {
  return enforceOtpBucketLimits(normalizedPhone.trim(), bypassInTests, {
    prefixes: ['phone_otp_cd', 'phone_otp_1h', 'phone_otp_24h'],
    cooldownMs: PHONE_OTP_COOLDOWN_MS,
    hourlyMax: PHONE_OTP_HOURLY_MAX,
    dailyMax: PHONE_OTP_DAILY_MAX,
    messages: {
      cooldown: (s) => `Please wait ${s}s before requesting another SMS OTP on this number.`,
      hourly: (max) => `Number OTP hourly limit reached (max ${max}/hour). Try again later or use Gmail OTP.`,
      daily: (max) => `Daily SMS OTP limit reached for this number (max ${max}/day). Use Gmail OTP instead.`,
    },
  });
}

export async function enforceEmailOtpTargetLimits(
  normalizedEmail: string,
  bypassInTests = process.env.VITEST === 'true'
): Promise<OtpLimitResult> {
  return enforceOtpBucketLimits(normalizedEmail.trim().toLowerCase(), bypassInTests, {
    prefixes: ['email_otp_cd', 'email_otp_1h', 'email_otp_24h'],
    cooldownMs: EMAIL_OTP_COOLDOWN_MS,
    hourlyMax: EMAIL_OTP_HOURLY_MAX,
    dailyMax: EMAIL_OTP_DAILY_MAX,
    messages: {
      cooldown: (s) => `Wait ${s}s before requesting another Gmail OTP.`,
      hourly: (max) => `Email OTP hourly limit reached (max ${max}/hour). Please retry shortly.`,
      daily: (max) => `Daily Email OTP limit reached (max ${max}/day).`,
    },
  });
}
