/**
 * File: src/lib/cloudflare/edge-client.ts
 * Kya Kam Hai (Job): Infrastructure library (cloudflare/edge-client) shared across middleware, APIs & SSR.
 * Controls Features: L1 + Cloudflare D1 + Next.js ISR caching, Rolling 7-day winners & daily IST leaderboard standings.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: CloudflareCacheCategory, CloudflareEdgeConfig, CloudflareSecurityEventItem, getCloudflareEdgeConfig, checkCloudflareD1RateLimit, uploadPublicImageToCloudflareR2 (+9 more).
 * Dependencies: @/lib/utilities/after-task.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { scheduleBackgroundTask } from '@/lib/utilities/after-task';

/**
 * Next.js server-side bridge to the Squad War Cloudflare Worker (D1 + R2 + Edge Cache).
 * Never imports into browser bundles — uses server secrets (`CLOUDFLARE_EDGE_API_SECRET`).
 */

export type CloudflareCacheCategory =
  | 'tournaments'
  | 'leaderboard'
  | 'settings'
  | 'api'
  | 'general';

export interface CloudflareEdgeConfig {
  workerUrl: string;
  apiSecret: string;
  r2PublicUrl: string;
  configured: boolean;
  r2Configured: boolean;
}

export interface CloudflareSecurityEventItem {
  id: number;
  event_type: string;
  path: string | null;
  country: string | null;
  ip_hash: string | null;
  actor_hash: string | null;
  details_json: string | null;
  created_at: number;
}

export function getCloudflareEdgeConfig(): CloudflareEdgeConfig {
  const workerUrl = process.env.CLOUDFLARE_EDGE_WORKER_URL?.trim().replace(/\/+$/, '') ?? '';
  const apiSecret = process.env.CLOUDFLARE_EDGE_API_SECRET?.trim() ?? '';
  const r2PublicUrl = process.env.CLOUDFLARE_R2_PUBLIC_URL?.trim().replace(/\/+$/, '') ?? '';
  const configured = Boolean(workerUrl && apiSecret);
  return {
    workerUrl,
    apiSecret,
    r2PublicUrl: r2PublicUrl || (workerUrl ? `${workerUrl}/media` : ''),
    configured,
    r2Configured: configured,
  };
}

export async function checkCloudflareD1RateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend: 'cloudflare_d1';
} | null> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return null;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/rate-limit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-secret': cfg.apiSecret,
      },
      body: JSON.stringify({ key, maxRequests, windowMs }),
      signal: AbortSignal.timeout(700),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      allowed?: boolean;
      remaining?: number;
      retryAfterSeconds?: number;
    };
    if (typeof data.allowed !== 'boolean') return null;

    return {
      allowed: data.allowed,
      remaining: Number(data.remaining ?? 0),
      retryAfterSeconds: Number(data.retryAfterSeconds ?? 0),
      backend: 'cloudflare_d1',
    };
  } catch {
    return null;
  }
}

export async function uploadPublicImageToCloudflareR2({
  bucket,
  path,
  bytes,
  mime,
}: {
  bucket: string;
  path: string;
  bytes: Uint8Array;
  mime: string;
}): Promise<{ key: string; publicUrl: string } | null> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.r2Configured) return null;

  const cleanBucket = bucket.replace(/^\/+|\/+$/g, '');
  const cleanPath = path.replace(/^\/+|\/+$/g, '');
  const fullKey = `${cleanBucket}/${cleanPath}`;

  try {
    const bodyBlob = new Blob([Uint8Array.from(bytes)], { type: mime });
    const res = await fetch(`${cfg.workerUrl}/api/edge/media/${fullKey}`, {
      method: 'PUT',
      headers: {
        'Content-Type': mime,
        'x-edge-secret': cfg.apiSecret,
      },
      body: bodyBlob,
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; key?: string; publicUrl?: string };
    if (!data.ok) return null;

    const publicUrl = cfg.r2PublicUrl
      ? `${cfg.r2PublicUrl}/${fullKey}`
      : data.publicUrl ?? `${cfg.workerUrl}/media/${fullKey}`;

    return { key: fullKey, publicUrl };
  } catch {
    return null;
  }
}

const L1_DEFAULT_FRESH_MS = 30_000;
const L1_STALE_FALLBACK_MS = 10 * 60_000;
const L1_MAX_ENTRIES = 128;

