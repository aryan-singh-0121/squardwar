import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
  hasTrustedTurnstileDeviceCookie,
  resolveClientIp,
  verifyTurnstileToken,
} from '@/lib/utilities/turnstile';

const emailOtpRequestSchema = z.string().trim().email('Enter a valid Gmail / email address.');

const SENDER_EMAIL = process.env.GMAIL_SMTP_USER?.trim() || 'squardsupport@gmail.com';
const REPLY_TO_EMAIL = process.env.GMAIL_REPLY_TO?.trim() || 'squardsupport@gmail.com';

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const body = (await request.json().catch(() => null)) as {
    email?: string;
    captchaToken?: string;
  } | null;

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

  const appPassword = process.env.GMAIL_APP_PASSWORD?.trim();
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
          error: `Email OTP via ${SENDER_EMAIL} failed (${otpError.message}). Make sure your Custom SMTP password in Supabase uses a 16-character Google App Password (or set GMAIL_APP_PASSWORD in .env.local).`,
        },
        { status: 502 }
      );
    }
    const res = NextResponse.json({
      sent: true,
      sender: SENDER_EMAIL,
      codeLength: 6,
      via: 'supabase_custom_smtp',
    });
    if (!trustedDevice && process.env.TURNSTILE_SECRET_KEY?.trim()) {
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

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: SENDER_EMAIL,
        pass: appPassword,
      },
    });

    await transporter.sendMail({
      from: `Squad War Support <${SENDER_EMAIL}>`,
      replyTo: REPLY_TO_EMAIL,
      to: email,
      subject: `${otpCode} is your Squad War login code`,
      text: `Your Squad War verification code is: ${otpCode}\n\nEnter this ${otpCode.length}-digit code on Squad War to sign in. Do not share it with anyone.`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:0 auto;background:#080c18;color:#f8fafc;padding:28px;border-radius:16px;border:1px solid #334155;">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.15em;text-transform:uppercase;color:#fbbf24;font-weight:700;">Squad War • Free Fire Arena</p>
          <h2 style="margin:0 0 12px;font-size:20px;color:#ffffff;">Your Verification Code</h2>
          <p style="margin:0 0 20px;font-size:14px;color:#cbd5e1;line-height:1.5;">
            Enter the one-time numeric code below in Squad War to sign in securely:
          </p>
          <div style="background:#0f172a;border:1px solid #f59e0b;border-radius:12px;padding:18px;text-align:center;margin:0 0 20px;">
            <span style="font-family:ui-monospace,monospace;font-size:32px;font-weight:800;letter-spacing:0.28em;color:#fde68a;">${otpCode}</span>
          </div>
          <p style="margin:0;font-size:12px;color:#94a3b8;">
            Sent from <strong>${SENDER_EMAIL}</strong>. Never share this code with anyone.
          </p>
        </div>
      `,
    });
  } catch (smtpErr) {
    return NextResponse.json(
      {
        error:
          smtpErr instanceof Error
            ? `Gmail SMTP error (${SENDER_EMAIL}): ${smtpErr.message}`
            : `Failed to send code from ${SENDER_EMAIL}. Check GMAIL_APP_PASSWORD.`,
      },
      { status: 502 }
    );
  }

  const res = NextResponse.json({
    sent: true,
    sender: SENDER_EMAIL,
    codeLength: otpCode.length,
  });

  if (!trustedDevice && process.env.TURNSTILE_SECRET_KEY?.trim()) {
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
