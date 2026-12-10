import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkCloudflareD1RateLimit,
  getCloudflareEdgeConfig,
  uploadPublicImageToCloudflareR2,
} from '@/lib/cloudflare/edge-client';

const WORKER_ROOT = path.resolve(process.cwd(), 'workers/squadwar-edge');

describe('Cloudflare Worker + D1 + R2 configuration and edge bridge', () => {
  afterEach(() => {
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

  it('defines D1 tables for distributed rate limits, edge cache, and security events', () => {
    const schema = fs.readFileSync(path.join(WORKER_ROOT, 'd1/schema.sql'), 'utf8');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_rate_limits');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_cache');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS edge_security_events');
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
    await expect(
      uploadPublicImageToCloudflareR2({
        bucket: 'avatars',
        path: 'u1/pic.png',
        bytes: new Uint8Array([1, 2, 3]),
        mime: 'image/png',
      })
    ).resolves.toBeNull();
  });

  it('calls Worker D1 rate-limit and R2 media upload endpoints when configured', async () => {
    process.env.CLOUDFLARE_EDGE_WORKER_URL = 'https://squadwar-edge.example.workers.dev';
    process.env.CLOUDFLARE_EDGE_API_SECRET = 'edge-test-secret';

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ allowed: true, remaining: 9, retryAfterSeconds: 0, backend: 'cloudflare_d1' }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            key: 'tournament-banners/posters/match-1.webp',
            publicUrl: 'https://squadwar-edge.example.workers.dev/media/tournament-banners/posters/match-1.webp',
          }),
          { status: 201 }
        )
      );

    const rl = await checkCloudflareD1RateLimit('ip:127.0.0.1', 10, 60_000);
    expect(rl).toEqual({
      allowed: true,
      remaining: 9,
      retryAfterSeconds: 0,
      backend: 'cloudflare_d1',
    });

    const upload = await uploadPublicImageToCloudflareR2({
      bucket: 'tournament-banners',
      path: 'posters/match-1.webp',
      bytes: new Uint8Array([82, 73, 70, 70]),
      mime: 'image/webp',
    });
    expect(upload?.key).toBe('tournament-banners/posters/match-1.webp');
    expect(upload?.publicUrl).toContain('/media/tournament-banners/posters/match-1.webp');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
