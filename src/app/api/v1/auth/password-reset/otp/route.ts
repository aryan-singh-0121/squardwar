import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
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

const resetOtpRequestSchema = z.string().trim().email('Enter a valid Gmail / email address.');

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    captchaToken?: string;
  } | null;

  const parsedEmail = resetOtpRequestSchema.safeParse(body?.email ?? '');
  if (!parsedEmail.success) {
    return NextResponse.json(
      { error: parsedEmail.error.issues[0]?.message ?? 'Enter a valid Gmail / email address.' },
      { status: 400 }
    );
  }

  const email = parsedEmail.data.toLowerCase();
  const [ipKey, targetKey] = await Promise.all([
    hashRateLimitKey('reset_otp_ip', ip),
    hashRateLimitKey('reset_otp_target', `${ip}:${email}`),
  ]);
  const [ipRl, targetRl] = await Promise.all([
    checkSharedRateLimit(ipKey, 8, 60_000),
    checkSharedRateLimit(targetKey, 4, 60_000),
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
    return NextResponse.json({ error: 'Complete the Cloudflare security verification check.' }, { status: 400 });
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase Service Role is not configured.' }, { status: 503 });
  }

  // Generate Supabase Auth numeric recovery OTP without sending Supabase link emails
  const { data: linkData, error: linkError } = await serviceDb.auth.admin.generateLink({
    type: 'recovery',
    email,
  });

  const otpCode = linkData?.properties?.email_otp?.trim();
  if (!linkError && otpCode) {
    const mailResult = await sendSquadWarOtpEmail({
      toEmail: email,
      otpCode,
      purpose: 'recovery',
    });
    if (!mailResult.ok) {
      return NextResponse.json({ error: mailResult.error }, { status: 502 });
    }
  }

  // Never disclose whether the email exists in the database
  const res = NextResponse.json({
    sent: true,
    sender: OTP_SENDER_EMAIL,
    codeLength: otpCode?.length || 6,
  });
  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