interface L1CacheEntry {
  value: unknown;
  category: CloudflareCacheCategory;
  freshUntil: number;
  staleUntil: number;
}

const cloudflareL1Cache = new Map<string, L1CacheEntry>();
const inflightReads = new Map<string, Promise<unknown | null>>();
const revalidatingKeys = new Set<string>();

function setL1CacheEntry(
  key: string,
  value: unknown,
  category: CloudflareCacheCategory,
  ttlSeconds: number
) {
  const now = Date.now();
  const safeTtlMs = Math.max(1, ttlSeconds) * 1000;
  if (cloudflareL1Cache.size >= L1_MAX_ENTRIES && !cloudflareL1Cache.has(key)) {
    const oldestKey = cloudflareL1Cache.keys().next().value;
    if (oldestKey) {
      cloudflareL1Cache.delete(oldestKey);
    }
  }
  cloudflareL1Cache.set(key, {
    value,
    category,
    freshUntil: now + Math.min(L1_DEFAULT_FRESH_MS, safeTtlMs),
    staleUntil: now + Math.min(L1_STALE_FALLBACK_MS, Math.max(L1_DEFAULT_FRESH_MS, safeTtlMs * 2)),
  });
}

function evictL1CacheEntries(params: {
  keys?: string[];
  prefixes?: string[];
  categories?: CloudflareCacheCategory[];
}) {
  for (const k of params.keys ?? []) {
    cloudflareL1Cache.delete(k);
  }
  const prefixes = params.prefixes ?? [];
  const categories = params.categories ?? [];
  if (prefixes.length === 0 && categories.length === 0) return;

  for (const [k, entry] of cloudflareL1Cache.entries()) {
    if (
      prefixes.some((prefix) => k.startsWith(prefix)) ||
      categories.includes(entry.category)
    ) {
      cloudflareL1Cache.delete(k);
    }
  }
}

export function resetCloudflareL1CacheForTests(): void {
  cloudflareL1Cache.clear();
  inflightReads.clear();
  revalidatingKeys.clear();
}

const PUBLIC_CACHE_SUMMARY_KEYS = new Set([
  'public_tournaments_v1',
  'public_tournaments_v1_48',
  'public_tournament_snapshot_v1',
  'public_platform_telemetry_v1',
  'daily_leaderboard_v1',
  'global_leaderboards_v1',
  'public_site_settings_v1',
]);
const TOURNAMENT_DETAIL_CACHE_RE = /^tournament_detail_[a-z0-9-]{1,120}$/;
const DAILY_LEADERBOARD_DYNAMIC_KEY_RE = /^daily_leaderboard_v1_(?:50|100|200)$/;
const WEEKLY_WINNERS_KEY_RE = /^weekly_winners_v1_\d{4}-\d{2}-\d{2}_(?:50|100|200)$/;
const FF_UID_LOOKUP_CACHE_KEY_RE = /^ff_uid_lookup_v1_[a-zA-Z0-9_-]{3,40}$/;

function isAllowedPublicCacheKey(key: string): boolean {
  return (
    PUBLIC_CACHE_SUMMARY_KEYS.has(key) ||
    TOURNAMENT_DETAIL_CACHE_RE.test(key) ||
    DAILY_LEADERBOARD_DYNAMIC_KEY_RE.test(key) ||
    WEEKLY_WINNERS_KEY_RE.test(key) ||
    FF_UID_LOOKUP_CACHE_KEY_RE.test(key)
  );
}

async function fetchEdgeCacheFromWorker<T>(
  key: string,
  category: CloudflareCacheCategory,
  cfg: CloudflareEdgeConfig,
  staleFallback: L1CacheEntry | undefined,
  now: number
): Promise<T | null> {
  const existingInflight = inflightReads.get(key) as Promise<T | null> | undefined;
  if (existingInflight) {
    return existingInflight;
  }

  const reqPromise = (async (): Promise<T | null> => {
    try {
      const res = await fetch(`${cfg.workerUrl}/api/edge/cache?key=${encodeURIComponent(key)}`, {
        headers: {
          'x-edge-secret': cfg.apiSecret,
        },
        signal: AbortSignal.timeout(320),
      });
      if (!res.ok) {
        return staleFallback && staleFallback.staleUntil > now ? (staleFallback.value as T) : null;
      }
      const data = (await res.json()) as { hit?: boolean; value?: T };
      if (data.hit && data.value !== undefined) {
        setL1CacheEntry(key, data.value, category, 360);
        return data.value;
      }
      cloudflareL1Cache.delete(key);
      return null;
    } catch {
      return staleFallback && staleFallback.staleUntil > now ? (staleFallback.value as T) : null;
    } finally {
      inflightReads.delete(key);
    }
  })();

  inflightReads.set(key, reqPromise);
  return reqPromise;
}

