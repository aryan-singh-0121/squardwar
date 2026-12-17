import nodemailer from 'nodemailer';
import type { NextResponse } from 'next/server';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
} from '@/lib/utilities/turnstile';

export const OTP_SENDER_EMAIL =
  process.env.SMTP_FROM?.trim() ||
  process.env.RESEND_FROM?.trim() ||
  process.env.GMAIL_SMTP_USER?.trim() ||
  'squardsupport@gmail.com';
export const OTP_REPLY_TO_EMAIL = process.env.GMAIL_REPLY_TO?.trim() || 'squardsupport@gmail.com';

export function hasCustomMailTransportConfigured(): boolean {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const customPass = process.env.SMTP_PASS?.trim();
  const customUser = process.env.SMTP_USER?.trim();
  const customHost = process.env.SMTP_HOST?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  return Boolean(resendKey || (customHost && customUser && customPass) || gmailPass);
}

function buildOtpHtml({
  heading,
  bodyCopy,
  otpCode,
  senderLabel,
}: {
  heading: string;
  bodyCopy: string;
  otpCode: string;
  senderLabel: string;
}) {
  return `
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
        Sent from <strong>${senderLabel}</strong>. Never share this code with anyone.
      </p>
    </div>
  `;
}

export async function sendSquadWarOtpEmail({
  toEmail,
  otpCode,
  purpose,
}: {
  toEmail: string;
  otpCode: string;
  purpose: 'login' | 'recovery' | 'withdraw';
}): Promise<{ ok: true; provider: 'resend' | 'smtp' | 'gmail' } | { ok: false; error: string; authError?: boolean }> {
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

  const textBody = `${heading}: ${otpCode}\n\n${bodyCopy}\nCode: ${otpCode}\n\nDo not share this code with anyone.`;

  // 1) Prefer Resend HTTP API when configured
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const resendFrom = process.env.RESEND_FROM?.trim() || `Squad War <${OTP_SENDER_EMAIL}>`;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [toEmail],
          reply_to: OTP_REPLY_TO_EMAIL,
          subject,
          text: textBody,
          html: buildOtpHtml({ heading, bodyCopy, otpCode, senderLabel: OTP_SENDER_EMAIL }),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        return { ok: true, provider: 'resend' };
      }
    } catch {
      // Fall through cleanly to SMTP transport if configured
    }
  }

  // 2) Prefer explicit custom SMTP server if configured (Brevo, SendGrid, Mailgun, Zoho, etc.)
  const customHost = process.env.SMTP_HOST?.trim();
  const customPort = Number(process.env.SMTP_PORT?.trim() || '465') || 465;
  const customUser = process.env.SMTP_USER?.trim();
  const customPass = process.env.SMTP_PASS?.trim();
  const customFrom = process.env.SMTP_FROM?.trim() || customUser || OTP_SENDER_EMAIL;

  if (customHost && customUser && customPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: customHost,
        port: customPort,
        secure: customPort === 465,
        auth: { user: customUser, pass: customPass },
        connectionTimeout: 8000,
      });
      await transporter.sendMail({
        from: `Squad War Support <${customFrom}>`,
        replyTo: OTP_REPLY_TO_EMAIL,
        to: toEmail,
        subject,
        text: textBody,
        html: buildOtpHtml({ heading, bodyCopy, otpCode, senderLabel: customFrom }),
      });
      return { ok: true, provider: 'smtp' };
    } catch {
      // Fall through to Gmail SMTP if configured
    }
  }

  // 3) Gmail SMTP with 16-character Google App Password (try SMTPS 465 then STARTTLS 587)
  const gmailUser = process.env.GMAIL_SMTP_USER?.trim() || 'squardsupport@gmail.com';
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!appPassword) {
    return {
      ok: false,
      authError: true,
      error: `Email SMTP credentials are not configured for ${gmailUser} (set GMAIL_APP_PASSWORD or RESEND_API_KEY).`,
    };
  }

  const mailOptions = {
    from: `Squad War Support <${gmailUser}>`,
    replyTo: OTP_REPLY_TO_EMAIL,
    to: toEmail,
    subject,
    text: textBody,
    html: buildOtpHtml({ heading, bodyCopy, otpCode, senderLabel: gmailUser }),
  };

  let lastSmtpErr: unknown = null;
  for (const transportCfg of [
    { port: 465, secure: true, requireTLS: false },
    { port: 587, secure: false, requireTLS: true },
  ]) {
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: transportCfg.port,
        secure: transportCfg.secure,
        requireTLS: transportCfg.requireTLS,
        auth: {
          user: gmailUser,
          pass: appPassword,
        },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        tls: {
          minVersion: 'TLSv1.2',
        },
      });

      await transporter.sendMail(mailOptions);
      return { ok: true, provider: 'gmail' };
    } catch (smtpErr) {
      lastSmtpErr = smtpErr;
      const rawMsg = smtpErr instanceof Error ? smtpErr.message : '';
      // Do not retry 587 if Google already rejected the credentials on 465
      if (/535|EAUTH|BadCredentials|Invalid login|Username and Password not accepted/i.test(rawMsg)) {
        break;
      }
    }
  }

  const rawMsg = lastSmtpErr instanceof Error ? lastSmtpErr.message : '';
  const isAuth = /535|EAUTH|BadCredentials|Invalid login|Username and Password not accepted/i.test(rawMsg);
  return {
    ok: false,
    authError: isAuth,
    error: isAuth
      ? `Gmail SMTP rejected login for ${gmailUser} (turn on 2-Step Verification on ${gmailUser} and update GMAIL_APP_PASSWORD).`
      : rawMsg
        ? `SMTP error (${gmailUser}): ${rawMsg}`
        : `Failed to send code from ${gmailUser}.`,
  };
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
