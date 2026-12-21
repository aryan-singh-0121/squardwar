/**
 * File: src/lib/utilities/turnstile-client.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: TurnstileAction, checkTrustedTurnstileDevice, verifyClientTurnstile.
 * APIs: /api/v1/security/turnstile/verify.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export type TurnstileAction =
  | 'squadwar_auth'
  | 'player_login'
  | 'player_register'
  | 'forgot_password'
  | 'ffadmin_login';

export async function checkTrustedTurnstileDevice(): Promise<boolean> {
  try {
    const res = await fetch('/api/v1/security/turnstile/verify', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { trusted?: boolean };
    return Boolean(data.trusted);
  } catch {
    return false;
  }
}

export async function verifyClientTurnstile(
  token: string | undefined | null,
  action: TurnstileAction = 'squadwar_auth'
): Promise<{ ok: boolean; trusted?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/v1/security/turnstile/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token || undefined, action }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      trusted?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'Cloudflare human verification failed. Please retry.',
      };
    }
    return { ok: true, trusted: Boolean(data.trusted) };
  } catch {
    return {
      ok: false,
      error: 'Cloudflare security verification could not reach the server. Please check your connection and retry.',
    };
  }
}
