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
import { enforceEmailOtpTargetLimits } from '@/lib/auth/otp-limits';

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
  const [ipRl, targetRl, emailLimit] = await Promise.all([
    checkSharedRateLimit(ipKey, 8, 60_000),
    checkSharedRateLimit(targetKey, 4, 60_000),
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
    return NextResponse.json({ error: 'Complete the Cloudflare security verification check.' }, { status: 400 });
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase Service Role is not configured.' }, { status: 503 });
  }

  // Generate Supabase Auth numeric recovery OTP first
  const { data: linkData, error: linkError } = await serviceDb.auth.admin.generateLink({
    type: 'recovery',
    email,
  });

  let senderLabel = OTP_SENDER_EMAIL;
  let via: string = 'gmail';
  const otpCode = linkData?.properties?.email_otp?.trim();

  if (!linkError && otpCode) {
    const mailResult = await sendSquadWarOtpEmail({
      toEmail: email,
      otpCode,
      purpose: 'recovery',
    });

    if (mailResult.ok) {
      via = mailResult.provider;
    } else {
      // Automatic fallback to Supabase Auth's built-in recovery emailer when SMTP fails or credentials reject
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://squad-war-wheat.vercel.app';
      let fallbackSent = false;
      let fallbackError = mailResult.error;

      if (supabaseUrl && supabaseAnonKey) {
        const publicClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error: resetErr } = await publicClient.auth.resetPasswordForEmail(email, {
          redirectTo: `${siteUrl}/auth/callback?next=/en/reset-password&type=recovery`,
        });
        if (!resetErr) {
          fallbackSent = true;
          via = 'supabase_auth';
          senderLabel = 'Supabase Auth Recovery Mail';
        } else {
          fallbackError = `${mailResult.error} Fallback error: ${resetErr.message}`;
        }
      }

      if (!fallbackSent) {
        return NextResponse.json(
          { code: 'SMTP_AUTH_FAILED', error: fallbackError },
          { status: 502 }
        );
      }
    }
  }

  // Never disclose whether the email exists in the database when generateLink returned user-not-found
  const res = NextResponse.json({
    sent: true,
    sender: senderLabel,
    via,
    codeLength: otpCode?.length || 6,
  });
  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
