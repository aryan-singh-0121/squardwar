/**
 * File: src/lib/auth/mail-otp.ts
 * Kya Kam Hai (Job): Infrastructure library (auth/mail-otp) shared across middleware, APIs & SSR.
 * Controls Features: Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: getOtpSenderEmail, OTP_SENDER_EMAIL, hasCustomMailTransportConfigured, sendSquadWarOtpEmail, attachTrustedTurnstileCookie.
 * Dependencies: nodemailer, next/server, @/lib/utilities/turnstile.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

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

function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOtpHtml({
  otpCode,
  senderLabel,
  requestLocation,
  actionUrl,
}: {
  otpCode: string;
  senderLabel: string;
  requestLocation?: string;
  actionUrl?: string;
}) {
  const safeOtp = escapeEmailHtml(otpCode.trim());
  const safeSender = escapeEmailHtml(senderLabel);
  const safeLocation = requestLocation ? escapeEmailHtml(requestLocation.trim()) : '';
  const locationClause = safeLocation ? ` from <strong>${safeLocation}</strong>` : '';
  const safeActionUrl =
    actionUrl && /^https?:\/\//i.test(actionUrl) ? escapeEmailHtml(actionUrl) : '';

  return `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px 12px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
    <tr>
      <td style="padding:24px 24px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
          <tr>
            <td style="vertical-align:middle;">
              <span style="display:inline-block;background-color:#0f172a;color:#38bdf8;font-size:11px;font-weight:700;letter-spacing:0.08em;padding:5px 10px;border-radius:9999px;text-transform:uppercase;">Squad War</span>
            </td>
            <td align="right" style="vertical-align:middle;font-size:12px;font-weight:600;color:#64748b;">
              Security Code
            </td>
          </tr>
        </table>

        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#1e293b;">
          We received a request${locationClause} to reset your <strong>Squad War</strong> account password. Use this 6-digit code:
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eff5fc;border:1px solid #d5e5f7;border-radius:14px;margin:16px 0 18px;">
          <tr>
            <td style="padding:18px 20px;">
              <p style="margin:0 0 10px;font-size:12px;font-weight:600;color:#475569;">
                Code Requested
              </p>
              <div style="margin:0 0 14px;">
                <span style="display:inline-block;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:10px 18px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:0.16em;color:#0f172a;user-select:all;-webkit-user-select:all;">${safeOtp}</span>
              </div>
              ${
                safeActionUrl
                  ? `<div style="margin:0 0 10px;">
                      <a href="${safeActionUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0b63d6;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;padding:10px 20px;border-radius:9999px;">Copy &amp; Verify Code &rarr;</a>
                    </div>`
                  : ''
              }
              <p style="margin:0;font-size:11px;color:#64748b;">
                Tap the code above to select all digits${safeActionUrl ? ', or use the button to auto-fill' : ''}.
              </p>
            </td>
          </tr>
        </table>

        <p style="margin:0 0 16px;font-size:13px;line-height:1.55;color:#475569;">
          This code expires in <strong>5 minutes</strong>. If you did not request it, you can safely ignore this email.
        </p>

        <div style="border-top:1px solid #e2e8f0;padding-top:14px;font-size:12px;color:#64748b;">
          Squad War &bull; ${safeSender}
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendSquadWarOtpEmail({
  toEmail,
  otpCode,
  requestLocation,
  actionUrl,
}: {
  toEmail: string;
  otpCode: string;
  purpose?: 'recovery';
  requestLocation?: string;
  actionUrl?: string;
}): Promise<{ ok: true; provider: 'resend' | 'smtp' | 'gmail' } | { ok: false; error: string; authError?: boolean }> {
  const senderEmail = getOtpSenderEmail();
  const replyToEmail = getOtpReplyToEmail();
  const safeLocation = requestLocation ? requestLocation.replace(/[\r\n]/g, '').trim() : '';
  const locationText = safeLocation ? ` from ${safeLocation}` : '';
  const subject = `Your Squad War security code: ${otpCode}`;
  const textBody = [
    `We received a request${locationText} to reset your Squad War account password. Use this code:`,
    '',
    otpCode,
    '',
    ...(actionUrl ? [`Verify & auto-fill code: ${actionUrl}`, ''] : []),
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
          html: buildOtpHtml({ otpCode, senderLabel: senderEmail, requestLocation: safeLocation, actionUrl }),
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
        html: buildOtpHtml({ otpCode, senderLabel: customFrom, requestLocation: safeLocation, actionUrl }),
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
    html: buildOtpHtml({ otpCode, senderLabel: gmailUser, requestLocation: safeLocation, actionUrl }),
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
      const rawMsg = smtpErr instanceof Error ? smtpErr.message : String(smtpErr);
      console.error('[mail-otp] Gmail SMTP error on port', transportCfg.port, rawMsg);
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
      ? 'Gmail SMTP rejected the sender App Password. Please update GMAIL_APP_PASSWORD or retry shortly.'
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
