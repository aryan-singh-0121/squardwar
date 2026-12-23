/**
 * File: tests/unit/password-reset-fixed-email.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing POST /api/v1/auth/password-reset/otp fixed email enforcement.
 * Controls Features: Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: state, generateLinkMock, sendSquadWarOtpEmailMock, getOtpSenderEmailMock.
 * Dependencies: vitest, next/server.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = {
  sessionUser: null as { id: string; email?: string | null } | null,
  generatedOtp: '654321',
  mailOk: true,
};

const generateLinkMock = vi.fn(async ({ type, email }: { type: string; email: string }) => ({
  data: {
    properties: {
      email_otp: state.generatedOtp,
      action_link: `https://example.supabase.co/auth/v1/verify?type=${type}&email=${email}`,
    },
  },
  error: null,
}));

const sendSquadWarOtpEmailMock = vi.fn(async () => ({
  ok: state.mailOk,
  provider: 'gmail' as const,
  error: state.mailOk ? undefined : 'SMTP error',
  authError: false,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: state.sessionUser } })),
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: vi.fn(() => ({
    auth: {
      admin: {
        generateLink: generateLinkMock,
      },
    },
  })),
}));

vi.mock('@/lib/utilities/rate-limit', () => ({
  checkSharedRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 5,
    resetAt: Date.now() + 60_000,
    retryAfterSeconds: 0,
  })),
}));

vi.mock('@/lib/security/cloudflare', () => ({
  hashRateLimitKey: vi.fn(async (_prefix: string, id: string) => `rl:${id}`),
}));

vi.mock('@/lib/utilities/turnstile', () => ({
  hasTrustedTurnstileDeviceCookie: vi.fn(() => true),
  resolveClientIp: vi.fn(() => '127.0.0.1'),
  verifyTurnstileToken: vi.fn(async () => true),
}));

vi.mock('@/lib/auth/otp-limits', () => ({
  enforceEmailOtpTargetLimits: vi.fn(async () => ({
    allowed: true,
    remainingMinute: 1,
    remainingDay: 5,
    retryAfterSeconds: 0,
  })),
}));

const getOtpSenderEmailMock = vi.fn(() => 'aryanrajppm@gmail.com');

vi.mock('@/lib/auth/mail-otp', () => ({
  OTP_SENDER_EMAIL: 'aryanrajppm@gmail.com',
  getOtpSenderEmail: getOtpSenderEmailMock,
  attachTrustedTurnstileCookie: vi.fn(),
  sendSquadWarOtpEmail: sendSquadWarOtpEmailMock,
}));

describe('POST /api/v1/auth/password-reset/otp fixed email enforcement', () => {
  beforeEach(() => {
    state.sessionUser = null;
    state.generatedOtp = '654321';
    state.mailOk = true;
    generateLinkMock.mockClear();
    sendSquadWarOtpEmailMock.mockClear();
  });

  it('rejects 403 when a signed-in user requests OTP for a different email than their fixed account email', async () => {
    state.sessionUser = { id: 'user-1', email: 'fixedplayer@gmail.com' };
    const { POST } = await import('@/app/api/v1/auth/password-reset/otp/route');

    const req = new NextRequest('https://squad-war.local/api/v1/auth/password-reset/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'attacker@gmail.com' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.code).toBe('FIXED_EMAIL_MISMATCH');
    expect(generateLinkMock).not.toHaveBeenCalled();
    expect(sendSquadWarOtpEmailMock).not.toHaveBeenCalled();
  });

  it('allows OTP send when signed-in user matches their fixed registered email (case-insensitive)', async () => {
    state.sessionUser = { id: 'user-1', email: 'fixedplayer@gmail.com' };
    const { POST } = await import('@/app/api/v1/auth/password-reset/otp/route');

    const req = new NextRequest('https://squad-war.local/api/v1/auth/password-reset/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'FixedPlayer@Gmail.com' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.sent).toBe(true);
    expect(json.sender).toBe('aryanrajppm@gmail.com');
    expect(generateLinkMock).toHaveBeenCalledWith({
      type: 'recovery',
      email: 'fixedplayer@gmail.com',
    });
    expect(sendSquadWarOtpEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        toEmail: 'fixedplayer@gmail.com',
        otpCode: '654321',
        purpose: 'recovery',
        actionUrl: expect.stringContaining('/en/forgot-password?email=fixedplayer%40gmail.com&code=654321'),
      })
    );
  });

  it('allows signed-out forgot password flow for any valid registered email', async () => {
    state.sessionUser = null;
    const { POST } = await import('@/app/api/v1/auth/password-reset/otp/route');

    const req = new NextRequest('https://squad-war.local/api/v1/auth/password-reset/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'signedout@gmail.com' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.sent).toBe(true);
    expect(generateLinkMock).toHaveBeenCalledWith({
      type: 'recovery',
      email: 'signedout@gmail.com',
    });
  });

  it('returns explicit 404 instead of silent fake success when email is not registered on any profile', async () => {
    state.sessionUser = null;
    generateLinkMock.mockResolvedValueOnce({
      data: { properties: { email_otp: '', action_link: '' } },
      error: { message: 'User with this email not found', status: 404, code: 'user_not_found' },
    } as never);

    const { POST } = await import('@/app/api/v1/auth/password-reset/otp/route');
    const req = new NextRequest('https://squad-war.local/api/v1/auth/password-reset/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'missing@gmail.com' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.code).toBe('EMAIL_NOT_FOUND');
    expect(sendSquadWarOtpEmailMock).not.toHaveBeenCalled();
  });

  it('builds polished Code Requested OTP email HTML with selectable code box and action button', async () => {
    const sentPayloads: Array<{ html?: string; subject?: string; text?: string; from?: string }> = [];
    const nodemailerActual = await import('nodemailer');
    const createTransportSpy = vi.spyOn(nodemailerActual.default, 'createTransport').mockReturnValue({
      sendMail: vi.fn(async (opts: { html?: string; subject?: string; text?: string; from?: string }) => {
        sentPayloads.push(opts);
        return { messageId: 'msg_test' };
      }),
    } as unknown as ReturnType<typeof nodemailerActual.default.createTransport>);

    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('SMTP_HOST', '');
    vi.stubEnv('GMAIL_SMTP_USER', 'aryanrajppm@gmail.com');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'testapppass12345');

    try {
      const actualMail = await vi.importActual<typeof import('@/lib/auth/mail-otp')>('@/lib/auth/mail-otp');
      const result = await actualMail.sendSquadWarOtpEmail({
        toEmail: 'test@gmail.com',
        otpCode: '694248',
        purpose: 'recovery',
        requestLocation: 'Moga, India',
        actionUrl: 'https://squad-war-wheat.vercel.app/en/forgot-password?email=test%40gmail.com&code=694248',
      });

      expect(result).toEqual({ ok: true, provider: 'gmail' });
      expect(sentPayloads).toHaveLength(1);
      const sent = sentPayloads[0];
      expect(sent.from).toBe('Squad War <aryanrajppm@gmail.com>');
      expect(sent.subject).toBe('Your Squad War security code: 694248');
      expect(sent.html).toContain('Code Requested');
      expect(sent.html).toContain('694248');
      expect(sent.html).toContain('user-select:all');
      expect(sent.html).toContain('Copy &amp; Verify Code');
      expect(sent.html).toContain('Moga, India');
      expect(sent.html).toContain('aryanrajppm@gmail.com');
    } finally {
      createTransportSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
