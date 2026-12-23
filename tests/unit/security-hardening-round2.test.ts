/**
 * File: tests/unit/security-hardening-round2.test.ts
 * Kya Kam Hai (Job): Regression security test suite verifying Round-2 defense-in-depth hardening without functional changes.
 * Controls Features: Passcode verification isolation, Admin JTI hashing, SSRF private/IPv6 blocking, IP header precedence, Turnstile admin isolation, Paid registration RPC guard.
 * Runtime Scope: Vitest Server/Edge Runtime | Squad War Platform.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashAdminSessionJti } from '@/lib/auth/ffadmin';
import { resolveEdgeClientIp } from '@/lib/security/cloudflare';
import { isValidResultEditPasscode } from '@/lib/tournaments/result-declaration';
import { isValidHttpsPushEndpoint } from '@/lib/utilities/upload-security';

const regMockState = vi.hoisted(() => ({
  userId: '550e8400-e29b-41d4-a716-446655440200',
  entryFee: 20,
  paused: false,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: regMockState.userId } },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'tournaments') {
              return {
                data: {
                  id: '550e8400-e29b-41d4-a716-446655440201',
                  status: 'registration_open',
                  start_at: new Date(Date.now() + 3600_000).toISOString(),
                  registration_end: new Date(Date.now() + 1800_000).toISOString(),
                  entry_fee: regMockState.entryFee,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      regMockState.rpcCalls.push({ fn, args });
      return {
        data: {
          id: '550e8400-e29b-41d4-a716-446655440202',
          tournament_id: args.p_tournament_id,
          team_id: args.p_team_id,
          status: 'pending',
        },
        error: null,
      };
    },
  })),
}));

vi.mock('@/features/admin/user-controls', () => ({
  getUserAdminControl: vi.fn(async () => ({
    user_id: regMockState.userId,
    is_paused: regMockState.paused,
    withdraw_paused: false,
    is_frozen: false,
    freeze_reason: regMockState.paused ? 'Paused by admin' : null,
  })),
}));

vi.mock('@/lib/cache/tags', async () => {
  const actual = await vi.importActual<typeof import('@/lib/cache/tags')>('@/lib/cache/tags');
  return {
    ...actual,
    revalidatePublicTag: vi.fn(),
  };
});

vi.mock('next-intl/middleware', async () => {
  const { NextResponse } = await import('next/server');
  return {
    default: () => () => NextResponse.next(),
  };
});

import { proxy } from '@/proxy';
import { POST as postTeamRegistration } from '@/app/api/v1/registrations/route';

describe('Round-2 Security Hardening Regressions', () => {
  beforeEach(() => {
    regMockState.entryFee = 20;
    regMockState.paused = false;
    regMockState.rpcCalls = [];
    vi.unstubAllEnvs();
  });

  it('hashes admin session JTIs with SHA-256 instead of storing raw JTI tokens', () => {
    const rawJti = 'a8b9c0d1-1111-4222-8333-444455556666';
    const hashed = hashAdminSessionJti(rawJti);
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain(rawJti);
    expect(hashAdminSessionJti(rawJti)).toBe(hashed);
  });

  it('supports env override + constant-time edit passcode validation without leaking 922915 in client components', () => {
    expect(isValidResultEditPasscode('922915')).toBe(true);
    expect(isValidResultEditPasscode('000000')).toBe(false);

    vi.stubEnv('ADMIN_RESULT_EDIT_PASSCODE', '774411');
    expect(isValidResultEditPasscode('774411')).toBe(true);
    expect(isValidResultEditPasscode('922915')).toBe(false);

    const inspectSrc = readFileSync(
      resolve(process.cwd(), 'src/components/admin/tournament-inspect-console.tsx'),
      'utf8'
    );
    const declareSrc = readFileSync(
      resolve(process.cwd(), 'src/components/admin/declare-winners-panel.tsx'),
      'utf8'
    );
    const winnersRouteSrc = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/admin/matches/winners/route.ts'),
      'utf8'
    );

    expect(inspectSrc).not.toContain('isValidResultEditPasscode');
    expect(declareSrc).not.toContain('isValidResultEditPasscode');
    expect(inspectSrc).not.toContain('Enter passcode 922915');
    expect(inspectSrc).not.toContain('Already assigned — enter passcode 922915');
    expect(declareSrc).not.toContain('Passcode 922915');
    expect(declareSrc).not.toContain('Enter admin passcode 922915');
    expect(winnersRouteSrc).not.toContain('Enter passcode 922915 to edit');
    expect(winnersRouteSrc).toContain("action === 'verify_edit_passcode'");
  });

  it('blocks private RFC1918 172.16/12, CGNAT 100.64/10, 0.0.0.0, and private/loopback IPv6 push endpoints', () => {
    expect(isValidHttpsPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123')).toBe(true);
    expect(isValidHttpsPushEndpoint('https://172.16.0.10/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://172.31.255.254/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://100.64.0.1/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://0.0.0.0/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://[::1]/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://[fe80::1]/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://[::ffff:127.0.0.1]/webhook')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://metadata.localhost/latest')).toBe(false);
    expect(isValidHttpsPushEndpoint('https://user:pass@fcm.googleapis.com/push')).toBe(false);
  });

  it('prefers rightmost x-forwarded-for over spoofable x-real-ip when Cloudflare secret is not matched', () => {
    vi.stubEnv('CLOUDFLARE_ORIGIN_SECRET', '');
    const headers = new Headers({
      'x-real-ip': '198.51.100.99',
      'x-forwarded-for': '10.0.0.1, 203.0.113.55',
    });
    expect(resolveEdgeClientIp(headers)).toBe('203.0.113.55');

    const realIpOnlyHeaders = new Headers({
      'cf-connecting-ip': 'malicious-payload',
      'x-real-ip': '198.51.100.7',
    });
    expect(resolveEdgeClientIp(realIpOnlyHeaders)).toBe('198.51.100.7');
  });

  it('does not reuse player Turnstile device cookies on ffadmin or staff-admin login routes', () => {
    const ffLoginSrc = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/ffadmin/login/route.ts'),
      'utf8'
    );
    const staffLoginSrc = readFileSync(
      resolve(process.cwd(), 'src/app/api/v1/staff-admin/login/route.ts'),
      'utf8'
    );
    expect(ffLoginSrc).not.toContain('trustedDevice ? true');
    expect(staffLoginSrc).not.toContain('trustedDevice ? true');
  });

  it('rejects paid tournament registration via /api/v1/registrations with TOKEN_ENTRY_REQUIRED while keeping free tournaments intact', async () => {
    regMockState.entryFee = 20;
    const paidRes = await postTeamRegistration(
      new NextRequest('http://localhost/api/v1/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: '550e8400-e29b-41d4-a716-446655440201',
          teamId: '550e8400-e29b-41d4-a716-446655440203',
        }),
      })
    );
    expect(paidRes.status).toBe(400);
    expect((await paidRes.json()).code).toBe('TOKEN_ENTRY_REQUIRED');
    expect(regMockState.rpcCalls.length).toBe(0);

    regMockState.entryFee = 0;
    const freeRes = await postTeamRegistration(
      new NextRequest('http://localhost/api/v1/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: '550e8400-e29b-41d4-a716-446655440201',
          teamId: '550e8400-e29b-41d4-a716-446655440203',
        }),
      })
    );
    expect(freeRes.status).toBe(201);
    expect(regMockState.rpcCalls.length).toBe(1);
  });

  it('rate-limits mutating /api/v1/admin/* API calls cleanly in proxy without blocking reads', async () => {
    const testIp = '203.0.113.189';
    const readRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/admin/tokens', {
        method: 'GET',
        headers: { 'x-real-ip': testIp },
      })
    );
    expect(readRes.status).not.toBe(429);

    let lastStatus = 200;
    let remainingHeader: string | null = null;
    for (let i = 0; i < 91; i += 1) {
      const res = await proxy(
        new NextRequest('https://squad-war-wheat.vercel.app/api/v1/admin/tokens', {
          method: 'POST',
          headers: { 'x-real-ip': testIp },
        })
      );
      lastStatus = res.status;
      remainingHeader = res.headers.get('X-RateLimit-Remaining');
    }
    expect(lastStatus).toBe(429);
    expect(remainingHeader).toBe('0');
  });
});
