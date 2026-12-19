import nodemailer from 'nodemailer';
import type { NextResponse } from 'next/server';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
} from '@/lib/utilities/turnstile';

export function getOtpSenderEmail(): string {
  return (
    process.env.SMTP_FROM?.trim() ||
    process.env.RESEND_FROM?.trim() ||
    process.env.GMAIL_SMTP_USER?.trim() ||
    'aryanrajppm@gmail.com'
  );
}

export const OTP_SENDER_EMAIL = getOtpSenderEmail();

function getOtpReplyToEmail(): string {
  return process.env.GMAIL_REPLY_TO?.trim() || getOtpSenderEmail() || 'aryanrajppm@gmail.com';
}

export function hasCustomMailTransportConfigured(): boolean {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const customPass = process.env.SMTP_PASS?.trim();
  const customUser = process.env.SMTP_USER?.trim();
  const customHost = process.env.SMTP_HOST?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  return Boolean(resendKey || (customHost && customUser && customPass) || gmailPass);
}

function buildOtpHtml({
  otpCode,
  senderLabel,
  requestLocation,
}: {
  otpCode: string;
  senderLabel: string;
  requestLocation?: string;
}) {
  const safeLocation = requestLocation ? requestLocation.replace(/[<>&"']/g, '').trim() : '';
  const locationClause = safeLocation ? ` from <strong>${safeLocation}</strong>` : '';
  return `
    <div style="background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px 20px;color:#111827;">
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#1f2937;">
        We received a request${locationClause} to confirm the following action on your <strong>Squad War</strong> account:
        <strong>reset your password</strong>. Use this code:
      </p>
      <div style="margin:20px 0 22px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.06em;color:#111827;">
        ${otpCode}
      </div>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#374151;">
        This code expires in 5 minutes. If you did not request it, you can safely ignore this email.
      </p>
      <p style="margin:0;padding-top:14px;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
        Squad War &bull; ${senderLabel}
      </p>
    </div>
  `;
}

export async function sendSquadWarOtpEmail({
  toEmail,
  otpCode,
  requestLocation,
}: {
  toEmail: string;
  otpCode: string;
  purpose?: 'recovery';
  requestLocation?: string;
}): Promise<{ ok: true; provider: 'resend' | 'smtp' | 'gmail' } | { ok: false; error: string; authError?: boolean }> {
  const senderEmail = getOtpSenderEmail();
  const replyToEmail = getOtpReplyToEmail();
  const safeLocation = requestLocation ? requestLocation.replace(/[\r\n]/g, '').trim() : '';
  const locationText = safeLocation ? ` from ${safeLocation}` : '';
  const subject = `Your Squad War security code: ${otpCode}`;
  const textBody = [
    `We received a request${locationText} to confirm the following action on your Squad War account: reset your password. Use this code:`,
    '',
    otpCode,
    '',
    'This code expires in 5 minutes. If you did not request it, you can safely ignore this email.',
    '',
    `Squad War (${senderEmail})`,
  ].join('\n');

  // 1) Prefer Resend HTTP API when configured
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const resendFrom = process.env.RESEND_FROM?.trim() || `Squad War <${senderEmail}>`;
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
          reply_to: replyToEmail,
          subject,
          text: textBody,
          html: buildOtpHtml({ otpCode, senderLabel: senderEmail, requestLocation: safeLocation }),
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

  // 2) Prefer explicit custom SMTP server if configured
  const customHost = process.env.SMTP_HOST?.trim();
  const customPort = Number(process.env.SMTP_PORT?.trim() || '465') || 465;
  const customUser = process.env.SMTP_USER?.trim();
  const customPass = process.env.SMTP_PASS?.trim();
  const customFrom = process.env.SMTP_FROM?.trim() || customUser || senderEmail;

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
        from: `Squad War <${customFrom}>`,
        replyTo: replyToEmail,
        to: toEmail,
        subject,
        text: textBody,
        html: buildOtpHtml({ otpCode, senderLabel: customFrom, requestLocation: safeLocation }),
      });
      return { ok: true, provider: 'smtp' };
    } catch {
      // Fall through to Gmail SMTP if configured
    }
  }

  // 3) Gmail SMTP with 16-character Google App Password (try SMTPS 465 then STARTTLS 587)
  const gmailUser = process.env.GMAIL_SMTP_USER?.trim() || 'aryanrajppm@gmail.com';
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  if (!appPassword) {
    return {
      ok: false,
      authError: true,
      error: 'Email OTP delivery is temporarily unavailable. Please try again later or contact support.',
    };
  }

  const mailOptions = {
    from: `Squad War <${gmailUser}>`,
    replyTo: replyToEmail,
    to: toEmail,
    subject,
    text: textBody,
    html: buildOtpHtml({ otpCode, senderLabel: gmailUser, requestLocation: safeLocation }),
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
      ? 'Unable to deliver reset OTP right now. Please try again shortly or contact support.'
      : 'Could not send OTP email right now. Please retry in a moment.',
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
