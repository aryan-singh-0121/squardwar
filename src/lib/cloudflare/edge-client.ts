/**
 * Next.js server-side bridge to the Squad War Cloudflare Worker (D1 + R2 + Edge Cache).
 * Never imports into browser bundles — uses server secrets (`CLOUDFLARE_EDGE_API_SECRET`).
 */

export interface CloudflareEdgeConfig {
  workerUrl: string;
  apiSecret: string;
  r2PublicUrl: string;
  configured: boolean;
  r2Configured: boolean;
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
      signal: AbortSignal.timeout(1200),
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

export async function readCloudflareEdgeCache<T>(key: string): Promise<T | null> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return null;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/cache?key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(900),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { hit?: boolean; value?: T };
    return data.hit ? (data.value ?? null) : null;
  } catch {
    return null;
  }
}

export async function writeCloudflareEdgeCache(
  key: string,
  value: unknown,
  ttlSeconds = 60
): Promise<boolean> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/cache?key=${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'x-edge-secret': cfg.apiSecret,
      },
      body: JSON.stringify({ value, ttlSeconds }),
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function invalidateCloudflareEdgeCache(key: string): Promise<boolean> {
  const cfg = getCloudflareEdgeConfig();
  if (!cfg.configured) return false;

  try {
    const res = await fetch(`${cfg.workerUrl}/api/edge/cache?key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: {
        'x-edge-secret': cfg.apiSecret,
      },
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}
