import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  authUser: {
    id: '550e8400-e29b-41d4-a716-446655440099',
    email: 'player@gmail.com',
    phone: '',
    last_sign_in_at: new Date().toISOString(),
    recovery_sent_at: null as string | null,
  } as {
    id: string;
    email?: string;
    phone?: string;
    last_sign_in_at?: string;
    recovery_sent_at?: string | null;
  } | null,
  claimsAmr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] as Array<{
    method?: string;
    timestamp?: number;
  }>,
  ownProfileFilterId: null as string | null,
  verifyOtpError: null as string | null,
  updatePhoneError: null as string | null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.authUser }, error: null }),
      getClaims: async () => ({ data: { claims: { amr: state.claimsAmr } }, error: null }),
      verifyOtp: async () => ({
        data: { user: state.verifyOtpError ? null : state.authUser },
        error: state.verifyOtpError ? { message: state.verifyOtpError } : null,
      }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: 'aal1', nextLevel: 'aal1' },
          error: null,
        }),
        listFactors: async () => ({ data: { all: [], totp: [] }, error: null }),
      },
    },
    from: () => ({
      select: () => ({
        eq: (col: string, val: string) => {
          if (col === 'id') state.ownProfileFilterId = val;
          return {
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
            maybeSingle: async () => ({ data: null, error: null }),
          };
        },
      }),
    }),
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleSupabaseClient: vi.fn(() => ({
    rpc: vi.fn(async () => ({ data: true, error: null })),
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { identity_verified_via: null, identity_verified_at: null },
            error: null,
          }),
        }),
      }),
      update: () => ({
        eq: async () => ({ error: null }),
      }),
    }),
    auth: {
      admin: {
        updateUserById: async () => ({
          data: null,
          error: state.updatePhoneError ? { message: state.updatePhoneError } : null,
        }),
      },
    },
  })),
}));

vi.mock('@/lib/freefire/freefire-api', () => ({
  sanitizeFreeFireUid: (raw: string | null) => (raw ?? '').replace(/\D/g, ''),
  normalizeFreeFireRegion: () => 'IND',
  isValidFreeFireUid: (uid: string) => /^[0-9]{6,15}$/.test(uid),
  lookupFreeFirePlayer: vi.fn(async () => ({
    found: false,
    uid: '2579249340',
    region: 'IND',
    nickname: null,
    level: null,
    likes: null,
    signature: null,
    guildName: null,
    banStatus: null,
    isBanned: false,
    source: 'unverified_syntax',
  })),
}));

vi.mock('@/lib/auth/ffadmin', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/ffadmin')>('@/lib/auth/ffadmin');
  return {
    ...actual,
    getFfadminSessionFromCookies: vi.fn(async () => ({
      valid: true,
      role: 'super_admin' as const,
      username: 'VaultOwner',
    })),
  };
});

import { GET as getFreeFirePlayer } from '@/app/api/v1/freefire/player/route';
import { POST as postVerifyLock } from '@/app/api/v1/profile/verify-lock/route';
import { POST as postAdminMfaVerify } from '@/app/api/v1/admin/mfa-verify/route';
import { POST as postOtpVerify } from '@/app/api/v1/auth/otp/verify/route';
import { POST as postWithdrawOtp } from '@/app/api/v1/wallet/withdraw-otp/route';
import { POST as postProfileContact } from '@/app/api/v1/profile/contact/route';
import { createVaultMfaStepupToken } from '@/lib/auth/totp';

