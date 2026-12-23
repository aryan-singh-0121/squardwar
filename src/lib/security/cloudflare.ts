/**
 * File: src/lib/security/cloudflare.ts
 * Kya Kam Hai (Job): Infrastructure library (security/cloudflare) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: CloudflareRequestContext, isValidIpAddress, isVerifiedCloudflareProxyRequest, resolveEdgeClientIp, hashRateLimitKey, resolveCloudflareContext (+1 more).
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export interface CloudflareRequestContext {
  ip: string;
  cfRay: string | null;
  country: string | null;
  threatScore: number | null;
  isProxiedByCloudflare: boolean;
}

const IPV4_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_REGEX = /^[0-9a-fA-F:]{2,45}$/;

export function isValidIpAddress(candidate: string | null | undefined): candidate is string {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (IPV4_REGEX.test(trimmed)) return true;
  return trimmed.includes(':') && IPV6_REGEX.test(trimmed);
}

/**
 * Checks whether Cloudflare origin secret header is verified against env.
 * Requires CLOUDFLARE_ORIGIN_GUARD=true (or CLOUDFLARE_REQUIRE_ORIGIN_GUARD=true),
 * a valid cf-ray header, and a non-empty matching CLOUDFLARE_ORIGIN_SECRET.
 */
export function isVerifiedCloudflareProxyRequest(headers: Headers): boolean {
  const guardEnabled =
    process.env.CLOUDFLARE_ORIGIN_GUARD === 'true' ||
    process.env.CLOUDFLARE_REQUIRE_ORIGIN_GUARD === 'true';
  if (!guardEnabled) return false;
  const originSecret = process.env.CLOUDFLARE_ORIGIN_SECRET?.trim();
  const cfRay = headers.get('cf-ray')?.trim();
  if (!cfRay) return false;
  if (!originSecret) return false;
  const provided = headers.get('x-cf-origin-secret')?.trim() ?? '';
  return Boolean(provided) && timingSafeStringMatch(provided, originSecret);
}

/**
 * Resolves client IP strictly from trusted proxies:
 * - Only honors `cf-connecting-ip` / `true-client-ip` when Cloudflare origin secret is verified.
 * - Only honors `x-vercel-forwarded-for`, `x-real-ip`, and rightmost `x-forwarded-for`
 *   when running behind a trusted reverse proxy (Vercel, verified Cloudflare, or TRUST_PROXY_HEADERS=true).
 */
export function resolveEdgeClientIp(headers: Headers): string {
  const verifiedCf = isVerifiedCloudflareProxyRequest(headers);
  const trustedReverseProxy =
    verifiedCf ||
    process.env.VERCEL === '1' ||
    process.env.TRUST_PROXY_HEADERS === 'true' ||
    Boolean(process.env.VITEST);

  if (!trustedReverseProxy && process.env.NODE_ENV === 'production') {
    return 'untrusted-proxy';
  }

  const candidates: Array<string | null | undefined> = [];

  if (verifiedCf) {
    candidates.push(headers.get('cf-connecting-ip'), headers.get('true-client-ip'));
  }

  const vercelFwd = headers.get('x-vercel-forwarded-for');
  if (vercelFwd) {
    const parts = vercelFwd.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) candidates.push(parts[parts.length - 1]);
  }

  // Prefer rightmost X-Forwarded-For (proxy-appended client IP) before untrusted X-Real-IP
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) candidates.push(parts[parts.length - 1]);
  }

  candidates.push(headers.get('x-real-ip'));

  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (isValidIpAddress(trimmed)) {
      return trimmed;
    }
  }
  return 'local';
}

export async function hashRateLimitKey(bucket: string, ip: string): Promise<string> {
  const salt =
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    'squadwar-rate-salt';
  try {
    const bytes = new TextEncoder().encode(`${salt}:${bucket}:${ip}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${bucket}:${hex}`;
  } catch {
    return `${bucket}:${ip}`;
  }
}

export function resolveCloudflareContext(headers: Headers): CloudflareRequestContext {
  const verifiedCf = isVerifiedCloudflareProxyRequest(headers);
  const cfRay = verifiedCf ? headers.get('cf-ray')?.trim() || null : null;
  const country = verifiedCf ? headers.get('cf-ipcountry')?.trim() || null : null;
  const rawScore = verifiedCf ? headers.get('cf-threat-score')?.trim() : null;
  const parsedScore = rawScore && /^\d{1,3}$/.test(rawScore) ? Number(rawScore) : null;
  const ip = resolveEdgeClientIp(headers);

  return {
    ip,
    cfRay,
    country,
    threatScore: parsedScore,
    isProxiedByCloudflare: verifiedCf,
  };
}

function timingSafeStringMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Guards origin endpoints when deployed behind Cloudflare proxy.
 * Fails closed whenever CLOUDFLARE_ORIGIN_GUARD=true (or CLOUDFLARE_REQUIRE_ORIGIN_GUARD=true);
 * CLOUDFLARE_ORIGIN_SECRET is mandatory and never falls back to spoofable cf-ray checks alone.
 */
export function verifyCloudflareOriginRequest(
  headers: Headers,
  host?: string | null
): { allowed: boolean; reason?: string } {
  const ctx = resolveCloudflareContext(headers);

  if (ctx.isProxiedByCloudflare && ctx.threatScore !== null && ctx.threatScore >= 50) {
    return { allowed: false, reason: 'Blocked by Cloudflare threat score policy' };
  }

  const guardEnabled =
    process.env.CLOUDFLARE_ORIGIN_GUARD === 'true' ||
    process.env.CLOUDFLARE_REQUIRE_ORIGIN_GUARD === 'true';

  if (!guardEnabled) {
    return { allowed: true };
  }

  const normalizedHost = (host ?? headers.get('host') ?? '').toLowerCase();
  if (
    process.env.NODE_ENV !== 'production' &&
    (normalizedHost.startsWith('localhost') || normalizedHost.startsWith('127.0.0.1'))
  ) {
    return { allowed: true };
  }

  const originSecret = process.env.CLOUDFLARE_ORIGIN_SECRET?.trim();
  if (!originSecret) {
    return {
      allowed: false,
      reason: 'Cloudflare origin guard misconfigured: mandatory origin secret missing',
    };
  }

  if (!headers.get('cf-ray')?.trim()) {
    return { allowed: false, reason: 'Direct origin bypass blocked; Cloudflare proxy required' };
  }

  const provided = headers.get('x-cf-origin-secret')?.trim() ?? '';
  if (!provided || !timingSafeStringMatch(provided, originSecret)) {
    return { allowed: false, reason: 'Invalid Cloudflare origin authentication token' };
  }

  return { allowed: true };
}
