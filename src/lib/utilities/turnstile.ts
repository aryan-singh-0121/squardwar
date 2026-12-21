/**
 * File: src/lib/utilities/turnstile.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/turnstile) shared across middleware, APIs & SSR.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TURNSTILE_DEVICE_COOKIE, createTurnstileDeviceCookieValue, hasTrustedTurnstileDeviceCookie, resolveClientIp, resolveCloudflareContext, verifyTurnstileDetailed (+1 more).
 * Dependencies: node:crypto, @/lib/security/cloudflare.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import crypto from 'node:crypto';
import {
  resolveCloudflareContext,
  resolveEdgeClientIp,
} from '@/lib/security/cloudflare';

const MAX_REPLAY_ENTRIES = 5_000;
const usedTurnstileTokens = new Map<string, number>();

export const TURNSTILE_DEVICE_COOKIE = 'sqw_cf_device';
const DEVICE_COOKIE_TTL_SECONDS = 60 * 60 * 24;

function getDeviceCookieSecret(): string {
  const configured =
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    process.env.RATE_LIMIT_SALT?.trim() ||
    process.env.TURNSTILE_SECRET_KEY?.trim();

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    throw new Error('FFADMIN_SESSION_SECRET, RATE_LIMIT_SALT, or TURNSTILE_SECRET_KEY must be set in production.');
  }

  return 'squadwar-dev-turnstile-cookie-key';
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function createTurnstileDeviceCookieValue(userAgent?: string | null): string {
  const exp = Math.floor(Date.now() / 1000) + DEVICE_COOKIE_TTL_SECONDS;
  const uaHash = crypto
    .createHash('sha256')
    .update((userAgent ?? '').slice(0, 180))
    .digest('hex')
    .slice(0, 16);
  const payload = `${exp}.${uaHash}`;
  const sig = crypto
    .createHmac('sha256', getDeviceCookieSecret())
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

export function hasTrustedTurnstileDeviceCookie(
  headers: Headers,
  explicitCookieValue?: string | null
): boolean {
  const raw = explicitCookieValue ?? parseCookieValue(headers.get('cookie'), TURNSTILE_DEVICE_COOKIE);
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 3) return false;
  const [expStr, uaHash, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;

  const expectedUaHash = crypto
    .createHash('sha256')
    .update((headers.get('user-agent') ?? '').slice(0, 180))
    .digest('hex')
    .slice(0, 16);
  if (uaHash !== expectedUaHash) return false;

  const payload = `${expStr}.${uaHash}`;
  const expectedSig = crypto
    .createHmac('sha256', getDeviceCookieSecret())
    .update(payload)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function resolveClientIp(headers: Headers): string {
  return resolveEdgeClientIp(headers);
}

export { resolveCloudflareContext };

function isTurnstileConfigured(): boolean {
  return Boolean(
    process.env.TURNSTILE_SECRET_KEY?.trim() ||
      process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim()
  );
}

function pruneReplayCache(now: number) {
  for (const [k, exp] of usedTurnstileTokens.entries()) {
    if (exp <= now) usedTurnstileTokens.delete(k);
  }
  while (usedTurnstileTokens.size >= MAX_REPLAY_ENTRIES) {
    const oldest = usedTurnstileTokens.keys().next().value;
    if (!oldest) break;
    usedTurnstileTokens.delete(oldest);
  }
}

export async function verifyTurnstileDetailed(
  token?: string | null,
  remoteIp?: string | null,
  expectedAction?: string
): Promise<{ success: boolean; configured: boolean; errorCodes?: string[] }> {
  const secret =
    process.env.TURNSTILE_SECRET_KEY?.trim() ||
    process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim();

  const strictRequired = process.env.REQUIRE_CLOUDFLARE_TURNSTILE === 'true';

  if (!secret) {
    if (strictRequired) {
      return {
        success: false,
        configured: false,
        errorCodes: ['turnstile-required-unconfigured'],
      };
    }
    return { success: true, configured: false };
  }

  if (!token || token.trim().length < 10) {
    return { success: false, configured: true, errorCodes: ['missing-input-response'] };
  }

  const now = Date.now();
  pruneReplayCache(now);

  const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
  if (usedTurnstileTokens.has(tokenHash)) {
    return { success: false, configured: true, errorCodes: ['timeout-or-duplicate'] };
  }

  try {
    const params = new URLSearchParams({
      secret,
      response: token.trim(),
      idempotency_key: crypto.randomUUID(),
    });
    if (remoteIp && remoteIp !== 'local') {
      params.set('remoteip', remoteIp);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return { success: false, configured: true, errorCodes: [`http-${res.status}`] };
    }

    const data = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    };

    if (!data.success) {
      return {
        success: false,
        configured: true,
        errorCodes: data['error-codes'] ?? ['verification-failed'],
      };
    }

    if (expectedAction && data.action && data.action !== expectedAction) {
      return {
        success: false,
        configured: true,
        errorCodes: ['action-mismatch'],
      };
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (process.env.NODE_ENV === 'production' && data.hostname) {
      const allowedHosts = new Set<string>([
        'squad-war-wheat.vercel.app',
        'squardwar.vercel.app',
        'squadwar.vercel.app',
        'squardwar.aryanrajppm.workers.dev',
        'squadwar.in',
        'www.squadwar.in',
      ]);
      if (siteUrl) {
        try {
          allowedHosts.add(new URL(siteUrl).hostname);
        } catch {
          // Ignore invalid NEXT_PUBLIC_SITE_URL formatting
        }
      }
      if (vercelUrl) {
        allowedHosts.add(vercelUrl.replace(/^https?:\/\//, '').split('/')[0]);
      }
      if (
        data.hostname !== 'localhost' &&
        !allowedHosts.has(data.hostname) &&
        !(
          (data.hostname.endsWith('.vercel.app') ||
            data.hostname.endsWith('.workers.dev') ||
            data.hostname.endsWith('.up.railway.app') ||
            data.hostname.endsWith('.onrender.com')) &&
          (data.hostname.includes('squad') || data.hostname.includes('squard'))
        )
      ) {
        return {
          success: false,
          configured: true,
          errorCodes: ['hostname-mismatch'],
        };
      }
    }

    usedTurnstileTokens.set(tokenHash, now + 5 * 60_000);
    return { success: true, configured: true };
  } catch {
    return { success: false, configured: true, errorCodes: ['network-error'] };
  }
}

export async function verifyTurnstileToken(
  token?: string | null,
  remoteIp?: string | null,
  expectedAction?: string
): Promise<boolean> {
  const result = await verifyTurnstileDetailed(token, remoteIp, expectedAction);
  return result.success;
}
