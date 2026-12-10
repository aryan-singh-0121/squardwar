import { sanitizeMediaKey } from './media-key';

const MAX_MEDIA_BYTES = 8 * 1024 * 1024;

async function timingSafeSecretMatch(provided: string | null, expected: string | undefined): Promise<boolean> {
  const cleanExpected = expected?.trim() ?? '';
  const cleanProvided = provided?.trim() ?? '';
  if (!cleanExpected || !cleanProvided) return false;

  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(cleanProvided)),
    crypto.subtle.digest('SHA-256', encoder.encode(cleanExpected)),
  ]);
  const a = new Uint8Array(providedHash);
  const b = new Uint8Array(expectedHash);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

async function handleRateLimit(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!(await timingSafeSecretMatch(request.headers.get('x-edge-secret'), env.EDGE_API_SECRET))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let payload: { key?: unknown; maxRequests?: unknown; windowMs?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400);
  }

  const key = typeof payload.key === 'string' ? payload.key.trim().slice(0, 160) : '';
  const maxRequests = Math.max(1, Math.min(10_000, Math.floor(Number(payload.maxRequests ?? 10))));
  const windowMs = Math.max(1_000, Math.min(86_400_000, Math.floor(Number(payload.windowMs ?? 60_000))));
  if (!key) {
    return jsonResponse({ error: 'Missing rate limit key' }, 400);
  }

  const now = Date.now();
  const nextReset = now + windowMs;

  const row = await env.EDGE_DB.prepare(
    `INSERT INTO edge_rate_limits (rl_key, hit_count, reset_at)
     VALUES (?1, 1, ?2)
     ON CONFLICT(rl_key) DO UPDATE SET
       hit_count = CASE WHEN edge_rate_limits.reset_at <= ?3 THEN 1 ELSE edge_rate_limits.hit_count + 1 END,
       reset_at  = CASE WHEN edge_rate_limits.reset_at <= ?3 THEN ?2 ELSE edge_rate_limits.reset_at END
     RETURNING hit_count, reset_at`
  )
    .bind(key, nextReset, now)
    .first<{ hit_count: number; reset_at: number }>();

  const hits = Number(row?.hit_count ?? 1);
  const resetAt = Number(row?.reset_at ?? nextReset);
  const allowed = hits <= maxRequests;
  const remaining = allowed ? Math.max(0, maxRequests - hits) : 0;
  const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000));

  if (!allowed) {
    const cfCountry = typeof request.cf?.country === 'string' ? request.cf.country : null;
    ctx.waitUntil(
      env.EDGE_DB.prepare(
        'INSERT INTO edge_security_events (event_type, path, country, ip_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)'
      )
        .bind('rate_limit_blocked', '/api/edge/rate-limit', cfCountry, key.slice(0, 64), now)
        .run()
        .catch(() => undefined)
    );
  }

  return jsonResponse({
    allowed,
    remaining,
    retryAfterSeconds,
    backend: 'cloudflare_d1',
  });
}

