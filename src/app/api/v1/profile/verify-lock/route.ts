import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { lockVerifiedProfileIdentity } from '@/lib/auth/profile-lock';

export async function POST() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase not configured.' }, { status: 503 });
  }

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Require a verified active auth session before permanently locking profile identity
  const lastSignInMs = auth.user.last_sign_in_at ? Date.parse(auth.user.last_sign_in_at) : 0;
  const recentRecovery = Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs <= 30 * 60 * 1000;
  if (!recentRecovery) {
    return NextResponse.json(
      { error: 'Complete OTP verification via Forgot Password or Withdrawal before locking profile.' },
      { status: 403 }
    );
  }

  const lockResult = await lockVerifiedProfileIdentity(auth.user.id, 'password_reset_otp');
  if (!lockResult.ok) {
    return NextResponse.json({ error: lockResult.error || 'Could not lock profile.' }, { status: 500 });
  }

  return NextResponse.json({ verified: true, locked: true });
}