export async function readCloudflareEdgeCache<T>(
  key: string,
  category: CloudflareCacheCategory = 'general'
): Promise<T | null> {
  if (!isAllowedPublicCacheKey(key)) return null;
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return null;

  const now = Date.now();
  const l1 = cloudflareL1Cache.get(key);
  if (l1 && l1.freshUntil > now) {
    return l1.value as T;
  }

  // Serve stale L1 immediately while refreshing D1 in background to avoid 15-30s stalls
  if (!process.env.VITEST && l1 && l1.staleUntil > now) {
    if (!revalidatingKeys.has(key)) {
      revalidatingKeys.add(key);
      scheduleBackgroundTask(async () => {
        try {
          await fetchEdgeCacheFromWorker<T>(key, category, cfg, l1, Date.now());
        } finally {
          revalidatingKeys.delete(key);
        }
      });
    }
    return l1.value as T;
  }

  return fetchEdgeCacheFromWorker<T>(key, category, cfg, l1, now);
}

export async function writeCloudflareEdgeCache(
  key: string,
  value: unknown,
  ttlSeconds = 60,
  category: CloudflareCacheCategory = 'general'
): Promise<boolean> {
  if (!isAllowedPublicCacheKey(key)) return false;
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  setL1CacheEntry(key, value, category, ttlSeconds);

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/cache?key=${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-secret': cfg.apiSecret,
      },
      body: JSON.stringify({ value, ttlSeconds, category }),
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function purgeCloudflareEdgeCache(params: {
  keys?: string[];
  prefixes?: string[];
  categories?: CloudflareCacheCategory[];
}): Promise<boolean> {
  evictL1CacheEntries(params);

  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/cache/purge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-secret': cfg.apiSecret,
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function recordCloudflareSecurityEvent(event: {
  eventType: string;
  path?: string | null;
  country?: string | null;
  ipHash?: string | null;
  actorHash?: string | null;
  details?: Record<string, unknown>;
}): Promise<boolean> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/security-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-secret': cfg.apiSecret,
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listCloudflareSecurityEvents(
  limit = 30
): Promise<CloudflareSecurityEventItem[]> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return [];

  try {
    const res = await fetch(
      `${cfg.workerUrl}/api/edge/security-events?limit=${encodeURIComponent(String(limit))}`,
      {
        headers: {
          'x-edge-secret': cfg.apiSecret,
        },
        signal: AbortSignal.timeout(1500),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: CloudflareSecurityEventItem[] };
    return Array.isArray(data.events) ? data.events : [];
  } catch {
    return [];
  }
}

export async function readCloudflareTempSession<T>(sessionKey: string): Promise<T | null> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return null;

  try {
    const res = await fetch(
      `${cfg.workerUrl}/api/edge/session?key=${encodeURIComponent(sessionKey)}`,
      {
        headers: {
          'x-edge-secret': cfg.apiSecret,
        },
        signal: AbortSignal.timeout(900),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { hit?: boolean; value?: T };
    return data.hit ? (data.value ?? null) : null;
  } catch {
    return null;
  }
}

export async function writeCloudflareTempSession(
  sessionKey: string,
  value: unknown,
  ttlSeconds = 3600
): Promise<boolean> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(
      `${cfg.workerUrl}/api/edge/session?key=${encodeURIComponent(sessionKey)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-edge-secret': cfg.apiSecret,
        },
        body: JSON.stringify({ value, ttlSeconds }),
        signal: AbortSignal.timeout(1200),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteCloudflareTempSession(sessionKey: string): Promise<boolean> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(
      `${cfg.workerUrl}/api/edge/session?key=${encodeURIComponent(sessionKey)}`,
      {
        method: 'DELETE',
        headers: {
          'x-edge-secret': cfg.apiSecret,
        },
        signal: AbortSignal.timeout(1200),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}
