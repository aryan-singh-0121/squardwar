import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import {
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';
import {
  OTP_SENDER_EMAIL,
  attachTrustedTurnstileCookie,
  hasCustomMailTransportConfigured,
  sendSquadWarOtpEmail,
} from '@/lib/auth/mail-otp';
import { isAllowedOtpPurpose } from '@/lib/auth/profile-lock';
import { enforceEmailOtpTargetLimits } from '@/lib/auth/otp-limits';

const emailOtpRequestSchema = z.string().trim().email('Enter a valid Gmail / email address.');

async function sendViaSupabaseEmailOtp(
  email: string,
  shouldCreateUser: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, error: 'Supabase Auth environment variables are not configured.' };
  }
  const publicClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: otpError } = await publicClient.auth.signInWithOtp({
    email,
    options: { shouldCreateUser },
  });
  if (otpError) {
    return { ok: false, error: otpError.message };
  }
  return { ok: true };
}

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    captchaToken?: string;
    purpose?: string;
  } | null;

  if (!isAllowedOtpPurpose(body?.purpose)) {
    return NextResponse.json(
      { error: 'Email OTP verification is strictly reserved for Withdrawal and Forgot Password actions.' },
      { status: 403 }
    );
  }

  const parsedEmail = emailOtpRequestSchema.safeParse(body?.email ?? '');
  if (!parsedEmail.success) {
    return NextResponse.json(
      { error: parsedEmail.error.issues[0]?.message ?? 'Enter a valid Gmail / email address.' },
      { status: 400 }
    );
  }

  const email = parsedEmail.data.toLowerCase();
  const [ipKey, targetKey] = await Promise.all([
    hashRateLimitKey('email_otp_ip', ip),
    hashRateLimitKey('email_otp_target', `${ip}:${email}`),
  ]);
  const [ipRl, targetRl, emailLimit] = await Promise.all([
    checkSharedRateLimit(ipKey, 10, 60_000),
    checkSharedRateLimit(targetKey, 5, 60_000),
    enforceEmailOtpTargetLimits(email),
  ]);
  const rl = !ipRl.allowed ? ipRl : targetRl;
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${rl.retryAfterSeconds}s before trying again.` },
      { status: 429 }
    );
  }
  if (!emailLimit.allowed) {
    return NextResponse.json(
      { error: emailLimit.message, retryAfterSeconds: emailLimit.retryAfterSeconds },
      { status: 429 }
    );
  }

  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const captchaOk = trustedDevice ? true : await verifyTurnstileToken(body?.captchaToken, ip);
  if (!captchaOk) {
    return NextResponse.json({ error: 'Security verification failed. Refresh and retry.' }, { status: 400 });
  }

  let smtpFailureDetail: string | null = null;
  if (hasCustomMailTransportConfigured()) {
    const serviceDb = createServiceRoleSupabaseClient();
    if (serviceDb) {
      const { data: linkData, error: linkError } = await serviceDb.auth.admin.generateLink({
        type: 'magiclink',
        email,
      });

      const otpCode = linkData?.properties?.email_otp?.trim();
      if (!linkError && otpCode) {
        const mailResult = await sendSquadWarOtpEmail({
          toEmail: email,
          otpCode,
          purpose: 'login',
        });
        if (mailResult.ok) {
          const res = NextResponse.json({
            sent: true,
            sender: OTP_SENDER_EMAIL,
            codeLength: otpCode.length,
            via: mailResult.provider,
          });
          attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
          return res;
        }
        smtpFailureDetail = mailResult.error;
      } else if (linkError) {
        smtpFailureDetail = linkError.message;
      }
    }
  }

  // Automatic fallback to Supabase built-in email OTP delivery whenever SMTP isn't configured or rejects login
  const supaFallback = await sendViaSupabaseEmailOtp(email, body?.purpose !== 'forgot_password');
  if (!supaFallback.ok) {
    return NextResponse.json(
      {
        code: 'SMTP_AND_SUPABASE_EMAIL_FAILED',
        error: smtpFailureDetail
          ? `${smtpFailureDetail} (Supabase fallback: ${supaFallback.error})`
          : `Email OTP delivery failed (${supaFallback.error}). Update GMAIL_APP_PASSWORD for ${OTP_SENDER_EMAIL} or configure RESEND_API_KEY.`,
      },
      { status: 502 }
    );
  }

  const res = NextResponse.json({
    sent: true,
    sender: 'Supabase Auth',
    codeLength: 6,
    via: 'supabase_auth',
  });
  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
