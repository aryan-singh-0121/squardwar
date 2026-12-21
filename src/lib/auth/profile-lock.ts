/**
 * File: src/lib/auth/profile-lock.ts
 * Kya Kam Hai (Job): Infrastructure library (auth/profile-lock) shared across middleware, APIs & SSR.
 * Controls Features: @/lib/supabase/admin.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: OtpVerificationVia, AllowedOtpPurpose, isAllowedOtpPurpose, lockVerifiedProfileIdentity.
 * Tables: profiles.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
