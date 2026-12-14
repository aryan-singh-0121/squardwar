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
  sendSquadWarOtpEmail,
} from '@/lib/auth/mail-otp';
import { isAllowedOtpPurpose } from '@/lib/auth/profile-lock';

const emailOtpRequestSchema = z.string().trim().email('Enter a valid Gmail / email address.');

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
  const [ipRl, targetRl] = await Promise.all([
    checkSharedRateLimit(ipKey, 10, 60_000),
    checkSharedRateLimit(targetKey, 5, 60_000),
  ]);
  const rl = !ipRl.allowed ? ipRl : targetRl;
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please wait ${rl.retryAfterSeconds}s before trying again.` },
      { status: 429 }
    );
  }

  const trustedDevice = hasTrustedTurnstileDeviceCookie(request.headers);
  const captchaOk = trustedDevice ? true : await verifyTurnstileToken(body?.captchaToken, ip);
  if (!captchaOk) {
    return NextResponse.json({ error: 'Security verification failed. Refresh and retry.' }, { status: 400 });
  }

  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!appPassword) {
    // Fall back to Supabase Auth OTP delivery using the project's Custom SMTP & 6-digit {{ .Token }} template
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: 'Supabase Auth environment variables are not configured.' },
        { status: 503 }
      );
    }
    const publicClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: otpError } = await publicClient.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    if (otpError) {
      return NextResponse.json(
        {
          code: 'SUPABASE_SMTP_ERROR',
          error: `Email OTP via ${OTP_SENDER_EMAIL} failed (${otpError.message}). Make sure your Custom SMTP password in Supabase uses a 16-character Google App Password (or set GMAIL_APP_PASSWORD in .env.local).`,
        },
        { status: 502 }
      );
    }
    const res = NextResponse.json({
      sent: true,
      sender: OTP_SENDER_EMAIL,
      codeLength: 6,
      via: 'supabase_custom_smtp',
    });
    attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
    return res;
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase Service Role is not configured.' }, { status: 503 });
  }

  // Generate Supabase Auth numeric OTP without triggering Supabase's noreply magic-link email
  const { data: linkData, error: linkError } = await serviceDb.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });

  const otpCode = linkData?.properties?.email_otp?.trim();
  if (linkError || !otpCode) {
    return NextResponse.json(
      { error: linkError?.message ?? 'Could not generate verification code.' },
      { status: 400 }
    );
  }

  const mailResult = await sendSquadWarOtpEmail({
    toEmail: email,
    otpCode,
    purpose: 'login',
  });
  if (!mailResult.ok) {
    return NextResponse.json({ error: mailResult.error }, { status: 502 });
  }

  const res = NextResponse.json({
    sent: true,
    sender: OTP_SENDER_EMAIL,
    codeLength: otpCode.length,
  });

  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
