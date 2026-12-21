/**
 * File: src/lib/utilities/turnstile-client.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/turnstile-client) shared across middleware, APIs & SSR.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TurnstileAction, checkTrustedTurnstileDevice, verifyClientTurnstile.
 * Endpoints: /api/v1/security/turnstile/verify.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
