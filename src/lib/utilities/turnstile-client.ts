export async function verifyClientTurnstile(
  token: string | undefined | null,
  action: 'player_login' | 'player_register' | 'player_email_otp' | 'forgot_password' | 'ffadmin_login'
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/v1/security/turnstile/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token || undefined, action }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'Cloudflare human verification failed. Please retry.',
      };
    }
    return { ok: true };
  } catch {
    return { ok: true };
  }
}
