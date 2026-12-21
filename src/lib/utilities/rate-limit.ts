/**
 * File: src/lib/utilities/rate-limit.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/rate-limit) shared across middleware, APIs & SSR.
 * Controls Features: Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: RateLimitResult, SharedRateLimitOptions, checkRateLimit, checkSharedRateLimit.
 * Dependencies: @/lib/cloudflare/edge-client.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { checkCloudflareD1RateLimit } from '@/lib/cloudflare/edge-client';

interface RateEntry {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 10_000;

const globalRateStore = globalThis as unknown as {
  __arenaxRateLimitStore?: Map<string, RateEntry>;
};

const store = globalRateStore.__arenaxRateLimitStore ?? new Map<string, RateEntry>();
globalRateStore.__arenaxRateLimitStore = store;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend?: 'upstash' | 'cloudflare_d1' | 'supabase' | 'memory' | 'fail_closed';
}

export interface SharedRateLimitOptions {
  failClosed?: boolean;
}

const CRITICAL_FAIL_CLOSED_PATTERNS = [
  'api_auth',
  'api_ffadmin',
  'api_staffadmin',
  'api_wallet',
  'api_pay',
  'api_reg',
  'api_uploads',
  'ffadmin',
  'staff_admin',
  'staffadmin',
  'otp',
  'withdraw',
  'topup',
  'wallet',
  'register',
  'upload',
  'quick_entry',
  'quick-entry',
  'switch_seat',
];

function isCriticalFailClosedKey(key: string, options?: SharedRateLimitOptions): boolean {
  if (options?.failClosed === true) return true;
  if (options?.failClosed === false) return false;
  if (process.env.RATE_LIMIT_FAIL_CLOSED === 'true') return true;
  const lower = key.toLowerCase();
  return CRITICAL_FAIL_CLOSED_PATTERNS.some((pattern) => lower.includes(pattern));
}

function pruneStore(now: number) {
  if (store.size < MAX_STORE_ENTRIES) return;
  for (const [k, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(k);
    }
  }
  while (store.size >= MAX_STORE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

/**
 * Fast synchronous in-memory fallback (used in tests and when shared backend is unreachable).
 */
export function checkRateLimit(key: string, maxRequests = 10, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    pruneStore(now);
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSeconds: 0, backend: 'memory' };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      backend: 'memory',
    };
  }

  existing.count += 1;
  store.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
    backend: 'memory',
  };
}

/**
 * Shared distributed rate limiter across all serverless / edge instances:
 * 1) Prefers Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) when configured.
 * 2) Otherwise uses Postgres UNLOGGED `shared_rate_limits` via `consume_rate_limit` RPC over Edge fetch.
 * 3) Falls back cleanly to in-memory limiter if external stores are unconfigured or timing out.
 */
export async function checkSharedRateLimit(
  key: string,
  maxRequests = 10,
  windowMs = 60_000,
  options?: SharedRateLimitOptions
): Promise<RateLimitResult> {
  if (process.env.VITEST) {
    return checkRateLimit(key, maxRequests, windowMs);
  }

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      const redisKey = `rl:${key}`;
      const res = await fetch(`${upstashUrl.replace(/\/+$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', redisKey],
          ['PEXPIRE', redisKey, windowMs, 'NX'],
          ['PTTL', redisKey],
        ]),
        signal: AbortSignal.timeout(800),
      });
      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        const hits = Number(data?.[0]?.result ?? 1);
        const pttl = Math.max(1000, Number(data?.[2]?.result ?? windowMs));
        if (hits > maxRequests) {
          return {
            allowed: false,
            remaining: 0,
            retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
            backend: 'upstash',
          };
        }
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - hits),
          retryAfterSeconds: 0,
          backend: 'upstash',
        };
      }
    } catch {
      // Fall through to Cloudflare D1 / Supabase / memory fallback
    }
  }

  const d1Limit = await checkCloudflareD1RateLimit(key, maxRequests, windowMs);
  if (d1Limit) {
    return d1Limit;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (supabaseUrl && serviceKey) {
    try {
      const res = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/consume_rate_limit`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_key: key,
          p_max: maxRequests,
          p_window_ms: windowMs,
        }),
        signal: AbortSignal.timeout(900),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          allowed?: boolean;
          remaining?: number;
          retry_after_seconds?: number;
        };
        if (typeof data?.allowed === 'boolean') {
          return {
            allowed: data.allowed,
            remaining: Number(data.remaining ?? 0),
            retryAfterSeconds: Number(data.retry_after_seconds ?? 0),
            backend: 'supabase',
          };
        }
      }
    } catch {
      // Fall through to memory fallback
    }
  }

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    if (isCriticalFailClosedKey(key, options)) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 15,
        backend: 'fail_closed',
      };
    }
    return checkRateLimit(key, Math.min(maxRequests, 5), Math.min(windowMs, 60_000));
  }

  return checkRateLimit(key, maxRequests, windowMs);
}
