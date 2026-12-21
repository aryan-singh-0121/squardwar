/**
 * File: tests/unit/cloudflare-security.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Cloudflare security & rate limiting.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: vitest, @/lib/security/cloudflare, @/lib/utilities/rate-limit, @/lib/utilities/turnstile.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isValidIpAddress,
  resolveCloudflareContext,
  resolveEdgeClientIp,
  verifyCloudflareOriginRequest,
} from '@/lib/security/cloudflare';
import { checkRateLimit, checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import {
  TURNSTILE_DEVICE_COOKIE,
  createTurnstileDeviceCookieValue,
  hasTrustedTurnstileDeviceCookie,
  verifyTurnstileDetailed,
} from '@/lib/utilities/turnstile';

describe('Cloudflare security & rate limiting', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('validates IPv4/IPv6 addresses and prevents header injection in cf-connecting-ip', () => {
    expect(isValidIpAddress('203.0.113.42')).toBe(true);
    expect(isValidIpAddress('2001:db8::1')).toBe(true);
    expect(isValidIpAddress("127.0.0.1' OR '1=1")).toBe(false);

    const headers = new Headers({
      'cf-connecting-ip': 'malicious-payload',
      'x-real-ip': '198.51.100.7',
    });
    expect(resolveEdgeClientIp(headers)).toBe('198.51.100.7');

    const cfHeaders = new Headers({
      'cf-connecting-ip': '203.0.113.9',
      'cf-ray': '8abc1234-BOM',
      'cf-ipcountry': 'IN',
    });
    // Without verified Cloudflare origin secret, untrusted cf-connecting-ip must not override IP
    expect(resolveCloudflareContext(cfHeaders).ip).toBe('local');

    vi.stubEnv('CLOUDFLARE_ORIGIN_GUARD', 'true');
    vi.stubEnv('CLOUDFLARE_ORIGIN_SECRET', 'test-origin-secret');
    const verifiedCfHeaders = new Headers({
      'cf-connecting-ip': '203.0.113.9',
      'cf-ray': '8abc1234-BOM',
      'cf-ipcountry': 'IN',
      'x-cf-origin-secret': 'test-origin-secret',
    });
    const ctx = resolveCloudflareContext(verifiedCfHeaders);
    expect(ctx.ip).toBe('203.0.113.9');
    expect(ctx.cfRay).toBe('8abc1234-BOM');
    expect(ctx.country).toBe('IN');
    expect(ctx.isProxiedByCloudflare).toBe(true);
    vi.unstubAllEnvs();
  });

  it('enforces Cloudflare origin guard and threat score policy', () => {
    vi.stubEnv('CLOUDFLARE_ORIGIN_GUARD', 'true');
    vi.stubEnv('CLOUDFLARE_ORIGIN_SECRET', 'super-secret-origin-token');

    const directHit = verifyCloudflareOriginRequest(new Headers({ host: 'squadwar.in' }), 'squadwar.in');
    expect(directHit.allowed).toBe(false);

    const badSecret = verifyCloudflareOriginRequest(
      new Headers({
        host: 'squadwar.in',
        'cf-ray': '8abc-DEL',
        'x-cf-origin-secret': 'wrong',
      }),
      'squadwar.in'
    );
    expect(badSecret.allowed).toBe(false);

    const highThreat = verifyCloudflareOriginRequest(
      new Headers({
        host: 'squadwar.in',
        'cf-ray': '8abc-DEL',
        'cf-threat-score': '75',
        'x-cf-origin-secret': 'super-secret-origin-token',
      }),
      'squadwar.in'
    );
    expect(highThreat.allowed).toBe(false);

    const validCf = verifyCloudflareOriginRequest(
      new Headers({
        host: 'squadwar.in',
        'cf-ray': '8abc-DEL',
        'cf-threat-score': '0',
        'x-cf-origin-secret': 'super-secret-origin-token',
      }),
      'squadwar.in'
    );
    expect(validCf.allowed).toBe(true);

    // Fail closed if origin guard is enabled without mandatory CLOUDFLARE_ORIGIN_SECRET even with cf-ray
    vi.stubEnv('CLOUDFLARE_ORIGIN_SECRET', '');
    const missingSecret = verifyCloudflareOriginRequest(
      new Headers({ host: 'squadwar.in', 'cf-ray': '8abc-DEL' }),
      'squadwar.in'
    );
    expect(missingSecret.allowed).toBe(false);
    expect(
      resolveCloudflareContext(new Headers({ 'cf-ray': 'spoofed-ray' })).isProxiedByCloudflare
    ).toBe(false);
  });

  it('enforces Turnstile fail-closed mode and rejects replayed tokens', async () => {
    vi.stubEnv('REQUIRE_CLOUDFLARE_TURNSTILE', 'true');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    const failClosed = await verifyTurnstileDetailed('dummy-token-123456', '203.0.113.1', 'player_login');
    expect(failClosed.success).toBe(false);
    expect(failClosed.errorCodes).toContain('turnstile-required-unconfigured');

    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-cf-secret');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: 'player_login' }), { status: 200 })
    );

    const first = await verifyTurnstileDetailed('cf-turnstile-token-unique-001', '203.0.113.1', 'player_login');
    expect(first.success).toBe(true);

    const replay = await verifyTurnstileDetailed('cf-turnstile-token-unique-001', '203.0.113.1', 'player_login');
    expect(replay.success).toBe(false);
    expect(replay.errorCodes).toContain('timeout-or-duplicate');

    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://squad-war-wheat.vercel.app');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: 'squadwar_auth', hostname: 'squardwar.vercel.app' }), {
        status: 200,
      })
    );
    const aliasHost = await verifyTurnstileDetailed('cf-turnstile-token-alias-002', '203.0.113.2', 'squadwar_auth');
    expect(aliasHost.success).toBe(true);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'squadwar_auth', hostname: 'squardwar.aryanrajppm.workers.dev' }),
        { status: 200 }
      )
    );
    const workerHost = await verifyTurnstileDetailed('cf-turnstile-token-worker-003', '203.0.113.3', 'squadwar_auth');
    expect(workerHost.success).toBe(true);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'squadwar_auth', hostname: 'squardwar-production.up.railway.app' }),
        { status: 200 }
      )
    );
    const railwayHost = await verifyTurnstileDetailed('cf-turnstile-token-railway-004', '203.0.113.4', 'squadwar_auth');
    expect(railwayHost.success).toBe(true);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, action: 'squadwar_auth', hostname: 'squardwar.onrender.com' }),
        { status: 200 }
      )
    );
    const renderHost = await verifyTurnstileDetailed('cf-turnstile-token-render-005', '203.0.113.5', 'squadwar_auth');
    expect(renderHost.success).toBe(true);
  });

  it('enforces sliding-window API rate limits cleanly', () => {
    const key = `test-bucket-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const third = checkRateLimit(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('issues and validates HMAC-signed 24h Turnstile device cookies safely', () => {
    vi.stubEnv('FFADMIN_SESSION_SECRET', 'test-hmac-secret-device-cookie');
    const ua = 'Mozilla/5.0 SquadWarTest';
    const cookieVal = createTurnstileDeviceCookieValue(ua);

    const validHeaders = new Headers({
      'user-agent': ua,
      cookie: `${TURNSTILE_DEVICE_COOKIE}=${cookieVal}`,
    });
    expect(hasTrustedTurnstileDeviceCookie(validHeaders)).toBe(true);

    const wrongUaHeaders = new Headers({
      'user-agent': 'OtherBrowser/1.0',
      cookie: `${TURNSTILE_DEVICE_COOKIE}=${cookieVal}`,
    });
    expect(hasTrustedTurnstileDeviceCookie(wrongUaHeaders)).toBe(false);

    const tamperedHeaders = new Headers({
      'user-agent': ua,
      cookie: `${TURNSTILE_DEVICE_COOKIE}=${cookieVal}tamper`,
    });
    expect(hasTrustedTurnstileDeviceCookie(tamperedHeaders)).toBe(false);
  });

  it('fails closed on critical buckets in production when distributed stores are unavailable', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITEST', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('CF_EDGE_WORKER_URL', '');
    vi.stubEnv('CLOUDFLARE_EDGE_WORKER_URL', '');
    vi.stubEnv('CF_D1_EDGE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');

    const criticalRes = await checkSharedRateLimit(`api_auth:test-${Date.now()}`, 25, 60_000);
    expect(criticalRes.allowed).toBe(false);
    expect(criticalRes.backend).toBe('fail_closed');

    const nonCriticalRes = await checkSharedRateLimit(`public_telemetry:test-${Date.now()}`, 25, 60_000);
    expect(nonCriticalRes.allowed).toBe(true);
    expect(nonCriticalRes.backend).toBe('memory');
    expect(nonCriticalRes.remaining).toBeLessThanOrEqual(4);
  });
});
