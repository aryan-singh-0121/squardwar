import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as resetOtpPost } from '@/app/api/v1/auth/password-reset/otp/route';
import {
  hashRateLimitKey,
  isVerifiedCloudflareProxyRequest,
  resolveEdgeClientIp,
} from '@/lib/security/cloudflare';
import {
  isTrustedPaymentSenderEmail,
  isValidBankUtrReference,
} from '@/app/api/v1/payments/email-verify/route';
import {
  createVaultMfaStepupToken,
  generateTotpCode,
  verifyBase32TotpCode,
  verifyVaultMfaStepupToken,
} from '@/lib/auth/totp';
import { verifyFfadminCredentials } from '@/lib/auth/ffadmin';

const origEnv = { ...process.env };

afterEach(() => {
  process.env = { ...origEnv };
});

describe('Trusted Client IP & Shared Rate Key Hashing', () => {
  it('ignores spoofed cf-connecting-ip when Cloudflare origin guard is unverified', () => {
    process.env.CLOUDFLARE_ORIGIN_GUARD = 'false';
    const headers = new Headers({
      'cf-connecting-ip': '198.51.100.99',
      'x-forwarded-for': '203.0.113.5, 198.51.100.42',
    });
    expect(isVerifiedCloudflareProxyRequest(headers)).toBe(false);
    // Takes rightmost proxy-appended IP, not spoofed cf-connecting-ip or leftmost XFF
    expect(resolveEdgeClientIp(headers)).toBe('198.51.100.42');
  });

  it('honors cf-connecting-ip only when CLOUDFLARE_ORIGIN_GUARD and origin secret verify', () => {
    process.env.CLOUDFLARE_ORIGIN_GUARD = 'true';
    process.env.CLOUDFLARE_ORIGIN_SECRET = 'secret-cf-token';
    const headers = new Headers({
      'cf-ray': 'abc123-BOM',
      'x-cf-origin-secret': 'secret-cf-token',
      'cf-connecting-ip': '198.51.100.77',
      'x-forwarded-for': '203.0.113.5',
    });
    expect(isVerifiedCloudflareProxyRequest(headers)).toBe(true);
    expect(resolveEdgeClientIp(headers)).toBe('198.51.100.77');
  });

  it('produces consistent salted rate limit keys without raw IPs', async () => {
    process.env.RATE_LIMIT_SALT = 'unit-test-salt';
    const key = await hashRateLimitKey('api_auth', '198.51.100.77');
    expect(key.startsWith('api_auth:')).toBe(true);
    expect(key).not.toContain('198.51.100.77');
  });
});

describe('Strict Payment Webhook Sender & UTR Rules', () => {
  it('rejects untrusted random emails and accepts bank alert domains or configured gmail', () => {
    process.env.BANK_ALERT_GMAIL = 'amarmgr229@gmail.com';
    expect(isTrustedPaymentSenderEmail('amarmgr229@gmail.com')).toBe(true);
    expect(isTrustedPaymentSenderEmail('alerts@hdfcbank.net')).toBe(true);
    expect(isTrustedPaymentSenderEmail('attacker@gmail.com')).toBe(false);
    expect(isTrustedPaymentSenderEmail('')).toBe(false);
  });

  it('requires valid 10-24 char bank UTR references', () => {
    expect(isValidBankUtrReference('434512987654')).toBe(true);
    expect(isValidBankUtrReference('UPI434512987654')).toBe(true);
    expect(isValidBankUtrReference('123456')).toBe(false);
    expect(isValidBankUtrReference(null)).toBe(false);
  });
});

describe('Master Admin Env-Only Credentials & Vault TOTP Step-Up', () => {
  it('fails closed when FFADMIN env credentials are missing (zero built-in secrets)', () => {
    delete process.env.FFADMIN_USERNAME;
    delete process.env.FFADMIN_PASSWORD;
    delete process.env.FFADMIN_PASSCODE;
    expect(verifyFfadminCredentials('Aryan Singh', 'Singh@@1122', '922915')).toBe(false);
  });

  it('verifies Base32 TOTP codes and HMAC step-up session tokens', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const now = Date.now();
    const validCode = generateTotpCode(secret, now);
    expect(verifyBase32TotpCode(secret, validCode, now)).toBe(true);
    expect(verifyBase32TotpCode(secret, '000000', now)).toBe(false);

    const stepupToken = createVaultMfaStepupToken('Aryan Singh');
    expect(verifyVaultMfaStepupToken(stepupToken, 'Aryan Singh')).toBe(true);
    expect(verifyVaultMfaStepupToken(stepupToken, 'SomeoneElse')).toBe(false);
  });
});

describe('Direct Registration & 6-Digit Forgot-Password OTP Guards', () => {
  it('rejects malformed registration payloads before calling auth backend', async () => {
    const req = new NextRequest('http://localhost:3001/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bad-email',
        password: '123',
        username: 'a',
        fullName: 'X',
      }),
    });
    const res = await registerPost(req);
    expect(res.status).toBe(400);
  });

  it('rejects invalid email for password reset 6-digit OTP without crashing', async () => {
    const req = new NextRequest('http://localhost:3001/api/v1/auth/password-reset/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    const res = await resetOtpPost(req);
    expect(res.status).toBe(400);
  });
});
