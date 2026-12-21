/**
 * File: tests/unit/performance-optimizations.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Squad War Performance Optimizations.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, Fixed-email 6-digit OTP emails (SMTP/Resend), Distributed rate limiting & Cloudflare D1 tracking.
 * Additional Controls: L1 + Cloudflare D1 + Next.js ISR caching, MFA / AAL2 step-up enforcement, UPI QR top-up / withdrawal processing & proof flow.
 * Symbols: rateLimitMock, origEnv.
 * Dependencies: node:fs, node:path, vitest, next/server, @/lib/cloudflare/edge-client.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import {
  purgeCloudflareEdgeCache,
  readCloudflareEdgeCache,
  resetCloudflareL1CacheForTests,
  writeCloudflareEdgeCache,
} from '@/lib/cloudflare/edge-client';

const rateLimitMock = vi.fn(async () => ({
  allowed: true,
  remaining: 20,
  retryAfterSeconds: 0,
  backend: 'memory' as const,
}));

vi.mock('next-intl/middleware', () => ({
  default: () => () => NextResponse.next(),
}));

vi.mock('@/lib/utilities/rate-limit', () => ({
  checkSharedRateLimit: rateLimitMock,
}));

const origEnv = { ...process.env };

afterEach(() => {
  vi.restoreAllMocks();
  rateLimitMock.mockClear();
  resetCloudflareL1CacheForTests();
  process.env = { ...origEnv };
});

describe('Squad War Performance Optimizations', () => {
  it('keeps experimental.inlineCss disabled and removes framer-motion bloat', () => {
    const nextConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'next.config.ts'), 'utf8');
    const pkgJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    expect(nextConfigSrc).not.toMatch(/inlineCss\s*:\s*true/);
    expect(pkgJson.dependencies?.['framer-motion']).toBeUndefined();
  });

  it('skips blocking middleware rate-limit hops on reads & handler-limited mutations while protecting unguarded mutations', async () => {
    const { proxy } = await import('@/proxy');

    const skipPaths: Array<{ url: string; method: 'GET' | 'POST' }> = [
      { url: 'https://squad-war-wheat.vercel.app/api/v1/auth/session-summary', method: 'GET' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/wallet', method: 'GET' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/auth/register', method: 'POST' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/auth/password-reset/otp', method: 'POST' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/wallet', method: 'POST' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/wallet/topup', method: 'POST' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/registrations/quick-entry', method: 'POST' },
      { url: 'https://squad-war-wheat.vercel.app/api/v1/registrations/switch-seat', method: 'POST' },
    ];

    for (const item of skipPaths) {
      const res = await proxy(new NextRequest(item.url, { method: item.method }));
      expect(res.status).toBe(200);
    }
    expect(rateLimitMock).not.toHaveBeenCalled();

    await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/registrations', {
        method: 'POST',
      })
    );
    expect(rateLimitMock).toHaveBeenCalledTimes(1);

    await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/payments/email-verify', {
        method: 'POST',
      })
    );
    expect(rateLimitMock).toHaveBeenCalledTimes(2);
  });

  it('signs and verifies short-lived Free Fire UID tokens bound to user, UID, and region', async () => {
    const {
      signFreeFireVerificationToken,
      verifyFreeFireVerificationToken,
    } = await import('@/lib/utilities/token-security');

    const token = signFreeFireVerificationToken({
      userId: 'user-123',
      uid: '2579249340',
      region: 'ind',
      nickname: 'PRO_PLAYER',
      level: 72,
    });

    expect(
      verifyFreeFireVerificationToken(token, {
        userId: 'user-123',
        uid: '2579249340',
        region: 'IND',
      })
    ).toEqual({ nickname: 'PRO_PLAYER', level: 72 });

    expect(
      verifyFreeFireVerificationToken(token, {
        userId: 'user-other',
        uid: '2579249340',
        region: 'IND',
      })
    ).toBeNull();

    expect(
      verifyFreeFireVerificationToken(token, {
        userId: 'user-123',
        uid: '9999999999',
        region: 'IND',
      })
    ).toBeNull();
  });

  it('uses local getClaims() fast-path in getFastAuthUser before falling back to getUser()', async () => {
    const { getFastAuthUser } = await import('@/lib/supabase/auth-fast');
    const getUser = vi.fn(async () => ({ data: { user: { id: 'fallback-user' } } }));
    const getClaims = vi.fn(async () => ({
      data: {
        claims: {
          sub: 'jwt-fast-user',
          email: 'fast@squadwar.in',
          exp: Math.floor(Date.now() / 1000) + 600,
        },
      },
    }));

    const fastRes = await getFastAuthUser({ auth: { getClaims, getUser } } as never);
    expect(fastRes).toEqual({ id: 'jwt-fast-user', email: 'fast@squadwar.in', phone: undefined });
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(getUser).not.toHaveBeenCalled();

    const expiredClaims = vi.fn(async () => ({
      data: {
        claims: {
          sub: 'expired-user',
          exp: Math.floor(Date.now() / 1000) + 10,
        },
      },
    }));
    const fallbackRes = await getFastAuthUser({ auth: { getClaims: expiredClaims, getUser } } as never);
    expect(fallbackRes).toEqual({ id: 'fallback-user', email: undefined, phone: undefined });
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it('serves /en/tournaments/[slug] as ISR (revalidate = 60) with client-hydrated room access', () => {
    const slugPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/[locale]/tournaments/[slug]/page.tsx'),
      'utf8'
    );
    expect(slugPageSrc).toContain('export const revalidate = 60');
    expect(slugPageSrc).toContain('export const dynamicParams = true');
    expect(slugPageSrc).toContain('generateStaticParams');
    expect(slugPageSrc).not.toContain("dynamic = 'force-dynamic'");
    expect(slugPageSrc).toContain('setRequestLocale(locale)');
    expect(slugPageSrc).not.toContain('getAuthSessionContext');
  });

  it('caches /en/tournaments/[slug] publicly without dynamic nonce opt-out while keeping dashboard private', async () => {
    const { proxy } = await import('@/proxy');

    const slugRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/en/tournaments/bermuda-cup', {
        method: 'GET',
      })
    );
    expect(slugRes.status).toBe(200);
    expect(slugRes.headers.get('cache-control')).toContain('public');
    expect(slugRes.headers.get('cache-control')).toContain('s-maxage=60');
    expect(slugRes.headers.get('content-security-policy')).not.toContain('nonce-');

    const publicFeedRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/tournaments', {
        method: 'GET',
      })
    );
    expect(publicFeedRes.status).toBe(200);
    expect(publicFeedRes.headers.get('x-robots-tag')).toBe(
      'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    );
    expect(publicFeedRes.headers.get('x-ai-crawler-policy')).toBe('allow');
    expect(publicFeedRes.headers.get('content-security-policy')).not.toContain('nonce-');

    const privateApiRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/wallet', {
        method: 'GET',
      })
    );
    expect(privateApiRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('allows weekly_winners_v1, daily_leaderboard_v1_*, and public_tournaments_v1_48 in D1 edge cache & Worker', async () => {
    const workerModule = await import('../../workers/squadwar-edge/src/index');
    const worker = workerModule.default;

    const store = new Map<string, { category: string; value_json: string; expires_at: number }>();
    const mockDb = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => ({
          first: async <T,>() => {
            if (sql.includes('FROM edge_cache_entries')) {
              return (store.get(String(args[0])) as T | undefined) ?? null;
            }
            return null;
          },
          all: async () => ({ results: [] }),
          run: async () => {
            if (sql.includes('INSERT INTO edge_cache_entries')) {
              const [key, category, value_json, expires_at] = args as [string, string, string, number];
              store.set(key, { category, value_json, expires_at });
            } else if (sql.includes('DELETE FROM edge_cache_entries')) {
              if (sql.includes('WHERE key =')) {
                store.delete(String(args[0]));
              } else if (sql.includes('LIKE ?')) {
                const prefix = String(args[0]).replace(/%$/, '');
                for (const k of Array.from(store.keys())) {
                  if (k.startsWith(prefix)) store.delete(k);
                }
              }
            }
            return { success: true, meta: { changes: 1 } };
          },
        }),
      }),
      batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => {
        for (const s of stmts) await s.run();
        return [];
      },
    };

    const env = {
      EDGE_DB: mockDb,
      MEDIA_BUCKET: {},
      EDGE_API_SECRET: 'worker-secret-perf',
      SITE_URL: 'https://squad-war-wheat.vercel.app',
    } as never;
    const ctx = { waitUntil: vi.fn(), passThroughOnException: vi.fn() } as never;

    process.env.CLOUDFLARE_EDGE_WORKER_URL = 'https://squadwar-edge.example.workers.dev';
    process.env.CLOUDFLARE_EDGE_API_SECRET = 'worker-secret-perf';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = new Request(typeof input === 'string' ? input : input.toString(), init);
      return worker.fetch(req, env, ctx);
    });

    expect(
      await writeCloudflareEdgeCache('weekly_winners_v1_2026-12-19_50', { players: ['A'] }, 180, 'leaderboard')
    ).toBe(true);
    expect(
      await readCloudflareEdgeCache('weekly_winners_v1_2026-12-19_50', 'leaderboard')
    ).toEqual({ players: ['A'] });

    expect(
      await writeCloudflareEdgeCache('daily_leaderboard_v1_200', { players: ['B'] }, 300, 'leaderboard')
    ).toBe(true);
    expect(
      await writeCloudflareEdgeCache('public_tournaments_v1_48', { items: [], total: 0 }, 360, 'tournaments')
    ).toBe(true);
    expect(
      await writeCloudflareEdgeCache('private_user_secret', { secret: 1 }, 60, 'general')
    ).toBe(false);

    await purgeCloudflareEdgeCache({ prefixes: ['weekly_winners_v1_'] });
    expect(await readCloudflareEdgeCache('weekly_winners_v1_2026-12-19_50', 'leaderboard')).toBeNull();
  });

  it('deduplicates concurrent cold D1 edge-cache reads into a single Worker request', async () => {
    process.env.CLOUDFLARE_EDGE_WORKER_URL = 'https://squadwar-edge.example.workers.dev';
    process.env.CLOUDFLARE_EDGE_API_SECRET = 'worker-secret-perf';

    let workerFetchCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      workerFetchCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(JSON.stringify({ hit: true, value: { players: ['SOLO_KING'] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const results = await Promise.all([
      readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard'),
      readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard'),
      readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard'),
      readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard'),
    ]);

    expect(workerFetchCount).toBe(1);
    for (const r of results) {
      expect(r).toEqual({ players: ['SOLO_KING'] });
    }
  });

  it('reuses prefetched token transactions in getUserMatchHistory when complete to avoid duplicate DB queries', async () => {
    const { getUserMatchHistory } = await import('@/features/results/history');
    let tokenTxCalls = 0;

    const fakeClient = {
      from: (table: string) => {
        if (table === 'team_members') {
          return {
            select: () => ({
              eq: async () => ({ data: [{ team_id: 'team-1' }] }),
            }),
          };
        }
        if (table === 'registrations') {
          return {
            select: () => ({
              in: () => ({
                order: async () => ({
                  data: [
                    {
                      id: 'reg-1',
                      tournament_id: 'tr-1',
                      team_id: 'team-1',
                      status: 'approved',
                      payment_status: 'verified',
                      payment_amount: 20,
                      payment_reference: 'AR-TOKEN-ENTRY',
                      submitted_ff_ign: 'PLAYER',
                      submitted_ff_uid: '1234567890',
                      submitted_at: '2026-12-19T10:00:00.000Z',
                      rejection_reason: null,
                      teams: { team_name: 'Alpha' },
                      tournaments: {
                        title_en: 'Solo Cup',
                        title_hi: 'सोलो कप',
                        mode: 'solo',
                        game_mode: 'custom',
                        map: 'Bermuda',
                        start_at: '2026-12-19T12:00:00.000Z',
                        status: 'completed',
                      },
                    },
                  ],
                }),
              }),
            }),
          };
        }
        if (table === 'match_teams' || table === 'match_results') {
          return {
            select: () => ({
              in: () =>
                table === 'match_results'
                  ? { order: async () => ({ data: [] }) }
                  : Promise.resolve({ data: [] }),
            }),
          };
        }
        if (table === 'token_transactions') {
          tokenTxCalls += 1;
          return {
            select: () => ({
              eq: () => ({
                in: () => ({
                  order: async () => ({ data: [] }),
                }),
              }),
            }),
          };
        }
        return { select: () => ({ eq: async () => ({ data: [] }) }) };
      },
    } as never;

    const records = await getUserMatchHistory('user-1', {
      client: fakeClient,
      prefetchedTokenTxsComplete: true,
      prefetchedTokenTxs: [
        {
          id: 'tx-1',
          user_id: 'user-1',
          tx_type: 'win_reward_credited',
          token_currency: 'A',
          amount: 38,
          tournament_id: 'tr-1',
          match_id: null,
          registration_id: null,
          note: 'Winner',
          created_at: '2026-12-19T13:00:00.000Z',
        } as never,
      ],
    });

    expect(tokenTxCalls).toBe(0);
    expect(records).toHaveLength(1);
    expect(records[0]?.outcome).toBe('win');
    expect(records[0]?.prizeTokens).toBe(38);
  });

  it('skips GoTrue listFactors() HTTP roundtrip on standard AAL2 and non-MFA sensitive actions', async () => {
    const { checkSensitiveOperationAal2 } = await import('@/lib/auth/mfa');
    const listFactorsMock = vi.fn(async () => ({ data: { all: [], totp: [] }, error: null }));

    const makeClient = (currentLevel: 'aal1' | 'aal2', nextLevel: 'aal1' | 'aal2') =>
      ({
        auth: {
          mfa: {
            getAuthenticatorAssuranceLevel: async () => ({
              data: { currentLevel, nextLevel },
              error: null,
            }),
            listFactors: listFactorsMock,
          },
        },
        from: () => ({
          select: () => ({
            eq: async () => ({ data: [] }),
          }),
        }),
      }) as never;

    expect((await checkSensitiveOperationAal2(makeClient('aal2', 'aal2'), 'user-aal2')).allowed).toBe(true);
    expect((await checkSensitiveOperationAal2(makeClient('aal1', 'aal1'), 'user-plain')).allowed).toBe(true);
    expect(listFactorsMock).not.toHaveBeenCalled();
  });
});
