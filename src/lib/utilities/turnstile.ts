import crypto from 'node:crypto';
import {
  resolveCloudflareContext,
  resolveEdgeClientIp,
  type CloudflareRequestContext,
} from '@/lib/security/cloudflare';

export type { CloudflareRequestContext };

const MAX_REPLAY_ENTRIES = 5_000;
const usedTurnstileTokens = new Map<string, number>();

export function resolveClientIp(headers: Headers): string {
  return resolveEdgeClientIp(headers);
}

export { resolveCloudflareContext };

export function isTurnstileConfigured(): boolean {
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
    if (process.env.NODE_ENV === 'production' && siteUrl && data.hostname) {
      try {
        const expectedHost = new URL(siteUrl).hostname;
        if (expectedHost && expectedHost !== 'localhost' && data.hostname !== expectedHost) {
          return {
            success: false,
            configured: true,
            errorCodes: ['hostname-mismatch'],
          };
        }
      } catch {
        // Ignore invalid NEXT_PUBLIC_SITE_URL formatting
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
