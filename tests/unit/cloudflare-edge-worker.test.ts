/**
 * File: tests/unit/cloudflare-edge-worker.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Cloudflare Worker + D1 + R2 configuration and edge bridge.
 * Controls Features: Distributed rate limiting & Cloudflare D1 tracking, L1 + Cloudflare D1 + Next.js ISR caching, Super-Admin & Staff-Admin RBAC access control.
 * Additional Controls: Rolling 7-day winners & daily IST leaderboard standings, Validated image upload & R2/Supabase media storage.
 * Symbols: WORKER_ROOT, createMockD1.
 * Endpoints: /api/v1/ffadmin/login.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkCloudflareD1RateLimit,
  deleteCloudflareTempSession,
  getCloudflareEdgeConfig,
  listCloudflareSecurityEvents,
  purgeCloudflareEdgeCache,
  readCloudflareEdgeCache,
  readCloudflareTempSession,
  recordCloudflareSecurityEvent,
  resetCloudflareL1CacheForTests,
  uploadPublicImageToCloudflareR2,
  writeCloudflareEdgeCache,
  writeCloudflareTempSession,
} from '@/lib/cloudflare/edge-client';

const WORKER_ROOT = path.resolve(process.cwd(), 'workers/squadwar-edge');

function createMockD1() {
  const rateLimits = new Map<string, { hit_count: number; reset_at: number }>();
  const cacheRows = new Map<string, { category: string; value_json: string; expires_at: number; updated_at: number }>();
  const tempSessions = new Map<string, { payload_json: string; expires_at: number; updated_at: number }>();
  const secEvents: Array<{
    id: number;
    event_type: string;
    path: string | null;
    country: string | null;
    ip_hash: string | null;
    actor_hash: string | null;
    details_json: string | null;
    created_at: number;
  }> = [];

  const execSql = (sql: string, args: unknown[]) => {
    const clean = sql.trim();
    if (clean.startsWith('INSERT INTO edge_rate_limits')) {
      const [key, nextReset, now] = args as [string, number, number];
      const existing = rateLimits.get(key);
      const next =
        !existing || existing.reset_at <= now
          ? { hit_count: 1, reset_at: nextReset }
          : { hit_count: existing.hit_count + 1, reset_at: existing.reset_at };
      rateLimits.set(key, next);
      return { firstRow: next, results: [next], changes: 1 };
    }
    if (clean.startsWith('INSERT INTO edge_cache')) {
      const [key, category, value_json, expires_at, updated_at] = args as [string, string, string, number, number];
      cacheRows.set(key, { category, value_json, expires_at, updated_at });
      return { firstRow: null, results: [], changes: 1 };
    }
    if (clean.startsWith('SELECT category, value_json, expires_at FROM edge_cache')) {
      const row = cacheRows.get(String(args[0])) ?? null;
      return { firstRow: row, results: row ? [row] : [], changes: 0 };
    }
    if (clean.startsWith('DELETE FROM edge_cache WHERE cache_key =')) {
      const existed = cacheRows.delete(String(args[0]));
      return { firstRow: null, results: [], changes: existed ? 1 : 0 };
    }
    if (clean.startsWith('DELETE FROM edge_cache WHERE category =')) {
      let changes = 0;
      for (const [k, v] of cacheRows.entries()) {
        if (v.category === String(args[0])) {
          cacheRows.delete(k);
          changes += 1;
        }
      }
      return { firstRow: null, results: [], changes };
    }
    if (clean.startsWith('DELETE FROM edge_cache WHERE cache_key LIKE')) {
      const prefix = String(args[0]).replace(/%$/, '');
      let changes = 0;
      for (const k of cacheRows.keys()) {
        if (k.startsWith(prefix)) {
          cacheRows.delete(k);
          changes += 1;
        }
      }
      return { firstRow: null, results: [], changes };
    }
    if (clean.startsWith('INSERT INTO edge_temp_sessions')) {
      const [key, payload_json, expires_at, updated_at] = args as [string, string, number, number];
      tempSessions.set(key, { payload_json, expires_at, updated_at });
      return { firstRow: null, results: [], changes: 1 };
    }
    if (clean.startsWith('SELECT payload_json, expires_at FROM edge_temp_sessions')) {
      const row = tempSessions.get(String(args[0])) ?? null;
      return { firstRow: row, results: row ? [row] : [], changes: 0 };
    }
    if (clean.startsWith('DELETE FROM edge_temp_sessions WHERE session_key =')) {
      const existed = tempSessions.delete(String(args[0]));
      return { firstRow: null, results: [], changes: existed ? 1 : 0 };
    }
    if (clean.startsWith('INSERT INTO edge_security_events')) {
      const [event_type, evPath, country, ip_hash, actor_hash, details_json, created_at] = args as [
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
      ];
      secEvents.push({
        id: secEvents.length + 1,
        event_type,
        path: evPath,
        country,
        ip_hash,
        actor_hash,
        details_json,
        created_at,
      });
      return { firstRow: null, results: [], changes: 1 };
    }
    if (clean.startsWith('SELECT id, event_type')) {
      const limit = Number(args[0] ?? 40);
      const sliced = [...secEvents].sort((a, b) => b.created_at - a.created_at).slice(0, limit);
      return { firstRow: sliced[0] ?? null, results: sliced, changes: 0 };
    }
    return { firstRow: null, results: [], changes: 0 };
  };

  return {
    prepare(sql: string) {
      let boundArgs: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          boundArgs = args;
          return stmt;
        },
        async first<T>() {
          return execSql(sql, boundArgs).firstRow as T | null;
        },
        async all() {
          const out = execSql(sql, boundArgs);
          return { results: out.results, success: true, meta: { changes: out.changes } };
        },
        async run() {
          const out = execSql(sql, boundArgs);
          return { success: true, meta: { changes: out.changes } };
        },
      };
      return stmt;
    },
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      const results = [];
      for (const s of statements) {
        results.push(await s.run());
      }
      return results;
    },
  };
}

describe('Cloudflare Worker + D1 + R2 configuration and edge bridge', () => {
  afterEach(() => {
    resetCloudflareL1CacheForTests();
    delete process.env.CLOUDFLARE_EDGE_WORKER_URL;
    delete process.env.CLOUDFLARE_EDGE_API_SECRET;
    delete process.env.CLOUDFLARE_R2_PUBLIC_URL;
    vi.restoreAllMocks();
  });

  it('defines wrangler.jsonc with D1, R2, observability logs/traces, and 5-min cron triggers', () => {
    const raw = fs.readFileSync(path.join(WORKER_ROOT, 'wrangler.jsonc'), 'utf8');
    const cfg = JSON.parse(raw) as {
      name: string;
      observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
      d1_databases?: Array<{ binding: string; database_name: string }>;
      r2_buckets?: Array<{ binding: string; bucket_name: string }>;
      triggers?: { crons?: string[] };
      secrets?: { required?: string[] };
    };

    expect(cfg.name).toBe('squadwar-edge');
    expect(cfg.observability?.enabled).toBe(true);
    expect(cfg.observability?.traces?.enabled).toBe(true);
    expect(cfg.d1_databases?.[0]?.binding).toBe('EDGE_DB');
    expect(cfg.r2_buckets?.[0]?.binding).toBe('MEDIA_BUCKET');
    expect(cfg.triggers?.crons).toContain('*/5 * * * *');
    expect(cfg.secrets?.required).toEqual(expect.arrayContaining(['EDGE_API_SECRET', 'CRON_SECRET']));
  });

  it('defines D1 tables for distributed rate limits, edge cache, security events, and temp sessions', () => {
    const schema = fs.readFileSync(path.join(WORKER_ROOT, 'd1/schema.sql'), 'utf8');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_rate_limits');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_cache');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_security_events');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_temp_sessions');
  });

  it('sanitizes R2 object keys against traversal and private bucket exposure', async () => {
    const { sanitizeMediaKey } = await import('../../workers/squadwar-edge/src/media-key');
    expect(sanitizeMediaKey('tournament-banners/banners/hero.webp')).toBe('tournament-banners/banners/hero.webp');
    expect(sanitizeMediaKey('/avatars/user-1/avatar.png')).toBe('avatars/user-1/avatar.png');
    expect(sanitizeMediaKey('payment-proofs/user-1/receipt.png')).toBeNull();
    expect(sanitizeMediaKey('tournament-banners/../../secret.png')).toBeNull();
    expect(sanitizeMediaKey('avatars/payload.html')).toBeNull();
  });

  it('returns null gracefully when Cloudflare edge env vars are unset', async () => {
    expect(getCloudflareEdgeConfig().configured).toBe(false);
    await expect(checkCloudflareD1RateLimit('rl:test', 10, 60_000)).resolves.toBeNull();
    await expect(readCloudflareEdgeCache('daily_leaderboard_v1')).resolves.toBeNull();
    await expect(listCloudflareSecurityEvents()).resolves.toEqual([]);
    await expect(readCloudflareTempSession('turnstile:test')).resolves.toBeNull();
    await expect(
      uploadPublicImageToCloudflareR2({
        bucket: 'avatars',
        path: 'u1/pic.png',
        bytes: new Uint8Array([1, 2, 3]),
        mime: 'image/png',
      })
    ).resolves.toBeNull();
  });

  it('runs D1 rate limits, category cache, controlled purge, security events & temp sessions inside Worker handler', async () => {
    const workerModule = await import('../../workers/squadwar-edge/src/index');
    const worker = workerModule.default;
    const mockDb = createMockD1();
    const env = {
      EDGE_DB: mockDb,
      MEDIA_BUCKET: {},
      EDGE_API_SECRET: 'worker-secret-xyz',
      CRON_SECRET: 'cron-secret',
      SITE_URL: 'https://squad-war-wheat.vercel.app',
    } as never;
    const waitUntilPromises: Array<Promise<unknown>> = [];
    const ctx = {
      waitUntil: vi.fn((p: Promise<unknown>) => {
        waitUntilPromises.push(p);
      }),
      passThroughOnException: vi.fn(),
    } as never;

    process.env.CLOUDFLARE_EDGE_WORKER_URL = 'https://squadwar-edge.example.workers.dev';
    process.env.CLOUDFLARE_EDGE_API_SECRET = 'worker-secret-xyz';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const req = new Request(typeof input === 'string' ? input : input.toString(), init);
      return worker.fetch(req, env, ctx);
    });

    // 1. D1 Rate Limit
    const rl = await checkCloudflareD1RateLimit('ip_127_0_0_1', 2, 60_000);
    expect(rl).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0, backend: 'cloudflare_d1' });

    // 2. D1 Leaderboard + Website Settings Cache & Controlled Purge
    expect(await writeCloudflareEdgeCache('daily_leaderboard_v1', { players: ['P1'] }, 300, 'leaderboard')).toBe(true);
    expect(await readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard')).toEqual({ players: ['P1'] });
    expect(await purgeCloudflareEdgeCache({ categories: ['leaderboard'] })).toBe(true);
    expect(await readCloudflareEdgeCache('daily_leaderboard_v1', 'leaderboard')).toBeNull();

    // 2b. Verify GET /api/edge/cache requires x-edge-secret and rejects arbitrary unallowlisted namespaces
    const unauthCacheRes = await worker.fetch(
      new Request('https://squadwar-edge.example.workers.dev/api/edge/cache?key=daily_leaderboard_v1'),
      env,
      ctx
    );
    expect(unauthCacheRes.status).toBe(401);

    const badNamespaceRes = await worker.fetch(
      new Request('https://squadwar-edge.example.workers.dev/api/edge/cache?key=private_secret_dump', {
        headers: { 'x-edge-secret': 'worker-secret-xyz' },
      }),
      env,
      ctx
    );
    expect(badNamespaceRes.status).toBe(403);

    await writeCloudflareEdgeCache('daily_leaderboard_v1', { players: ['P2'] }, 300, 'leaderboard');
    const publicReadOk = await worker.fetch(
      new Request('https://squadwar-edge.example.workers.dev/api/edge/public-cache?key=daily_leaderboard_v1'),
      env,
      ctx
    );
    expect(publicReadOk.status).toBe(200);
    const publicReadBad = await worker.fetch(
      new Request('https://squadwar-edge.example.workers.dev/api/edge/public-cache?key=tournament_detail_secret'),
      env,
      ctx
    );
    expect(publicReadBad.status).toBe(403);

    // 2c. Verify chunked R2 uploads exceeding 8 MB are blocked cleanly even without Content-Length
    const hugeChunkedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(5 * 1024 * 1024));
        controller.enqueue(new Uint8Array(4 * 1024 * 1024));
        controller.close();
      },
    });
    const oversizedUploadRes = await worker.fetch(
      new Request('https://squadwar-edge.example.workers.dev/api/edge/media/avatars/u1/huge.png', {
        method: 'PUT',
        headers: {
          'Content-Type': 'image/png',
          'x-edge-secret': 'worker-secret-xyz',
        },
        body: hugeChunkedStream,
        duplex: 'half',
      } as RequestInit),
      env,
      ctx
    );
    expect(oversizedUploadRes.status).toBe(413);

    // 3. D1 Temporary Session Data
    expect(await writeCloudflareTempSession('turnstile:dev_1', { trusted: true }, 120)).toBe(true);
    expect(await readCloudflareTempSession('turnstile:dev_1')).toEqual({ trusted: true });
    expect(await deleteCloudflareTempSession('turnstile:dev_1')).toBe(true);
    expect(await readCloudflareTempSession('turnstile:dev_1')).toBeNull();

    // 4. D1 Security Events
    expect(
      await recordCloudflareSecurityEvent({
        eventType: 'ffadmin_login_failed',
        path: '/api/v1/ffadmin/login',
        country: 'IN',
        ipHash: 'hash_abc',
      })
    ).toBe(true);
    const events = await listCloudflareSecurityEvents(10);
    expect(events.length).toBe(1);
    expect(events[0]?.event_type).toBe('ffadmin_login_failed');

    // 5. Verify throttled D1 rate limits log a proper 64-char keyed SHA-256 ip_hash
    await checkCloudflareD1RateLimit('ip_127_0_0_1', 2, 60_000); // hit 2 (allowed)
    const throttled = await checkCloudflareD1RateLimit('ip_127_0_0_1', 2, 60_000); // hit 3 (blocked)
    expect(throttled?.allowed).toBe(false);
    await Promise.all(waitUntilPromises);
    const eventsAfterBlock = await listCloudflareSecurityEvents(10);
    const blockEvent = eventsAfterBlock.find((ev) => ev.event_type === 'rate_limit_blocked');
    expect(blockEvent).toBeDefined();
    expect(blockEvent?.ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