describe('Security Audit & Hardening Regressions', () => {
  const origTotpSecret = process.env.FFADMIN_TOTP_SECRET;

  beforeEach(() => {
    state.authUser = {
      id: '550e8400-e29b-41d4-a716-446655440099',
      email: 'player@gmail.com',
      phone: '',
      last_sign_in_at: new Date().toISOString(),
      recovery_sent_at: null,
    };
    state.claimsAmr = [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }];
    state.ownProfileFilterId = null;
    state.verifyOtpError = null;
    state.updatePhoneError = null;
    process.env.FFADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
  });

  afterEach(() => {
    process.env.FFADMIN_TOTP_SECRET = origTotpSecret;
    vi.unstubAllEnvs();
  });

  it('requires authentication on /api/v1/freefire/player and scopes DB fallback to caller only', async () => {
    state.authUser = null;
    const unauthRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=2579249340')
    );
    expect(unauthRes.status).toBe(401);

    state.authUser = {
      id: '550e8400-e29b-41d4-a716-446655440099',
      email: 'player@gmail.com',
    };
    const authRes = await getFreeFirePlayer(
      new NextRequest('http://localhost/api/v1/freefire/player?uid=2579249340', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    );
    expect(authRes.status).toBe(200);
    expect(state.ownProfileFilterId).toBe('550e8400-e29b-41d4-a716-446655440099');
  });

  it('blocks plain password/OAuth sessions from calling /api/v1/profile/verify-lock without OTP proof', async () => {
    const blockedRes = await postVerifyLock(
      new NextRequest('http://localhost/api/v1/profile/verify-lock', { method: 'POST' })
    );
    expect(blockedRes.status).toBe(403);

    state.claimsAmr = [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }];
    const allowedRes = await postVerifyLock(
      new NextRequest('http://localhost/api/v1/profile/verify-lock', { method: 'POST' })
    );
    expect(allowedRes.status).toBe(200);
  });

  it('locks /api/v1/admin/mfa-verify after 5 wrong TOTP codes', async () => {
    const ipHeader = { 'x-real-ip': '198.51.100.77', 'Content-Type': 'application/json' };
    for (let i = 0; i < 4; i += 1) {
      const res = await postAdminMfaVerify(
        new NextRequest('http://localhost/api/v1/admin/mfa-verify', {
          method: 'POST',
          headers: ipHeader,
          body: JSON.stringify({ code: '000000' }),
        })
      );
      expect(res.status).toBe(401);
    }
    const fifth = await postAdminMfaVerify(
      new NextRequest('http://localhost/api/v1/admin/mfa-verify', {
        method: 'POST',
        headers: ipHeader,
        body: JSON.stringify({ code: '000000' }),
      })
    );
    expect(fifth.status).toBe(429);
    const json = await fifth.json();
    expect(json.blocked).toBe(true);
  });

  it('fails closed in totp.ts when production secrets are missing', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITEST', '');
    vi.stubEnv('FFADMIN_SESSION_SECRET', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    expect(() => createVaultMfaStepupToken('Admin')).toThrow(/must be set in production/i);
  });

  it('enforces per-phone rate limit on /api/v1/auth/otp/verify across rotating IPs', async () => {
    state.verifyOtpError = 'Invalid OTP';
    const targetPhone = '+919999888777';
    for (let i = 1; i <= 5; i += 1) {
      const res = await postOtpVerify(
        new NextRequest('http://localhost/api/v1/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-real-ip': `192.0.2.${i}` },
          body: JSON.stringify({ phone: targetPhone, token: '123456' }),
        })
      );
      expect(res.status).toBe(400);
    }
    const sixth = await postOtpVerify(
      new NextRequest('http://localhost/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '192.0.2.99' },
        body: JSON.stringify({ phone: targetPhone, token: '123456' }),
      })
    );
    expect(sixth.status).toBe(429);
  });

  it('rejects duplicate phone linkage with 409 before locking identity on /api/v1/wallet/withdraw-otp', async () => {
    state.updatePhoneError = 'Phone number already exists';
    const res = await postWithdrawOtp(
      new NextRequest('http://localhost/api/v1/wallet/withdraw-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.88' },
        body: JSON.stringify({ action: 'verify', channel: 'phone', phoneNumber: '9876543210', code: '123456' }),
      })
    );
    expect(res.status).toBe(409);
  });

  it('keeps signup email fixed on /api/v1/profile/contact for email-registered users', async () => {
    const res = await postProfileContact(
      new NextRequest('http://localhost/api/v1/profile/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'other@gmail.com', phone: '' }),
      })
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/permanently fixed/i);
  });
});
