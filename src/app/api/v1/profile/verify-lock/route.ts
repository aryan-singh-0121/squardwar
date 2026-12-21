/**
 * File: src/app/api/v1/profile/verify-lock/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/profile/verify-lock requests.
 * Controls Features: @/lib/supabase/server, @/lib/auth/profile-lock, @/lib/cache/tags.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Dependencies: next/server, @/lib/supabase/server, @/lib/auth/profile-lock, @/lib/cache/tags.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { lockVerifiedProfileIdentity } from '@/lib/auth/profile-lock';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

const OTP_PROOF_WINDOW_MS = 30 * 60 * 1000;

export async function POST(request: NextRequest) {
  void request;
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const nowMs = Date.now();

  // Inspect session JWT AMR (Authentication Methods References) + recovery timestamp so
  // plain password / Google OAuth sign-ins cannot self-lock without completing Forgot Password OTP.
  let hasOtpOrRecoveryAmr = false;
  try {
    const { data: claimsData } = await supabase.auth.getClaims();
    const amr = (claimsData?.claims as { amr?: Array<{ method?: string; timestamp?: number }> } | undefined)?.amr;
    if (Array.isArray(amr)) {
      hasOtpOrRecoveryAmr = amr.some((entry) => {
        if (entry?.method !== 'otp' && entry?.method !== 'recovery') return false;
        if (typeof entry.timestamp === 'number') {
          return nowMs - entry.timestamp * 1000 <= OTP_PROOF_WINDOW_MS;
        }
        return true;
      });
    }
  } catch {
    hasOtpOrRecoveryAmr = false;
  }

  const recoverySentMs = auth.user.recovery_sent_at ? Date.parse(auth.user.recovery_sent_at) : 0;
  const lastSignInMs = auth.user.last_sign_in_at ? Date.parse(auth.user.last_sign_in_at) : 0;
  const recentRecoverySignIn =
    Number.isFinite(recoverySentMs) &&
    Number.isFinite(lastSignInMs) &&
    nowMs - recoverySentMs <= OTP_PROOF_WINDOW_MS &&
    nowMs - lastSignInMs <= OTP_PROOF_WINDOW_MS;

  if (!hasOtpOrRecoveryAmr && !recentRecoverySignIn) {
    return NextResponse.json(
      { error: 'Complete 6-digit Gmail OTP verification via Forgot Password before locking profile.' },
      { status: 403 }
    );
  }

  const lockResult = await lockVerifiedProfileIdentity(auth.user.id, 'password_reset_otp');
  if (!lockResult.ok) {
    return NextResponse.json({ error: lockResult.error || 'Could not lock profile.' }, { status: 500 });
  }

  revalidatePublicTag(userSessionTag(auth.user.id));
  return NextResponse.json({ verified: true, locked: true });
}
