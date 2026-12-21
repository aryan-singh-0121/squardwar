/**
 * File: src/app/api/v1/auth/password-reset/otp/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/auth/password-reset/otp requests.
 * Controls Features: Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Dependencies: zod, next/server, @/lib/supabase/server, @/lib/supabase/admin, @/lib/utilities/rate-limit (+5 more).
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import {
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';
import {
  attachTrustedTurnstileCookie,
  getOtpSenderEmail,
  sendSquadWarOtpEmail,
} from '@/lib/auth/mail-otp';
import { enforceEmailOtpTargetLimits } from '@/lib/auth/otp-limits';
import { resolveRequestSiteUrl } from '@/lib/seo/metadata';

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

  const sessionClient = await createServerSupabaseClient();
  if (sessionClient) {
    const { data: sessionAuth } = await sessionClient.auth.getUser();
    const signedInEmail = sessionAuth.user?.email?.trim().toLowerCase() ?? '';
    if (signedInEmail && !/@users\.squadwar\.local$/i.test(signedInEmail) && email !== signedInEmail) {
      return NextResponse.json(
        {
          error: `Use your account's fixed registered email (${signedInEmail}) to request a password reset OTP.`,
          code: 'FIXED_EMAIL_MISMATCH',
        },
        { status: 403 }
      );
    }
  }

  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return NextResponse.json({ error: 'Supabase Service Role is not configured.' }, { status: 503 });
  }

  // Generate Supabase Auth 6-digit recovery OTP and send directly via configured Gmail SMTP sender
  const { data: linkData, error: linkError } = await serviceDb.auth.admin.generateLink({
    type: 'recovery',
    email,
  });

  const otpCode = linkData?.properties?.email_otp?.trim();
  let via: string = 'gmail';
  const senderEmail = getOtpSenderEmail();

  if (!linkError && otpCode) {
    const rawCity = request.headers.get('x-vercel-ip-city') ?? '';
    const rawCountry = request.headers.get('x-vercel-ip-country') ?? '';
    const city = (() => {
      try {
        return decodeURIComponent(rawCity).trim();
      } catch {
        return rawCity.trim();
      }
    })();
    const country = rawCountry.trim() === 'IN' ? 'India' : rawCountry.trim();
    const requestLocation = [city, country].filter(Boolean).join(', ');

    const siteOrigin = resolveRequestSiteUrl(
      request.headers.get('host'),
      request.headers.get('x-forwarded-proto')
    );
    const actionUrl = `${siteOrigin}/en/forgot-password?email=${encodeURIComponent(email)}&code=${encodeURIComponent(otpCode)}`;

    const mailResult = await sendSquadWarOtpEmail({
      toEmail: email,
      otpCode,
      purpose: 'recovery',
      requestLocation: requestLocation || undefined,
      actionUrl,
    });

    if (!mailResult.ok) {
      return NextResponse.json(
        {
          code: mailResult.authError ? 'SMTP_AUTH_FAILED' : 'SMTP_DELIVERY_FAILED',
          error: mailResult.error,
        },
        { status: 502 }
      );
    }
    via = mailResult.provider;
  }

  // Never disclose whether the email exists when generateLink returns user-not-found
  const res = NextResponse.json({
    sent: true,
    sender: senderEmail,
    via,
    codeLength: otpCode?.length || 6,
  });
  attachTrustedTurnstileCookie(res, request.headers, trustedDevice);
  return res;
}
