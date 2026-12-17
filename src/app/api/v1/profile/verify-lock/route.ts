import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { hasValidWithdrawOtpGrant, lockVerifiedProfileIdentity } from '@/lib/auth/profile-lock';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

const OTP_PROOF_WINDOW_MS = 30 * 60 * 1000;

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const nowMs = Date.now();
  const hasWithdrawGrant = hasValidWithdrawOtpGrant(request.headers, auth.user.id);

  // Inspect session JWT AMR (Authentication Methods References) + recovery timestamp so
  // plain password / Google OAuth sign-ins cannot self-lock without completing OTP/recovery proof.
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

  if (!hasWithdrawGrant && !hasOtpOrRecoveryAmr && !recentRecoverySignIn) {
    return NextResponse.json(
      { error: 'Complete 6-digit OTP verification via Forgot Password or Withdrawal before locking profile.' },
      { status: 403 }
    );
  }

  const lockResult = await lockVerifiedProfileIdentity(
    auth.user.id,
    hasWithdrawGrant ? 'withdrawal_otp' : 'password_reset_otp'
  );
  if (!lockResult.ok) {
    return NextResponse.json({ error: lockResult.error || 'Could not lock profile.' }, { status: 500 });
  }

  revalidatePublicTag(userSessionTag(auth.user.id));
  return NextResponse.json({ verified: true, locked: true });
}
