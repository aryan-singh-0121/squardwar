/**
 * File: workers/squadwar-edge/src/index.ts
 * Kya Kam Hai (Job): Cloudflare Edge Worker module (index) powered by D1 SQLite & R2 public bucket.
 * Controls Features: Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking, Rolling 7-day winners & daily IST leaderboard standings.
 * Additional Controls: Validated image upload & R2/Supabase media storage.
 * Exports: default.
 * Dependencies: ./media-key.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { sanitizeMediaKey } from './media-key';

interface EdgeD1PreparedStatement {
  bind(...values: unknown[]): EdgeD1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[]; success?: boolean; meta?: { changes?: number } }>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
}

interface EdgeD1Database {
  prepare(query: string): EdgeD1PreparedStatement;
  batch(statements: EdgeD1PreparedStatement[]): Promise<unknown[]>;
}

interface EdgeR2Object {
  httpEtag: string;
  size: number;
  body?: ReadableStream | null;
  writeHttpMetadata(headers: Headers): void;
}

interface EdgeR2Bucket {
  get(key: string, options?: { onlyIf?: Headers }): Promise<EdgeR2Object | null>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | string | null,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<{ httpEtag: string; size: number } | null>;
  delete(key: string): Promise<void>;
}

interface EdgeEnv {
  EDGE_DB: EdgeD1Database;
  MEDIA_BUCKET: EdgeR2Bucket;
  EDGE_API_SECRET?: string;
  CRON_SECRET?: string;
  SITE_URL?: string;
}

interface EdgeExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

type RequestWithCf = Request & { cf?: { country?: unknown } };

const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const MAX_JSON_BYTES = 512_000;
const EDGE_KEY_RE = /^[a-zA-Z0-9:._-]{1,160}$/;
const ALLOWED_CACHE_CATEGORIES = new Set([
  'tournaments',
  'leaderboard',
  'settings',
  'api',
  'general',
]);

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

function sanitizeEdgeKey(raw: string | null | undefined): string {
  const clean = String(raw ?? '').trim().slice(0, 160);
  return EDGE_KEY_RE.test(clean) ? clean : '';
}

function normalizeCategory(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return ALLOWED_CACHE_CATEGORIES.has(clean) ? clean : 'general';
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(body), { status, headers });
}

const PUBLIC_SUMMARY_CACHE_KEYS = new Set([
  'public_tournaments_v1',
  'public_tournaments_v1_48',
  'public_tournament_snapshot_v1',
  'public_platform_telemetry_v1',
  'daily_leaderboard_v1',
  'global_leaderboards_v1',
  'public_site_settings_v1',
]);
const TOURNAMENT_DETAIL_KEY_RE = /^tournament_detail_[a-z0-9-]{1,120}$/;
const DAILY_LEADERBOARD_KEY_RE = /^daily_leaderboard_v1_(?:50|100|200)$/;
const WEEKLY_WINNERS_KEY_RE = /^weekly_winners_v1_\d{4}-\d{2}-\d{2}_(?:50|100|200)$/;
const FF_UID_LOOKUP_KEY_RE = /^ff_uid_lookup_v1_[a-zA-Z0-9_-]{3,40}$/;
const ALLOWED_PURGE_PREFIXES = new Set([
  'tournament_detail_',
  'daily_leaderboard_v1_',
  'weekly_winners_v1_',
  'ff_uid_lookup_v1_',
]);

function isAllowedCacheKey(key: string): boolean {
  return (
    PUBLIC_SUMMARY_CACHE_KEYS.has(key) ||
    TOURNAMENT_DETAIL_KEY_RE.test(key) ||
    DAILY_LEADERBOARD_KEY_RE.test(key) ||
    WEEKLY_WINNERS_KEY_RE.test(key) ||
    FF_UID_LOOKUP_KEY_RE.test(key)
  );
}

function isAllowedPurgePrefix(prefix: string): boolean {
  return (
    ALLOWED_PURGE_PREFIXES.has(prefix) ||
    TOURNAMENT_DETAIL_KEY_RE.test(prefix) ||
    WEEKLY_WINNERS_KEY_RE.test(prefix)
  );
}

async function computeKeyedSha256Hex(input: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${secret}:${input}`)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readStreamWithinLimit(
  body: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

function matchesExpectedImageSignature(bytes: Uint8Array, contentType: string): boolean {
  if (bytes.byteLength < 12) return false;
  if (contentType === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (contentType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === 'image/gif') {
    return bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38;
  }
  if (contentType === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

async function authorizeEdgeRequest(request: Request, env: EdgeEnv): Promise<boolean> {
  return timingSafeSecretMatch(request.headers.get('x-edge-secret'), env.EDGE_API_SECRET);
}

async function handleRateLimit(request: RequestWithCf, env: EdgeEnv, ctx: EdgeExecutionContext): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let payload: { key?: unknown; maxRequests?: unknown; windowMs?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400);
  }

  const key = sanitizeEdgeKey(typeof payload.key === 'string' ? payload.key : '');
  const maxRequests = Math.max(1, Math.min(10_000, Math.floor(Number(payload.maxRequests ?? 10))));
  const windowMs = Math.max(1_000, Math.min(86_400_000, Math.floor(Number(payload.windowMs ?? 60_000))));
  if (!key) {
    return jsonResponse({ error: 'Invalid or missing rate limit key' }, 400);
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
    const rawIpSource = request.headers.get('cf-connecting-ip')?.trim() || key;
    const secretSalt = env.EDGE_API_SECRET?.trim() || 'squadwar-edge-salt';
    ctx.waitUntil(
      computeKeyedSha256Hex(rawIpSource, secretSalt)
        .then((keyedIpHash) =>
          env.EDGE_DB.prepare(
            'INSERT INTO edge_security_events (event_type, path, country, ip_hash, actor_hash, details_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
          )
            .bind(
              'rate_limit_blocked',
              '/api/edge/rate-limit',
              cfCountry,
              keyedIpHash,
              null,
              JSON.stringify({ maxRequests, hits }),
              now
            )
            .run()
        )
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

async function handlePublicSummaryCacheGet(request: Request, url: URL, env: EdgeEnv): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }
  const key = sanitizeEdgeKey(url.searchParams.get('key'));
  if (!key || !PUBLIC_SUMMARY_CACHE_KEYS.has(key)) {
    return jsonResponse({ error: 'Cache key is not allowlisted for public reads' }, 403);
  }

  const now = Date.now();
  const row = await env.EDGE_DB.prepare(
    'SELECT category, value_json, expires_at FROM edge_cache WHERE cache_key = ?1'
  )
    .bind(key)
    .first<{ category: string; value_json: string; expires_at: number }>();

  if (!row || Number(row.expires_at) <= now) {
    return jsonResponse({ hit: false, value: null }, 404, {
      'Cache-Control': 'no-store',
      'X-Edge-Cache': 'MISS',
    });
  }

  return new Response(`{"hit":true,"category":${JSON.stringify(row.category || 'general')},"value":${row.value_json}}`, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=15, s-maxage=30',
      'X-Edge-Cache': 'HIT',
    },
  });
}

async function handleCache(request: Request, url: URL, env: EdgeEnv): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const now = Date.now();
  const key = sanitizeEdgeKey(url.searchParams.get('key'));

  if (request.method === 'GET') {
    if (!key) return jsonResponse({ error: 'Invalid or missing cache key' }, 400);
    if (!isAllowedCacheKey(key)) {
      return jsonResponse({ error: 'Disallowed cache namespace' }, 403);
    }

    const row = await env.EDGE_DB.prepare(
      'SELECT category, value_json, expires_at FROM edge_cache WHERE cache_key = ?1'
    )
      .bind(key)
      .first<{ category: string; value_json: string; expires_at: number }>();

    if (!row || Number(row.expires_at) <= now) {
      return jsonResponse({ hit: false, value: null }, 404, {
        'Cache-Control': 'no-store',
        'X-Edge-Cache': 'MISS',
      });
    }

    return new Response(`{"hit":true,"category":${JSON.stringify(row.category || 'general')},"value":${row.value_json}}`, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Edge-Cache': 'HIT',
      },
    });
  }

  if (request.method === 'DELETE') {
    const prefix = sanitizeEdgeKey(url.searchParams.get('prefix'));
    const category = normalizeCategory(url.searchParams.get('category'));
    const hasCategory = Boolean(url.searchParams.get('category')?.trim());

    if (key) {
      if (!isAllowedCacheKey(key)) {
        return jsonResponse({ error: 'Disallowed cache namespace' }, 403);
      }
      await env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE cache_key = ?1').bind(key).run();
      return jsonResponse({ ok: true, deleted: [key] });
    }
    if (prefix) {
      if (!isAllowedPurgePrefix(prefix)) {
        return jsonResponse({ error: 'Disallowed cache prefix' }, 403);
      }
      const res = await env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE cache_key LIKE ?1')
        .bind(`${prefix}%`)
        .run();
      return jsonResponse({ ok: true, prefix, changes: res.meta?.changes ?? 0 });
    }
    if (hasCategory) {
      const res = await env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE category = ?1')
        .bind(category)
        .run();
      return jsonResponse({ ok: true, category, changes: res.meta?.changes ?? 0 });
    }
    return jsonResponse({ error: 'Provide key, prefix, or category to invalidate' }, 400);
  }

  if (request.method === 'PUT') {
    if (!key) return jsonResponse({ error: 'Invalid or missing cache key' }, 400);
    if (!isAllowedCacheKey(key)) {
      return jsonResponse({ error: 'Disallowed cache namespace' }, 403);
    }

    let body: { value?: unknown; ttlSeconds?: unknown; category?: unknown };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400);
    }

    const serialized = JSON.stringify(body.value ?? null);
    if (serialized.length > MAX_JSON_BYTES) {
      return jsonResponse({ error: 'Cache payload too large' }, 413);
    }

    const category = normalizeCategory(body.category ?? url.searchParams.get('category'));
    const ttlMs = Math.max(5, Math.min(86_400, Math.floor(Number(body.ttlSeconds ?? 60)))) * 1000;

    await env.EDGE_DB.prepare(
      `INSERT INTO edge_cache (cache_key, category, value_json, expires_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(cache_key) DO UPDATE SET
         category   = excluded.category,
         value_json = excluded.value_json,
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`
    )
      .bind(key, category, serialized, now + ttlMs, now)
      .run();

    return jsonResponse({ ok: true, key, category, ttlSeconds: ttlMs / 1000 });
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

async function handleCachePurge(request: Request, env: EdgeEnv): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  let body: { keys?: unknown; prefixes?: unknown; categories?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON' }, 400);
  }

  const keys = Array.isArray(body.keys)
    ? body.keys
        .map((k) => sanitizeEdgeKey(typeof k === 'string' ? k : ''))
        .filter((k) => Boolean(k) && isAllowedCacheKey(k))
        .slice(0, 50)
    : [];
  const prefixes = Array.isArray(body.prefixes)
    ? body.prefixes
        .map((p) => sanitizeEdgeKey(typeof p === 'string' ? p : ''))
        .filter((p) => Boolean(p) && isAllowedPurgePrefix(p))
        .slice(0, 20)
    : [];
  const categories = Array.isArray(body.categories)
    ? body.categories
        .map((c) => normalizeCategory(c))
        .filter((c, i, arr) => arr.indexOf(c) === i)
        .slice(0, 10)
    : [];

  if (keys.length === 0 && prefixes.length === 0 && categories.length === 0) {
    return jsonResponse({ error: 'No valid purge targets provided' }, 400);
  }

  const statements: EdgeD1PreparedStatement[] = [
    ...keys.map((k) => env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE cache_key = ?1').bind(k)),
    ...prefixes.map((p) => env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE cache_key LIKE ?1').bind(`${p}%`)),
    ...categories.map((c) => env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE category = ?1').bind(c)),
  ];

  await env.EDGE_DB.batch(statements);

  return jsonResponse({
    ok: true,
    purgedKeys: keys.length,
    purgedPrefixes: prefixes.length,
    purgedCategories: categories.length,
    syncedAt: new Date().toISOString(),
  });
}

async function handleTempSession(request: Request, url: URL, env: EdgeEnv): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const key = sanitizeEdgeKey(url.searchParams.get('key'));
  if (!key) {
    return jsonResponse({ error: 'Invalid or missing session key' }, 400);
  }

  const now = Date.now();

  if (request.method === 'GET') {
    const row = await env.EDGE_DB.prepare(
      'SELECT payload_json, expires_at FROM edge_temp_sessions WHERE session_key = ?1'
    )
      .bind(key)
      .first<{ payload_json: string; expires_at: number }>();

    if (!row || Number(row.expires_at) <= now) {
      return jsonResponse({ hit: false, value: null }, 404, { 'Cache-Control': 'no-store' });
    }

    return new Response(`{"hit":true,"value":${row.payload_json}}`, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (request.method === 'DELETE') {
    await env.EDGE_DB.prepare('DELETE FROM edge_temp_sessions WHERE session_key = ?1').bind(key).run();
    return jsonResponse({ ok: true, deleted: key });
  }

  if (request.method === 'PUT') {
    let body: { value?: unknown; ttlSeconds?: unknown };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400);
    }

    const serialized = JSON.stringify(body.value ?? {});
    if (serialized.length > 65_536) {
      return jsonResponse({ error: 'Temporary session payload too large' }, 413);
    }

    const ttlMs = Math.max(30, Math.min(86_400, Math.floor(Number(body.ttlSeconds ?? 3600)))) * 1000;
    await env.EDGE_DB.prepare(
      `INSERT INTO edge_temp_sessions (session_key, payload_json, expires_at, updated_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(session_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         expires_at   = excluded.expires_at,
         updated_at   = excluded.updated_at`
    )
      .bind(key, serialized, now + ttlMs, now)
      .run();

    return jsonResponse({ ok: true, key, ttlSeconds: ttlMs / 1000 });
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

async function handleSecurityEvents(request: RequestWithCf, url: URL, env: EdgeEnv): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  if (request.method === 'GET') {
    const limit = Math.max(1, Math.min(100, Math.floor(Number(url.searchParams.get('limit') ?? 40))));
    const { results } = await env.EDGE_DB.prepare(
      'SELECT id, event_type, path, country, ip_hash, actor_hash, details_json, created_at FROM edge_security_events ORDER BY created_at DESC LIMIT ?1'
    )
      .bind(limit)
      .all();

    return jsonResponse({ ok: true, events: results ?? [] });
  }

  if (request.method === 'POST') {
    let body: {
      eventType?: unknown;
      path?: unknown;
      country?: unknown;
      ipHash?: unknown;
      actorHash?: unknown;
      details?: unknown;
    };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400);
    }

    const eventType =
      typeof body.eventType === 'string' && body.eventType.trim()
        ? body.eventType.trim().slice(0, 64)
        : '';
    if (!eventType) {
      return jsonResponse({ error: 'Missing eventType' }, 400);
    }

    const path = typeof body.path === 'string' ? body.path.trim().slice(0, 160) : null;
    const country =
      typeof body.country === 'string'
        ? body.country.trim().slice(0, 16)
        : typeof request.cf?.country === 'string'
          ? request.cf.country
          : null;
    const ipHash = typeof body.ipHash === 'string' ? body.ipHash.trim().slice(0, 64) : null;
    const actorHash = typeof body.actorHash === 'string' ? body.actorHash.trim().slice(0, 64) : null;
    const detailsJson = body.details ? JSON.stringify(body.details).slice(0, 2048) : null;
    const now = Date.now();

    await env.EDGE_DB.prepare(
      'INSERT INTO edge_security_events (event_type, path, country, ip_hash, actor_hash, details_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
    )
      .bind(eventType, path, country, ipHash, actorHash, detailsJson, now)
      .run();

    return jsonResponse({ ok: true, createdAt: now }, 201);
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

async function handlePublicMediaGet(request: Request, url: URL, env: EdgeEnv): Promise<Response> {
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

async function handleEdgeMediaWrite(request: Request, url: URL, env: EdgeEnv): Promise<Response> {
  if (!(await authorizeEdgeRequest(request, env))) {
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

  const bytes = await readStreamWithinLimit(request.body, MAX_MEDIA_BYTES);
  if (!bytes) {
    return jsonResponse({ error: 'Payload exceeds 8 MB R2 limit' }, 413);
  }
  if (bytes.byteLength === 0) {
    return jsonResponse({ error: 'Empty body' }, 400);
  }
  if (!matchesExpectedImageSignature(bytes, contentType)) {
    return jsonResponse({ error: 'Invalid or mismatched image binary signature' }, 400);
  }

  const putRes = await env.MEDIA_BUCKET.put(
    key,
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        uploadedAt: new Date().toISOString(),
        byteLength: String(bytes.byteLength),
      },
    }
  );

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
  async fetch(request: RequestWithCf, env: EdgeEnv, ctx: EdgeExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'squadwar-edge',
        hasD1: Boolean(env.EDGE_DB),
        hasR2: Boolean(env.MEDIA_BUCKET),
        d1Tables: ['edge_rate_limits', 'edge_cache', 'edge_security_events', 'edge_temp_sessions'],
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

    if (url.pathname === '/api/edge/public-cache') {
      return handlePublicSummaryCacheGet(request, url, env);
    }

    if (url.pathname === '/api/edge/cache') {
      return handleCache(request, url, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/edge/cache/purge') {
      return handleCachePurge(request, env);
    }

    if (url.pathname === '/api/edge/session') {
      return handleTempSession(request, url, env);
    }

    if (url.pathname === '/api/edge/security-events') {
      return handleSecurityEvents(request, url, env);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },

  async scheduled(_controller: { scheduledTime?: number; cron?: string }, env: EdgeEnv, ctx: EdgeExecutionContext): Promise<void> {
    const now = Date.now();
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;

    ctx.waitUntil(
      Promise.all([
        env.EDGE_DB.prepare('DELETE FROM edge_rate_limits WHERE reset_at <= ?1').bind(now).run().catch(() => undefined),
        env.EDGE_DB.prepare('DELETE FROM edge_cache WHERE expires_at <= ?1').bind(now).run().catch(() => undefined),
        env.EDGE_DB.prepare('DELETE FROM edge_temp_sessions WHERE expires_at <= ?1').bind(now).run().catch(() => undefined),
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
};

export default worker;