async function handleCache(request: Request, url: URL, env: Env): Promise<Response> {
  const key = (url.searchParams.get('key') ?? '').trim().slice(0, 160);
  if (!key) return jsonResponse({ error: 'Missing key' }, 400);

  const now = Date.now();

  if (request.method === 'GET') {
    const row = await env.EDGE_DB.prepare(
      'SELECT value_json, expires_at FROM edge_cache WHERE cache_key = ?1'
    )
      .bind(key)
      .first<{ value_json: string; expires_at: number }>();

    if (!row || Number(row.expires_at) <= now) {
      return jsonResponse({ hit: false, value: null }, 404, { 'Cache-Control': 'no-store' });
    }
    return new Response(`{"hit":true,"value":${row.value_json}}`, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (!(await timingSafeSecretMatch(request.headers.get('x-edge-secret'), env.EDGE_API_SECRET))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  if (request.method === 'DELETE') {
    await env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE cache_key = ?1').bind(key).run();
    return jsonResponse({ ok: true, deleted: key });
  }

  if (request.method === 'PUT') {
    let body: { value?: unknown; ttlSeconds?: unknown };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400);
    }
    const serialized = JSON.stringify(body.value ?? null);
    if (serialized.length > 512_000) {
      return jsonResponse({ error: 'Cache payload too large' }, 413);
    }
    const ttlMs = Math.max(5, Math.min(86_400, Math.floor(Number(body.ttlSeconds ?? 60)))) * 1000;
    await env.EDGE_DB.prepare(
      `INSERT INTO edge_cache (cache_key, value_json, expires_at, updated_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(cache_key) DO UPDATE SET
         value_json = excluded.value_json,
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`
    )
      .bind(key, serialized, now + ttlMs, now)
      .run();
    return jsonResponse({ ok: true, key, ttlSeconds: ttlMs / 1000 });
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

async function handlePublicMediaGet(request: Request, url: URL, env: Env): Promise<Response> {
  const key = sanitizeMediaKey(url.pathname.replace(/^\/media\//, ''));
  if (!key) {
    return jsonResponse({ error: 'Invalid media key' }, 400);
  }

  const object = await env.MEDIA_BUCKET.get(key, {
    onlyIf: request.headers,
  });

  if (!object) {
    return jsonResponse({ error: 'Object not found' }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
  headers.set('Access-Control-Allow-Origin', '*');

  if (!('body' in object) || !object.body) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(object.body, { status: 200, headers });
}

async function handleEdgeMediaWrite(request: Request, url: URL, env: Env): Promise<Response> {
  if (!(await timingSafeSecretMatch(request.headers.get('x-edge-secret'), env.EDGE_API_SECRET))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const key = sanitizeMediaKey(url.pathname.replace(/^\/api\/edge\/media\//, ''));
  if (!key) {
    return jsonResponse({ error: 'Invalid R2 media key' }, 400);
  }

  if (request.method === 'DELETE') {
    await env.MEDIA_BUCKET.delete(key);
    return jsonResponse({ ok: true, deleted: key });
  }

  if (request.method !== 'PUT') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const contentType = request.headers.get('content-type')?.split(';')[0].trim() || '';
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(contentType)) {
    return jsonResponse({ error: 'Unsupported media Content-Type' }, 400);
  }

  const lenHeader = Number(request.headers.get('content-length') ?? 0);
  if (lenHeader > MAX_MEDIA_BYTES) {
    return jsonResponse({ error: 'Payload exceeds 8 MB R2 limit' }, 413);
  }

  if (!request.body) {
    return jsonResponse({ error: 'Empty body' }, 400);
  }

  const putRes = await env.MEDIA_BUCKET.put(key, request.body, {
    httpMetadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: {
      uploadedAt: new Date().toISOString(),
    },
  });

  if (!putRes) {
    return jsonResponse({ error: 'R2 upload rejected' }, 500);
  }

  const origin = `${url.protocol}//${url.host}`;
  return jsonResponse(
    {
      ok: true,
      key,
      etag: putRes.httpEtag,
      size: putRes.size,
      publicUrl: `${origin}/media/${key}`,
    },
    201
  );
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'squadwar-edge',
        hasD1: Boolean(env.EDGE_DB),
        hasR2: Boolean(env.MEDIA_BUCKET),
        timestamp: new Date().toISOString(),
      });
    }

    if (request.method === 'GET' && url.pathname.startsWith('/media/')) {
      return handlePublicMediaGet(request, url, env);
    }

    if (url.pathname.startsWith('/api/edge/media/')) {
      return handleEdgeMediaWrite(request, url, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/edge/rate-limit') {
      return handleRateLimit(request, env, ctx);
    }

    if (url.pathname === '/api/edge/cache') {
      return handleCache(request, url, env);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = Date.now();
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;

    ctx.waitUntil(
      Promise.all([
        env.EDGE_DB.prepare('DELETE FROM edge_rate_limits WHERE reset_at <= ?1').bind(now).run().catch(() => undefined),
        env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE expires_at <= ?1').bind(now).run().catch(() => undefined),
        env.EDGE_DB.prepare('DELETE FROM edge_security_events WHERE created_at <= ?1')
          .bind(tenDaysAgo)
          .run()
          .catch(() => undefined),
      ])
    );

    const siteUrl = env.SITE_URL?.trim().replace(/\/+$/, '');
    const cronSecret = env.CRON_SECRET?.trim();
    if (siteUrl && cronSecret) {
      ctx.waitUntil(
        fetch(`${siteUrl}/api/v1/cron/match-reminders`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cronSecret}`,
            'User-Agent': 'squadwar-cloudflare-cron/1.0',
          },
        }).catch(() => undefined)
      );
    }
  },
} satisfies ExportedHandler<Env>;

export default worker;
