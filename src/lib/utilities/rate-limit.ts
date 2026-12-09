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
 * Edge-compatible sliding-window rate limiter for auth, OTP, and sensitive API routes.
 * For multi-instance deployments, back with Redis/Upstash or Cloudflare Rate Limiting rules.
 */
export function checkRateLimit(key: string, maxRequests = 10, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    pruneStore(now);
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  store.set(key, existing);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  };
}
