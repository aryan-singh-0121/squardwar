/**
 * File: tests/unit/security-audit-hardening.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Security Audit & Hardening Regressions.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Symbols: state.
 * Dependencies: node:crypto, vitest, next/server, @/lib/security/csp, @/proxy (+6 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import crypto from 'node:crypto';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { buildStrictStaticAssetCsp } from '@/lib/security/csp';

vi.mock('next-intl/middleware', async () => {
  const { NextResponse } = await import('next/server');
  return {
    default: () => () => NextResponse.next(),
  };
});

import { proxy } from '@/proxy';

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
  isValidFreeFireUid: (uid: string) => /^[0-9]{8,15}$/.test(uid),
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
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { POST as postOtpVerify } from '@/app/api/v1/auth/otp/verify/route';
import { POST as postWithdrawOtp } from '@/app/api/v1/wallet/withdraw-otp/route';
import { POST as postProfileContact } from '@/app/api/v1/profile/contact/route';

describe('Security Audit & Hardening Regressions', () => {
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
  });

  afterEach(() => {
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

  it('allows Vault Admin sessions to access payouts directly without Vault TOTP step-up', async () => {
    const ctx = await getAuthorizedAdminContext('manage_wallet_payouts');
    expect(ctx.authorized).toBe(true);
    expect(ctx.mfaRequired).toBe(false);
    expect(ctx.ffadminUsername).toBe('VaultOwner');
  });

  it('disables phone SMS OTP verification and withdrawal OTP endpoints with 410 Gone', async () => {
    const phoneOtpRes = await postOtpVerify();
    expect(phoneOtpRes.status).toBe(410);
    expect((await phoneOtpRes.json()).code).toBe('PHONE_OTP_REMOVED');

    const withdrawOtpRes = await postWithdrawOtp();
    expect(withdrawOtpRes.status).toBe(410);
    expect((await withdrawOtpRes.json()).code).toBe('WITHDRAW_OTP_REMOVED');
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

  it('enforces Vault TOTP step-up when ADMIN_ENFORCE_VAULT_TOTP=true and binds sessions to User-Agent + revocation', async () => {
    vi.stubEnv('ADMIN_ENFORCE_VAULT_TOTP', 'true');
    vi.stubEnv('FFADMIN_TOTP_SECRET', 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');

    const denied = await getAuthorizedAdminContext('manage_wallet_payouts');
    expect(denied.authorized).toBe(false);
    expect(denied.mfaRequired).toBe(true);

    const step = BigInt(Math.floor(Date.now() / 1000 / 30));
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(step);
    const hmac = crypto.createHmac('sha1', Buffer.from('12345678901234567890', 'ascii')).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const validTotp = String(
      (((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)) %
        1_000_000
    ).padStart(6, '0');

    const allowed = await getAuthorizedAdminContext('manage_wallet_payouts', { inlineTotpCode: validTotp });
    expect(allowed.authorized).toBe(true);
    expect(allowed.mfaRequired).toBe(false);

    const ff = await import('@/lib/auth/ffadmin');
    const token = ff.createFfadminSessionToken('VaultOwner', {
      role: 'super_admin',
      userAgent: 'Mozilla/5.0 SquadWarBrowser',
    });
    expect(ff.verifyFfadminSessionToken(token, { userAgent: 'Mozilla/5.0 SquadWarBrowser' }).valid).toBe(true);
    expect(ff.verifyFfadminSessionToken(token, { userAgent: 'AttackerBot/9.9' }).valid).toBe(false);
    expect(ff.verifyFfadminSessionToken(token, { userAgent: null }).valid).toBe(false);

    await ff.revokeFfadminSession(token);
    expect(ff.verifyFfadminSessionToken(token, { userAgent: 'Mozilla/5.0 SquadWarBrowser' }).valid).toBe(false);
  });

  it('serves strict unsafe-inline-free static asset CSP and isolates public vs authenticated proxy cache headers', async () => {
    const strictCsp = buildStrictStaticAssetCsp();
    expect(strictCsp).not.toContain('unsafe-inline');
    expect(strictCsp).toContain("script-src 'self'");

    const anonRes = await proxy(new NextRequest('http://localhost/en', { method: 'GET' }));
    expect(anonRes.headers.get('cache-control')).toContain('public');
    expect(anonRes.headers.get('cache-control')).toContain('s-maxage=60');
    expect(anonRes.headers.get('set-cookie')).toBeNull();

    const authReq = new NextRequest('http://localhost/en', {
      method: 'GET',
      headers: { cookie: 'sb-test-auth-token=fake-jwt' },
    });
    const authRes = await proxy(authReq);
    expect(authRes.headers.get('cache-control')).toContain('private');
    expect(authRes.headers.get('cache-control')).toContain('no-cache');
  });
});
