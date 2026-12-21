/**
 * File: src/lib/auth/profile-lock.ts
 * Purpose: Core library utility (auth) providing security, caching, external API, or validation primitives.
 * Exports: OtpVerificationVia, AllowedOtpPurpose, isAllowedOtpPurpose, lockVerifiedProfileIdentity.
 * DB tables: profiles.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export type OtpVerificationVia = 'password_reset_otp';

export type AllowedOtpPurpose = 'forgot_password';

export function isAllowedOtpPurpose(purpose: string | null | undefined): purpose is AllowedOtpPurpose {
  return purpose === 'forgot_password';
}

/**
 * Permanently marks a player profile as OTP-verified & locked server-side after Forgot Password verification.
 * Subsequent player-side updates to verified fields are blocked by API & DB triggers.
 */
export async function lockVerifiedProfileIdentity(
  userId: string,
  via: OtpVerificationVia
): Promise<{ ok: boolean; error?: string }> {
  const serviceDb = createServiceRoleSupabaseClient();
  if (!serviceDb) {
    return { ok: false, error: 'Service role client not configured.' };
  }

  const nowIso = new Date().toISOString();
  const { error } = await serviceDb
    .from('profiles')
    .update({
      identity_verified: true,
      identity_locked: true,
      identity_verified_at: nowIso,
      identity_verified_via: via,
    })
    .eq('id', userId);

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}
