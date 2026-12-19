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

  it('skips blocking middleware rate-limit hops on session-summary & GET reads while protecting mutations', async () => {
    const { proxy } = await import('@/proxy');

    const sessionRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/auth/session-summary', {
        method: 'GET',
      })
    );
    expect(sessionRes.status).toBe(200);
    expect(rateLimitMock).not.toHaveBeenCalled();

    const walletGetRes = await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/wallet', {
        method: 'GET',
      })
    );
    expect(walletGetRes.status).toBe(200);
    expect(rateLimitMock).not.toHaveBeenCalled();

    await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/auth/register', {
        method: 'POST',
      })
    );
    expect(rateLimitMock).toHaveBeenCalledTimes(1);

    await proxy(
      new NextRequest('https://squad-war-wheat.vercel.app/api/v1/wallet', {
        method: 'POST',
      })
    );
    expect(rateLimitMock).toHaveBeenCalledTimes(2);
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
});
