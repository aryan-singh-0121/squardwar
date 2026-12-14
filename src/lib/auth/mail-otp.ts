import nodemailer from 'nodemailer';
import type { NextResponse } from 'next/server';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
} from '@/lib/utilities/turnstile';

export const OTP_SENDER_EMAIL = process.env.GMAIL_SMTP_USER?.trim() || 'squardsupport@gmail.com';
export const OTP_REPLY_TO_EMAIL = process.env.GMAIL_REPLY_TO?.trim() || 'squardsupport@gmail.com';

export async function sendSquadWarOtpEmail({
  toEmail,
  otpCode,
  purpose,
}: {
  toEmail: string;
  otpCode: string;
  purpose: 'login' | 'recovery' | 'withdraw';
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!appPassword) {
    return { ok: false, error: 'Gmail SMTP password is not configured.' };
  }

  const isRecovery = purpose === 'recovery';
  const isWithdraw = purpose === 'withdraw';
  const subject = isRecovery
    ? `${otpCode} is your Squad War password reset OTP`
    : isWithdraw
      ? `${otpCode} is your Squad War withdrawal verification OTP`
      : `${otpCode} is your Squad War verification code`;
  const heading = isRecovery
    ? 'Password Reset 6-Digit OTP'
    : isWithdraw
      ? 'Withdrawal Verification 6-Digit OTP'
      : 'Your Verification Code';
  const bodyCopy = isRecovery
    ? 'Enter the 6-digit password recovery code below in Squad War to set a new password and verify your account:'
    : isWithdraw
      ? 'Enter the 6-digit OTP below to verify your Squad War profile and authorize your token withdrawal:'
      : 'Enter the one-time numeric code below in Squad War to verify securely:';

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: OTP_SENDER_EMAIL,
        pass: appPassword,
      },
    });

    await transporter.sendMail({
      from: `Squad War Support <${OTP_SENDER_EMAIL}>`,
      replyTo: OTP_REPLY_TO_EMAIL,
      to: toEmail,
      subject,
      text: `${heading}: ${otpCode}\n\n${bodyCopy}\nCode: ${otpCode}\n\nDo not share this code with anyone.`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:0 auto;background:#080c18;color:#f8fafc;padding:28px;border-radius:16px;border:1px solid #334155;">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.15em;text-transform:uppercase;color:#fbbf24;font-weight:700;">Squad War • Free Fire Arena</p>
          <h2 style="margin:0 0 12px;font-size:20px;color:#ffffff;">${heading}</h2>
          <p style="margin:0 0 20px;font-size:14px;color:#cbd5e1;line-height:1.5;">
            ${bodyCopy}
          </p>
          <div style="background:#0f172a;border:1px solid #f59e0b;border-radius:12px;padding:18px;text-align:center;margin:0 0 20px;">
            <span style="font-family:ui-monospace,monospace;font-size:32px;font-weight:800;letter-spacing:0.28em;color:#fde68a;">${otpCode}</span>
          </div>
          <p style="margin:0;font-size:12px;color:#94a3b8;">
            Sent from <strong>${OTP_SENDER_EMAIL}</strong>. Never share this code with anyone.
          </p>
        </div>
      `,
    });
    return { ok: true };
  } catch (smtpErr) {
    return {
      ok: false,
      error:
        smtpErr instanceof Error
          ? `Gmail SMTP error (${OTP_SENDER_EMAIL}): ${smtpErr.message}`
          : `Failed to send code from ${OTP_SENDER_EMAIL}. Check GMAIL_APP_PASSWORD.`,
    };
  }
}

export function attachTrustedTurnstileCookie(
  response: NextResponse,
  requestHeaders: Headers,
  alreadyTrusted: boolean
) {
  if (!alreadyTrusted && process.env.TURNSTILE_SECRET_KEY?.trim()) {
    response.cookies.set(
      TURNSTILE_DEVICE_COOKIE,
      createTurnstileDeviceCookieValue(requestHeaders.get('user-agent')),
      {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      }
    );
  }
}
